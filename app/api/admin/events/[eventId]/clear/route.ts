import { NextResponse } from "next/server";
import { UTApi } from "uploadthing/server";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";
import { publishWallEvent } from "@/lib/redis/client";
import { confirmSchema, readJson } from "@/lib/validation/admin";

/** Removes every photo from an event (and its stored files) but keeps the event itself. */
export async function POST(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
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

    await supabase.from("feature_slots").update({ active: false, photo_id: null }).eq("event_id", eventId);
    const { data: rows, error: lookupError } = await supabase.from("photos").select("file_key, file_keys").eq("event_id", eventId);
    if (lookupError) throw lookupError;
    const { data: removed, error } = await supabase.from("photos").delete().eq("event_id", eventId).select("id");
    if (error) throw error;

    const keys = new Set<string>();
    for (const r of rows ?? []) {
      if (r.file_key) keys.add(r.file_key);
      for (const k of Object.values((r.file_keys ?? {}) as Record<string, string>)) if (k) keys.add(k);
    }
    let storageCleanupWarning = false;
    if (keys.size && process.env.UPLOADTHING_TOKEN) {
      try {
        storageCleanupWarning = !(await new UTApi().deleteFiles([...keys])).success;
      } catch (e) {
        console.error("Photos cleared but UploadThing cleanup failed.", e);
        storageCleanupWarning = true;
      }
    } else if (keys.size) storageCleanupWarning = true;

    await logAdminAction(access.admin.id, eventId, "photos.cleared", { photo_count: removed?.length ?? 0 });
    await publishWallEvent(eventId, "wall.cleared", { photoCount: removed?.length ?? 0 });
    return NextResponse.json({ removedCount: removed?.length ?? 0, storageCleanupWarning });
  } catch (error) {
    return apiError(error, "Could not clear the photos.");
  }
}
