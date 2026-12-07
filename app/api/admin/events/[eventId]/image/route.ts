import { NextResponse } from "next/server";
import { requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";

export const dynamic = "force-dynamic";

/**
 * Owner-only image relay used by the browser album export when a storage host doesn't allow
 * cross-origin reads. It only ever fetches the stored URL of a photo that belongs to this event
 * (never a caller-supplied URL), one file per request.
 */
export async function GET(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const access = await requireEventAccess(eventId, "owner");
  if (!access.ok) return access.response;
  const q = new URL(request.url).searchParams;
  const photoId = q.get("photoId") ?? "";
  const kind = q.get("kind") === "original" ? "original_url" : "display_url";
  if (!/^[0-9a-f-]{36}$/i.test(photoId)) return NextResponse.json({ error: "Photo not found." }, { status: 404 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { data } = await supabase.from("photos").select("original_url, display_url").eq("id", photoId).eq("event_id", eventId).maybeSingle();
  const url = data?.[kind as "display_url" | "original_url"];
  if (!url) return NextResponse.json({ error: "Photo not found." }, { status: 404 });

  const upstream = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!upstream?.ok || !upstream.body) return NextResponse.json({ error: "Could not fetch that photo." }, { status: 502 });
  return new NextResponse(upstream.body, {
    headers: { "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
