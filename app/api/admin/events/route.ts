import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { apiError, getCurrentAdmin, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { DEFAULT_BRANDING } from "@/lib/database/types";
import { getSupabaseAdmin } from "@/lib/database/server";
import { createEventSchema, readJson } from "@/lib/validation/admin";

export const dynamic = "force-dynamic";

/** Events this host belongs to, with their role and a photo summary. */
export async function GET() {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    const { data, error } = await supabase
      .from("event_members")
      .select("role, events!inner(*, event_branding(*))")
      .eq("admin_id", admin.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const events = (data ?? []).map((row) => {
      const ev = (Array.isArray(row.events) ? row.events[0] : row.events) as Record<string, unknown>;
      return { ...ev, my_role: row.role };
    });
    return NextResponse.json({ events }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, "Could not load events.");
  }
}

export async function POST(request: Request) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const input = await readJson(request, createEventSchema);
    if (!input.ok) return input.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    // Template: copy settings + look from another event the host owns.
    let template: Record<string, unknown> = {};
    let branding: Record<string, unknown> = { ...DEFAULT_BRANDING };
    if (input.data.duplicateFrom) {
      const access = await requireEventAccess(input.data.duplicateFrom, "owner");
      if (!access.ok) return access.response;
      const { data: src, error: srcError } = await supabase
        .from("events")
        .select("moderation_required, max_photos_per_guest, max_file_mb, feature_slot_count, feature_duration_s, keep_originals, event_branding(*)")
        .eq("id", input.data.duplicateFrom)
        .single();
      if (srcError) throw srcError;
      const { event_branding, ...settings } = src as Record<string, unknown> & { event_branding: unknown };
      template = settings;
      const b = Array.isArray(event_branding) ? event_branding[0] : event_branding;
      if (b) {
        const { event_id: _eventId, updated_at: _updatedAt, ...rest } = b as Record<string, unknown>;
        void _eventId; void _updatedAt;
        branding = rest;
      }
    }

    const slugBase = input.data.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event";
    const slug = `${slugBase}-${randomUUID().slice(0, 6)}`;
    const { data: event, error: eventError } = await supabase
      .from("events")
      .insert({
        ...template,
        slug,
        name: input.data.name,
        event_date: input.data.eventDate ?? null,
        status: "active",
        uploads_enabled: true,
        moderation_required: input.data.moderationRequired,
        created_by: admin.authUserId,
      })
      .select("*")
      .single();
    if (eventError) throw eventError;

    // Leave newer columns at their database defaults when unchanged, so events can still be created
    // before the latest migrations have been run.
    for (const key of ["guest_background_url", "show_guest_background", "logo_aspect", "logo_margin"] as const) {
      if (branding[key] == null || branding[key] === DEFAULT_BRANDING[key]) delete branding[key];
    }

    const rollback = async () => { await supabase.from("events").delete().eq("id", event.id); };
    const { error: brandingError } = await supabase.from("event_branding").insert({ event_id: event.id, ...branding });
    if (brandingError) { await rollback(); throw brandingError; }
    const { error: memberError } = await supabase.from("event_members").insert({ event_id: event.id, admin_id: admin.id, role: "owner" });
    if (memberError) { await rollback(); throw memberError; }

    await logAdminAction(admin.id, event.id, input.data.duplicateFrom ? "event.duplicated" : "event.created", { slug });
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return apiError(error, "Could not create the event. Check the details and try again.");
  }
}
