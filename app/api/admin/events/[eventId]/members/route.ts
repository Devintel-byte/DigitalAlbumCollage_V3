import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";
import { readJson } from "@/lib/validation/admin";

type Ctx = { params: Promise<{ eventId: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    const { data, error } = await supabase.from("event_members").select("role, admin_id, admins!inner(email)").eq("event_id", eventId).order("created_at");
    if (error) throw error;
    const members = (data ?? []).map((m) => {
      const a = (Array.isArray(m.admins) ? m.admins[0] : m.admins) as { email: string };
      return { adminId: m.admin_id, role: m.role, email: a.email };
    });
    return NextResponse.json({ members });
  } catch (error) {
    return apiError(error, "Could not load the team.");
  }
}

/** Adds an existing Keepsake account as a moderator (they can approve/reject, nothing else). */
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const input = await readJson(request, z.object({ email: z.string().email().max(200) }));
    if (!input.ok) return input.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const { data: person, error } = await supabase.from("admins").select("id, email").ilike("email", input.data.email).maybeSingle();
    if (error) throw error;
    if (!person) {
      return NextResponse.json({ error: "No Keepsake account uses that email yet. Ask them to sign up first, then add them." }, { status: 404 });
    }
    const { error: insertError } = await supabase.from("event_members").upsert({ event_id: eventId, admin_id: person.id, role: "moderator" }, { onConflict: "event_id,admin_id", ignoreDuplicates: true });
    if (insertError) throw insertError;
    await logAdminAction(access.admin.id, eventId, "member.added", { email: person.email });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, "Could not add that person.");
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId, "owner");
    if (!access.ok) return access.response;
    const input = await readJson(request, z.object({ adminId: z.string().uuid() }));
    if (!input.ok) return input.response;
    if (input.data.adminId === access.admin.id) return NextResponse.json({ error: "You can't remove yourself as the owner." }, { status: 400 });
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    const { error } = await supabase.from("event_members").delete().eq("event_id", eventId).eq("admin_id", input.data.adminId).eq("role", "moderator");
    if (error) throw error;
    await logAdminAction(access.admin.id, eventId, "member.removed", { adminId: input.data.adminId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Could not remove that person.");
  }
}
