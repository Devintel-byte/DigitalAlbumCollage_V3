import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/database/server";

export interface AdminIdentity {
  id: string;
  authUserId: string;
  email: string;
  role: "owner" | "moderator";
}

export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

export function isConfigured() {
  return Boolean(supabaseEnv() && getSupabaseAdmin());
}

/** Cookie-bound Supabase Auth client for Server Components and Route Handlers. */
export async function createAuthClient() {
  const env = supabaseEnv();
  if (!env) return null;
  const cookieStore = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => {
        try {
          values.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot set cookies; proxy.ts refreshes sessions for those requests.
        }
      },
    },
  });
}

/**
 * The signed-in host. Hosting is self-serve, so the first request from any confirmed Supabase
 * user provisions their `admins` row. What they may touch is decided per event (event_members).
 */
export async function getCurrentAdmin(): Promise<AdminIdentity | null> {
  const service = getSupabaseAdmin();
  const authClient = await createAuthClient();
  if (!service || !authClient) return null;

  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError && authError.name !== "AuthSessionMissingError") {
    throw new Error(`Could not verify admin session: ${authError.message}`);
  }
  if (!user?.email) return null;

  const select = () => service.from("admins").select("id, auth_user_id, email, role").eq("auth_user_id", user.id).maybeSingle();
  let { data, error } = await select();
  if (error) throw new Error(`Could not verify admin permissions: ${error.message}`);
  if (!data) {
    const { error: insertError } = await service
      .from("admins")
      .upsert({ auth_user_id: user.id, email: user.email, role: "owner" }, { onConflict: "auth_user_id", ignoreDuplicates: true });
    if (insertError) throw new Error(`Could not create host profile: ${insertError.message}`);
    ({ data, error } = await select());
    if (error) throw new Error(`Could not verify admin permissions: ${error.message}`);
  }
  return data as AdminIdentity | null;
}

const uuid = z.string().uuid();

export type Access =
  | { ok: true; admin: AdminIdentity; role: "owner" | "moderator"; event: { id: string; slug: string; name: string } }
  | { ok: false; response: NextResponse };

const fail = (message: string, status: number): Access => ({ ok: false, response: NextResponse.json({ error: message }, { status }) });

/**
 * The one gate every event-scoped admin route goes through. Moderators can moderate; only owners
 * can change settings, branding, status, export or delete. Unknown and forbidden events both
 * answer 404 so event ids can't be probed.
 */
export async function requireEventAccess(eventId: string, min: "owner" | "moderator" = "moderator"): Promise<Access> {
  if (!uuid.safeParse(eventId).success) return fail("Event not found.", 404);
  const admin = await getCurrentAdmin();
  if (!admin) return fail("Sign in to continue.", 401);
  const service = getSupabaseAdmin();
  if (!service) return fail("Supabase is not configured.", 503);

  const { data: member, error } = await service
    .from("event_members")
    .select("role, events!inner(id, slug, name)")
    .eq("event_id", eventId)
    .eq("admin_id", admin.id)
    .maybeSingle();
  if (error) throw error;
  if (!member) return fail("Event not found.", 404);
  const role = member.role as "owner" | "moderator";
  if (min === "owner" && role !== "owner") return fail("Only the event owner can do that.", 403);
  const ev = (Array.isArray(member.events) ? member.events[0] : member.events) as { id: string; slug: string; name: string };
  return { ok: true, admin, role, event: ev };
}

export async function logAdminAction(adminId: string, eventId: string | null, action: string, metadata: Record<string, unknown> = {}, photoId?: string) {
  const service = getSupabaseAdmin();
  if (!service) return;
  const { error } = await service.from("admin_actions").insert({ admin_id: adminId, event_id: eventId, photo_id: photoId ?? null, action, metadata });
  if (error) console.error("Could not log admin action.", error);
}

export function apiError(error: unknown, fallback: string) {
  console.error(fallback, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
