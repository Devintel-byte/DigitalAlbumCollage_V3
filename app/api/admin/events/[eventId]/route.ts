import { NextResponse } from "next/server";
import { UTApi } from "uploadthing/server";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";
import { invalidateEvent } from "@/lib/database/events";
import { publishWallEvent } from "@/lib/redis/client";
import { confirmSchema, eventSettingsSchema, readJson } from "@/lib/validation/admin";

type Ctx = { params: Promise<{ eventId: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const input = await readJson(request, eventSettingsSchema);
    if (!input.ok) return input.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const patch: Record<string, unknown> = { ...input.data };
    if (input.data.status) patch.uploads_enabled = input.data.status === "active";
    const { data: event, error } = await supabase.from("events").update(patch).eq("id", eventId).select("*").single();
    if (error) throw error;

    await invalidateEvent(access.event.slug);
    await logAdminAction(access.admin.id, eventId, input.data.status ? `event.${input.data.status}` : "event.updated", input.data);
    if (input.data.status) {
      const type = input.data.status === "active" ? "event.resumed" : input.data.status === "ended" ? "event.ended" : "event.paused";
      await publishWallEvent(eventId, type, { status: event.status });
    } else {
      await publishWallEvent(eventId, "wall.config.updated", { settings: true });
    }
    return NextResponse.json({ event });
  } catch (error) {
    return apiError(error, "Could not update the event.");
  }
}

/** Permanently deletes an event, its photos and their stored files. Requires typing the event name. */
export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const input = await readJson(request, confirmSchema);
    if (!input.ok) return input.response;
    if (input.data.confirmation !== access.event.name) {
      return NextResponse.json({ error: "Type the event name exactly to confirm." }, { status: 400 });
    }
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const { data: rows, error: lookupError } = await supabase.from("photos").select("file_key, file_keys").eq("event_id", eventId);
    if (lookupError) throw lookupError;
    const keys = new Set<string>();
    for (const r of rows ?? []) {
      if (r.file_key) keys.add(r.file_key);
      for (const k of Object.values((r.file_keys ?? {}) as Record<string, string>)) if (k) keys.add(k);
    }
    const { error } = await supabase.from("events").delete().eq("id", eventId);
    if (error) throw error;

    let storageCleanupWarning = false;
    if (keys.size && process.env.UPLOADTHING_TOKEN) {
      try {
        const res = await new UTApi().deleteFiles([...keys]);
        storageCleanupWarning = !res.success;
      } catch (e) {
        console.error("Event deleted but UploadThing cleanup failed.", e);
        storageCleanupWarning = true;
      }
    } else if (keys.size) storageCleanupWarning = true;

    await invalidateEvent(access.event.slug);
    await logAdminAction(access.admin.id, null, "event.deleted", { name: access.event.name, slug: access.event.slug, photos: rows?.length ?? 0 });
    await publishWallEvent(eventId, "wall.cleared", { deleted: true });
    return NextResponse.json({ deleted: true, storageCleanupWarning });
  } catch (error) {
    return apiError(error, "Could not delete the event.");
  }
}
