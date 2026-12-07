import { NextResponse } from "next/server";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";

export const dynamic = "force-dynamic";

/**
 * Album manifest for export. The ZIP itself is assembled in the host's browser (fflate), so a big
 * album never hits serverless time/memory limits. Only the statuses the owner asks for are listed;
 * rejected/removed photos are excluded unless explicitly selected.
 */
export async function GET(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const asked = (new URL(request.url).searchParams.get("statuses") ?? "approved").split(",");
    const allowed = new Set(["approved", "rejected", "removed"]);
    const statuses = [...new Set(asked)].filter((s) => allowed.has(s));
    if (!statuses.length) return NextResponse.json({ error: "Choose approved, rejected or removed photos." }, { status: 400 });

    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    const { data, error } = await supabase
      .from("photos")
      .select("id, guest_name, guest_table, original_url, display_url, thumbnail_url, width, height, orientation, status, created_at, approved_at")
      .eq("event_id", eventId)
      .in("status", statuses)
      .not("display_url", "is", null)
      .order("created_at", { ascending: true })
      .limit(2000);
    if (error) throw error;

    await supabase.from("exports").insert({ event_id: eventId, requested_by: access.admin.id, status: "ready", photo_count: data?.length ?? 0, include_statuses: statuses });
    await logAdminAction(access.admin.id, eventId, "album.exported", { statuses, count: data?.length ?? 0 });
    return NextResponse.json({ event: { name: access.event.name, slug: access.event.slug }, statuses, photos: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, "Could not prepare the album.");
  }
}
