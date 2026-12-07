import { createUploadthing, type FileRouter } from "uploadthing/next";
import { UploadThingError } from "uploadthing/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { requireEventAccess } from "@/lib/auth/server";
import { getEventBySlug } from "@/lib/database/events";
import { getSupabaseAdmin } from "@/lib/database/server";
import {
  ACCEPTED_TYPES,
  PHOTO_KINDS,
  kindFromFileName,
  photoOrientation,
  uploadMetadataSchema,
} from "@/lib/validation/guest";
import { publishWallEvent, reserveUpload } from "@/lib/redis/client";

const f = createUploadthing();

const forbidden = (message: string) => new UploadThingError({ code: "FORBIDDEN", message });
const badRequest = (message: string) => new UploadThingError({ code: "BAD_REQUEST", message });

/**
 * One request carries every file of a photo (`<id>.thumb.webp`, `<id>.display.webp` and, if the
 * event keeps originals, `<id>.original.*`). That is a single "prepare" round trip, which is the
 * slow part on a weak signal. The middleware is deliberately cheap: event config comes from the
 * layered cache and limits are enforced with a couple of Redis commands.
 */
export const ourFileRouter = {
  eventPhotoUploader: f({
    image: { maxFileSize: "32MB", maxFileCount: 3 },
  })
    .input(uploadMetadataSchema)
    .middleware(async ({ input, req, files }) => {
      const event = await getEventBySlug(input.eventSlug);
      if (!event) throw new UploadThingError({ code: "NOT_FOUND", message: "This event could not be found." });
      if (event.status === "ended" || event.status === "archived") {
        throw forbidden("This event has ended and is no longer accepting photos.");
      }
      if (event.status !== "active" || !event.uploads_enabled) {
        throw forbidden("Uploads are paused for this event right now.");
      }

      const kinds = new Set<string>();
      for (const file of files) {
        const kind = kindFromFileName(file.name, input.clientPhotoId);
        if (!kind || kinds.has(kind)) throw badRequest("Unexpected file in upload.");
        kinds.add(kind);
        if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) throw badRequest("Choose a JPEG, PNG, or WebP image.");
        if (kind === "original" && !event.keep_originals) throw badRequest("This event does not keep originals.");
        const cap = (kind === "original" ? event.max_file_mb : Math.min(event.max_file_mb, 8)) * 1024 * 1024;
        if (file.size > cap) {
          throw new UploadThingError({ code: "TOO_LARGE", message: `This image is larger than the ${event.max_file_mb} MB event limit.` });
        }
      }
      // A request is either the photo itself (thumb + display) or a late, original-only follow-up.
      const originalOnly = kinds.size === 1 && kinds.has("original");
      if (!kinds.has("display") && !originalOnly) throw badRequest("The display image is missing.");

      const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
      const ipHash = forwardedFor ? createHash("sha256").update(forwardedFor).digest("hex").slice(0, 32) : null;
      const ipLimit = Math.max(1, Number(process.env.IP_UPLOADS_PER_HOUR ?? 60) || 60);

      const reserved = await reserveUpload({
        eventId: event.id,
        guestToken: input.guestToken,
        ipHash,
        clientPhotoId: input.clientPhotoId,
        guestLimit: event.max_photos_per_guest,
        ipLimitPerHour: ipLimit,
      });
      if (reserved === "guest_limit") throw forbidden(`You have reached the limit of ${event.max_photos_per_guest} photos for this event.`);
      if (reserved === "ip_limit") throw forbidden("Too many uploads from this network. Try again in a little while.");
      if (reserved === "unavailable") {
        // No Redis (or it is down): durable fallback straight from Postgres.
        const supabase = getSupabaseAdmin();
        if (!supabase) throw new UploadThingError({ code: "INTERNAL_SERVER_ERROR", message: "Photo storage is not configured." });
        const { count, error } = await supabase
          .from("photos")
          .select("id", { count: "exact", head: true })
          .eq("event_id", event.id)
          .eq("guest_token", input.guestToken)
          .neq("client_photo_id", input.clientPhotoId);
        if (error) throw new UploadThingError({ code: "INTERNAL_SERVER_ERROR", message: "Could not verify the upload limit. Try again." });
        if ((count ?? 0) >= event.max_photos_per_guest) {
          throw forbidden(`You have reached the limit of ${event.max_photos_per_guest} photos for this event.`);
        }
      }

      return { ...input, eventId: event.id, moderationRequired: event.moderation_required, ipHash };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      const kind = kindFromFileName(file.name, metadata.clientPhotoId);
      if (!kind || !(PHOTO_KINDS as readonly string[]).includes(kind)) {
        throw new UploadThingError({ code: "BAD_REQUEST", message: "Unexpected file in upload." });
      }
      const supabase = getSupabaseAdmin();
      if (!supabase) throw new UploadThingError({ code: "INTERNAL_SERVER_ERROR", message: "Photo storage is not configured." });

      const { data, error } = await supabase.rpc("ingest_photo_file", {
        p_event_id: metadata.eventId,
        p_client_photo_id: metadata.clientPhotoId,
        p_kind: kind,
        p_url: file.ufsUrl ?? file.url,
        p_file_key: file.key,
        p_guest_token: metadata.guestToken,
        p_guest_ip_hash: metadata.ipHash,
        p_guest_name: metadata.guestName,
        p_guest_table: metadata.guestTable,
        p_width: metadata.width,
        p_height: metadata.height,
        p_orientation: photoOrientation(metadata.width, metadata.height),
        p_moderation_required: metadata.moderationRequired,
      });
      if (error) throw new UploadThingError({ code: "INTERNAL_SERVER_ERROR", message: `Could not save the photo: ${error.message}` });

      const result = data as { photo: { id: string; status: string }; display_ready: boolean; became_visible: boolean };
      // Publish only when the display image exists, so walls never receive a photo they can't show.
      if (result.became_visible) await publishWallEvent(metadata.eventId, "photo.approved", result.photo);
      else if (result.display_ready) await publishWallEvent(metadata.eventId, "photo.pending", result.photo);
      return { photoId: result.photo.id, status: result.photo.status, kind };
    }),
  /** Event logo / background image. Only the event's owner can get an upload URL. */
  brandAssetUploader: f({ image: { maxFileSize: "4MB", maxFileCount: 1 } })
    .input(z.object({ eventId: z.string().uuid(), kind: z.enum(["logo", "background"]) }))
    .middleware(async ({ input }) => {
      const access = await requireEventAccess(input.eventId, "owner");
      if (!access.ok) throw forbidden("Only the event owner can change branding.");
      return { eventId: input.eventId, kind: input.kind, adminId: access.admin.id };
    })
    .onUploadComplete(async ({ metadata, file }) => ({ url: file.ufsUrl ?? file.url, kind: metadata.kind })),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;
