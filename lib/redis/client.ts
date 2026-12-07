import "server-only";
import { Redis } from "@upstash/redis";

let redis: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token, retry: { retries: 1, backoff: () => 150 } }) : null;
  return redis;
}

/** Pub/sub channels from the product spec. */
export function channelFor(eventId: string, type: string) {
  const suffix = type.startsWith("wall.config") || type.startsWith("event.")
    ? "config"
    : type.startsWith("photo.feature") || type.startsWith("photo.unfeature")
      ? "features"
      : "photos";
  return `wall:event:${eventId}:${suffix}`;
}

/**
 * Best-effort broadcast + layout version bump. Never throws: the durable source of truth is
 * Postgres and walls recover from it (Supabase Realtime + polling snapshot).
 */
export async function publishWallEvent(eventId: string, type: string, data: unknown) {
  // Walls only receive Postgres changes for rows the public may read, so a photo being rejected or
  // removed would otherwise reach them on the next poll. A Realtime broadcast nudges them at once.
  await broadcastToWalls(eventId, type);
  const client = getRedis();
  if (!client) return;
  try {
    const p = client.pipeline();
    p.publish(channelFor(eventId, type), JSON.stringify({ type, data, at: new Date().toISOString() }));
    p.incr(`wall:event:${eventId}:version`);
    await p.exec();
  } catch (error) {
    console.error("Redis wall publish failed; Realtime and snapshot recovery remain available.", error);
  }
}

/** Fire-and-forget Supabase Realtime broadcast (REST). Walls listen on `wall:<eventId>` and resync. */
async function broadcastToWalls(eventId: string, type: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: `wall:${eventId}`, event: "wall", payload: { type }, private: false }] }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    /* the 20s snapshot poll still catches up */
  }
}

/** Small JSON cache helpers. Failures degrade to a cache miss. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const client = getRedis();
  if (!client) return null;
  try {
    return (await client.get<T>(key)) ?? null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number) {
  const client = getRedis();
  if (!client) return;
  try {
    await client.set(key, value, { ex: ttlSeconds });
  } catch {
    /* cache is optional */
  }
}

/** Best-effort mutex. Returns true when this caller may proceed (also when Redis is unavailable). */
export async function tryLock(key: string, ttlSeconds: number): Promise<boolean> {
  const client = getRedis();
  if (!client) return true;
  try {
    return (await client.set(key, "1", { nx: true, ex: ttlSeconds })) !== null;
  } catch {
    return true;
  }
}

export async function cacheDel(...keys: string[]) {
  const client = getRedis();
  if (!client || !keys.length) return;
  try {
    await client.del(...keys);
  } catch {
    /* cache is optional */
  }
}

export type ReserveResult = "ok" | "duplicate" | "guest_limit" | "ip_limit" | "unavailable";

/**
 * Idempotent upload reservation. A retry of the same photo (same clientPhotoId) is "duplicate"
 * and is allowed through without being counted twice. Returns "unavailable" when Redis is
 * not configured/down so the caller can use its durable fallback.
 */
export async function reserveUpload(args: {
  eventId: string;
  guestToken: string;
  ipHash: string | null;
  clientPhotoId: string;
  guestLimit: number;
  ipLimitPerHour: number;
}): Promise<ReserveResult> {
  const client = getRedis();
  if (!client) return "unavailable";
  try {
    const seen = await client.set(`up:seen:${args.eventId}:${args.clientPhotoId}`, "1", { nx: true, ex: 86400 });
    if (seen === null) return "duplicate";

    const guestKey = `up:guest:${args.eventId}:${args.guestToken}`;
    const p = client.pipeline();
    p.incr(guestKey);
    if (args.ipHash) p.incr(`up:ip:${args.eventId}:${args.ipHash}`);
    const out = (await p.exec()) as number[];
    const guestCount = out[0];
    const ipCount = args.ipHash ? out[1] : 0;
    const refund = async () => {
      const r = client.pipeline();
      r.decr(guestKey);
      if (args.ipHash) r.decr(`up:ip:${args.eventId}:${args.ipHash}`);
      r.del(`up:seen:${args.eventId}:${args.clientPhotoId}`);
      await r.exec();
    };
    if (guestCount === 1) await client.expire(guestKey, 60 * 60 * 24 * 30);
    if (args.ipHash && ipCount === 1) await client.expire(`up:ip:${args.eventId}:${args.ipHash}`, 3600);
    if (guestCount > args.guestLimit) {
      await refund();
      return "guest_limit";
    }
    if (args.ipHash && ipCount > args.ipLimitPerHour) {
      await refund();
      return "ip_limit";
    }
    return "ok";
  } catch (error) {
    console.error("Redis upload reservation failed; falling back to the database check.", error);
    return "unavailable";
  }
}
