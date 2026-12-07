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

    const update = (values: Record<string, unknown>) =>
      supabase.from("event_branding").update(values).eq("event_id", eventId).select("*").single();
    let { data: branding, error } = await update(input.data);

    // logo_aspect is only an optimisation: never block a logo upload because of it.
    if (error?.code === "PGRST204" && /logo_aspect/.test(error.message)) {
      const { logo_aspect: _skip, ...rest } = input.data;
      void _skip;
      if (Object.keys(rest).length) ({ data: branding, error } = await update(rest));
    }
    if (error?.code === "PGRST204") {
      return NextResponse.json(
        { error: `The database is behind. Run the newest files in supabase/migrations (up to 0006) in the Supabase SQL editor, then save again. (${error.message})` },
        { status: 409 },
      );
    }
    if (error) throw error;

    await invalidateEvent(access.event.slug);
    await logAdminAction(access.admin.id, eventId, "branding.updated", { fields: Object.keys(input.data) });
    await publishWallEvent(eventId, "wall.config.updated", branding);
    return NextResponse.json({ branding });
  } catch (error) {
    return apiError(error, "Could not save the branding.");
  }
}
