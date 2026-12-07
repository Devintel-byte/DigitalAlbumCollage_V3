import { NextResponse } from "next/server";
import { getApprovedPhotos, getEventBySlug } from "@/lib/database/events";

export const dynamic = "force-dynamic";

/** Public wall snapshot: event look + approved photos (no guest tokens, no private fields). */
export async function GET(_request: Request, { params }: { params: Promise<{ eventSlug: string }> }) {
  const { eventSlug } = await params;
  try {
    // `fresh`: a wall refetches right after a branding/status change, so it must skip the event cache.
    const event = await getEventBySlug(eventSlug, { fresh: true });
    if (!event || event.status === "draft") return NextResponse.json({ error: "Event not found." }, { status: 404 });
    const photos = await getApprovedPhotos(event.id);
    return NextResponse.json({ event, photos }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not fetch live wall snapshot.", error);
    return NextResponse.json({ error: "The live wall is temporarily unavailable." }, { status: 503 });
  }
}
