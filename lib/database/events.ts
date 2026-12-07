import "server-only";
import { DEFAULT_BRANDING, type MemoryEvent, type WallPhoto } from "./types";
import { getSupabaseAdmin } from "./server";
import { cacheDel, cacheGet, cacheSet, publishWallEvent, tryLock } from "@/lib/redis/client";

const EVENT_TTL_S = 60;
const memory = new Map<string, { at: number; value: MemoryEvent | null }>();
const MEMORY_TTL_MS = 4000;

const cacheKey = (slug: string) => `event:slug:${slug}`;

function shape(data: Record<string, unknown> & { event_branding?: unknown }): MemoryEvent {
  const branding = Array.isArray(data.event_branding) ? data.event_branding[0] : data.event_branding;
  const d = data as Record<string, never>;
  return {
    id: d.id,
    slug: d.slug,
    name: d.name,
    event_date: d.event_date,
    status: d.status,
    uploads_enabled: d.uploads_enabled,
    moderation_required: d.moderation_required,
    max_photos_per_guest: d.max_photos_per_guest,
    max_file_mb: d.max_file_mb,
    feature_slot_count: d.feature_slot_count,
    feature_duration_s: d.feature_duration_s,
    gallery_public: d.gallery_public,
    keep_originals: Boolean(d.keep_originals),
    auto_feature: Boolean(d.auto_feature),
    branding: { ...DEFAULT_BRANDING, ...((branding as object) ?? {}) },
  };
}

/**
 * Event + branding by slug. Layered cache (in-process 4s -> Redis 60s -> Postgres) so a burst of
 * guest uploads does not turn into a burst of database reads. Admin writes call invalidateEvent().
 */
export async function getEventBySlug(slug: string, opts: { fresh?: boolean } = {}): Promise<MemoryEvent | null> {
  if (!opts.fresh) {
    const hit = memory.get(slug);
    if (hit && Date.now() - hit.at < MEMORY_TTL_MS) return hit.value;
    const cached = await cacheGet<MemoryEvent>(cacheKey(slug));
    if (cached) {
      memory.set(slug, { at: Date.now(), value: cached });
      return cached;
    }
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("events")
    .select("*, event_branding(*)")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Could not load event: ${error.message}`);
  const value = data ? shape(data) : null;
  memory.set(slug, { at: Date.now(), value });
  if (value) await cacheSet(cacheKey(slug), value, EVENT_TTL_S);
  return value;
}

export async function invalidateEvent(slug: string) {
  memory.delete(slug);
  await cacheDel(cacheKey(slug));
}

/**
 * Ends featured slots whose time is up. Runs whenever a wall reads its snapshot, so no cron is
 * needed on free hosting. With auto-feature on, empty slots are refilled with other approved photos.
 */
export async function expireFeatureSlots(eventId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  // Every open wall calls this on refresh; only one at a time should expire/rotate.
  if (!(await tryLock(`feature-lock:${eventId}`, 8))) return;
  const now = new Date().toISOString();
  const { data: expired, error } = await supabase
    .from("feature_slots")
    .select("id, photo_id")
    .eq("event_id", eventId)
    .eq("active", true)
    .lte("expires_at", now);
  if (error) throw new Error(`Could not check feature slot expiry: ${error.message}`);
  if (expired?.length) {
    const photoIds = expired.flatMap((s) => (s.photo_id ? [s.photo_id] : []));
    if (photoIds.length) {
      const { error: e1 } = await supabase.from("photos").update({ featured: false, feature_slot: null }).in("id", photoIds);
      if (e1) throw new Error(`Could not expire featured photos: ${e1.message}`);
    }
    const { error: e2 } = await supabase
      .from("feature_slots")
      .update({ active: false, photo_id: null })
      .in("id", expired.map((s) => s.id));
    if (e2) throw new Error(`Could not close expired feature slots: ${e2.message}`);
    await publishWallEvent(eventId, "photo.unfeatured", { photoIds });
  }
  await clearStrayFeatured(eventId);
  await rotateFeatures(eventId);
}

/** Self-heal: a photo marked featured whose slot row is gone (or taken by another photo) is un-featured. */
async function clearStrayFeatured(eventId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const [{ data: featured }, { data: slots }] = await Promise.all([
    supabase.from("photos").select("id").eq("event_id", eventId).eq("featured", true),
    supabase.from("feature_slots").select("photo_id").eq("event_id", eventId).eq("active", true).not("photo_id", "is", null),
  ]);
  const owned = new Set((slots ?? []).map((s) => s.photo_id as string));
  const stray = (featured ?? []).map((p) => p.id as string).filter((id) => !owned.has(id));
  if (stray.length) {
    await supabase.from("photos").update({ featured: false, feature_slot: null }).in("id", stray);
    await publishWallEvent(eventId, "photo.unfeatured", { photoIds: stray });
  }
}

async function rotateFeatures(eventId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data: ev } = await supabase
    .from("events")
    .select("status, auto_feature, feature_slot_count, feature_duration_s")
    .eq("id", eventId)
    .maybeSingle();
  if (!ev?.auto_feature || ev.status !== "active") return;

  const { data: active } = await supabase.from("feature_slots").select("slot_number").eq("event_id", eventId).eq("active", true).not("photo_id", "is", null);
  const taken = new Set((active ?? []).map((s) => s.slot_number as number));
  const free = Array.from({ length: ev.feature_slot_count }, (_, i) => i + 1).filter((n) => !taken.has(n));
  if (!free.length) return;

  const { data: pool } = await supabase
    .from("photos")
    .select("id")
    .eq("event_id", eventId)
    .eq("status", "approved")
    .eq("featured", false)
    .not("display_url", "is", null)
    .limit(60);
  const candidates = [...(pool ?? [])].sort(() => Math.random() - 0.5);
  for (const slot of free) {
    const pick = candidates.pop();
    if (!pick) break;
    await supabase.from("feature_slots").upsert(
      {
        event_id: eventId,
        slot_number: slot,
        photo_id: pick.id,
        active: true,
        started_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + ev.feature_duration_s * 1000).toISOString(),
      },
      { onConflict: "event_id,slot_number" },
    );
    await supabase.from("photos").update({ featured: true, feature_slot: slot }).eq("id", pick.id);
    await publishWallEvent(eventId, "photo.featured", { id: pick.id, slot, durationS: ev.feature_duration_s });
  }
}

const WALL_COLUMNS =
  "id, guest_name, guest_table, display_url, thumbnail_url, width, height, orientation, status, featured, feature_slot, created_at";

export async function getApprovedPhotos(eventId: string, limit = 240): Promise<WallPhoto[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  await expireFeatureSlots(eventId);
  // Newest N, returned oldest-first so layout order is stable as photos are appended.
  const { data, error } = await supabase
    .from("photos")
    .select(WALL_COLUMNS)
    .eq("event_id", eventId)
    .eq("status", "approved")
    .not("display_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load wall photos: ${error.message}`);
  return ((data ?? []) as WallPhoto[]).reverse();
}
