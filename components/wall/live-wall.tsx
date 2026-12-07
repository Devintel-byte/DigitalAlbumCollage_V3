"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowser } from "@/lib/auth/browser";
import type { MemoryEvent, WallPhoto } from "@/lib/database/types";
import { MosaicStage } from "./mosaic-stage";

interface Props {
  initialEvent: MemoryEvent;
  initialPhotos: WallPhoto[];
  qrSvg: string | null;
}

const signature = (event: MemoryEvent, photos: WallPhoto[]) =>
  JSON.stringify(event.branding) + event.status + "|" + photos.map((p) => `${p.id}:${p.thumbnail_url ? 1 : 0}:${p.featured ? p.feature_slot : 0}`).join(",");

/**
 * The public display. Transport order of preference:
 *   1. Supabase Realtime (instant, free tier friendly) -> debounced snapshot refetch
 *   2. Snapshot polling (the safety net; faster when Realtime is down, slower when the tab is hidden)
 * Postgres stays the source of truth: every reconnect refetches the snapshot, so nothing is lost.
 */
export function LiveWall({ initialEvent, initialPhotos, qrSvg }: Props) {
  const [event, setEvent] = useState(initialEvent);
  const [photos, setPhotos] = useState(initialPhotos);
  const [live, setLive] = useState(true);
  const sig = useRef(signature(initialEvent, initialPhotos));
  const realtime = useRef(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef(false);

  const refresh = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(initialEvent.slug)}/snapshot`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const snap = (await res.json()) as { event: MemoryEvent; photos: WallPhoto[] };
      const next = signature(snap.event, snap.photos);
      if (next !== sig.current) {
        sig.current = next;
        setEvent(snap.event);
        setPhotos(snap.photos);
      }
      setLive(true);
    } catch {
      setLive(false);
    } finally {
      inflight.current = false;
    }
  }, [initialEvent.slug]);

  const soon = useCallback(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void refresh(), 450);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowser();
    const channel = supabase
      ?.channel(`wall:${initialEvent.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "photos", filter: `event_id=eq.${initialEvent.id}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "event_branding", filter: `event_id=eq.${initialEvent.id}` }, soon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "events", filter: `id=eq.${initialEvent.id}` }, soon)
      // Server nudge for changes the public can't see as row events (removals, rejections, status).
      .on("broadcast", { event: "wall" }, soon)
      .subscribe((status) => {
        if (!active) return;
        realtime.current = status === "SUBSCRIBED";
        // Any (re)subscription may have missed events: resync from Postgres.
        if (status === "SUBSCRIBED") void refresh();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive(false);
      });

    let timer: ReturnType<typeof setTimeout>;
    const loop = () => {
      const hidden = document.visibilityState === "hidden";
      const delay = hidden ? 60_000 : realtime.current ? 20_000 : 5_000;
      timer = setTimeout(() => { void refresh(); loop(); }, delay);
    };
    loop();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const onOnline = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(debounce.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [initialEvent.id, refresh, soon]);

  // Keep the screen awake and let the operator go fullscreen with F or a double click.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const acquire = async () => {
      try {
        lock = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null;
      } catch { /* not supported or denied */ }
    };
    void acquire();
    const reacquire = () => { if (document.visibilityState === "visible") void acquire(); };
    const toggle = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); };
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === "f") toggle(); };
    document.addEventListener("visibilitychange", reacquire);
    window.addEventListener("keydown", key);
    window.addEventListener("dblclick", toggle);
    return () => {
      document.removeEventListener("visibilitychange", reacquire);
      window.removeEventListener("keydown", key);
      window.removeEventListener("dblclick", toggle);
      void lock?.release();
    };
  }, []);

  return (
    <>
      <MosaicStage photos={photos} branding={event.branding} eventName={event.name} qrSvg={qrSvg} />
      {!live && (
        <div role="status" className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">
          <span className="size-2 rounded-full bg-[#ffb21e]" style={{ animation: "live-dot 1.2s ease-in-out infinite" }} />
          Reconnecting
        </div>
      )}
    </>
  );
}
