import "server-only";
import { getSupabaseAdmin } from "@/lib/database/server";
import type { MemoryEvent } from "@/lib/database/types";
import { DEFAULT_BRANDING } from "@/lib/database/types";

export interface EventSummary {
  id: string;
  slug: string;
  name: string;
  event_date: string | null;
  status: MemoryEvent["status"];
  my_role: "owner" | "moderator";
  approved: number;
  pending: number;
}

export async function listEventSummaries(adminId: string): Promise<EventSummary[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("event_members")
    .select("role, created_at, events!inner(id, slug, name, event_date, status)")
    .eq("admin_id", adminId)
    .order("created_at", { ascending: false });
  if (error) {
    if (/event_members/.test(error.message)) {
      throw new Error("The database is missing migration 0004. Run supabase/migrations/0004_multi_tenant_fast_upload.sql in the Supabase SQL editor, then reload.");
    }
    throw new Error(`Could not load events: ${error.message}`);
  }
  const rows = (data ?? []).map((r) => ({ role: r.role as "owner" | "moderator", ev: (Array.isArray(r.events) ? r.events[0] : r.events) as Omit<EventSummary, "my_role" | "approved" | "pending"> }));
  return Promise.all(
    rows.map(async ({ role, ev }) => {
      const count = (status: string) =>
        supabase.from("photos").select("id", { count: "exact", head: true }).eq("event_id", ev.id).eq("status", status).not("display_url", "is", null);
      const [a, p] = await Promise.all([count("approved"), count("pending")]);
      return { ...ev, my_role: role, approved: a.count ?? 0, pending: p.count ?? 0 };
    }),
  );
}

export async function getEventForMember(eventId: string, adminId: string): Promise<(MemoryEvent & { my_role: "owner" | "moderator" }) | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  const { data, error } = await supabase
    .from("event_members")
    .select("role, events!inner(*, event_branding(*))")
    .eq("event_id", eventId)
    .eq("admin_id", adminId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the event: ${error.message}`);
  if (!data) return null;
  const ev = (Array.isArray(data.events) ? data.events[0] : data.events) as Record<string, unknown> & { event_branding?: unknown };
  const branding = Array.isArray(ev.event_branding) ? ev.event_branding[0] : ev.event_branding;
  const { event_branding: _b, created_by: _c, ...rest } = ev;
  void _b; void _c;
  return { ...(rest as unknown as MemoryEvent), keep_originals: Boolean(ev.keep_originals), auto_feature: Boolean(ev.auto_feature), branding: { ...DEFAULT_BRANDING, ...((branding as object) ?? {}) }, my_role: data.role as "owner" | "moderator" };
}
