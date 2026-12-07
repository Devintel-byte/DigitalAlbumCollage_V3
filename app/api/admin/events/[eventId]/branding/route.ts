import { NextResponse } from "next/server";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";
import { invalidateEvent } from "@/lib/database/events";
import { publishWallEvent } from "@/lib/redis/client";
import { brandingSchema, readJson } from "@/lib/validation/admin";

export async function PATCH(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const input = await readJson(request, brandingSchema);
    if (!input.ok) return input.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const { data: branding, error } = await supabase
      .from("event_branding")
      .update(input.data)
      .eq("event_id", eventId)
      .select("*")
      .single();
    if (error) {
      if (/guest_background/.test(error.message)) {
        return NextResponse.json({ error: "Run supabase/migrations/0005_guest_backdrop.sql in the Supabase SQL editor, then save again." }, { status: 409 });
      }
      throw error;
    }

    await invalidateEvent(access.event.slug);
    await logAdminAction(access.admin.id, eventId, "branding.updated", { fields: Object.keys(input.data) });
    await publishWallEvent(eventId, "wall.config.updated", branding);
    return NextResponse.json({ branding });
  } catch (error) {
    return apiError(error, "Could not save the branding.");
  }
}
