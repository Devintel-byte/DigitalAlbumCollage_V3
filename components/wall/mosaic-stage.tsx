"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { EventBranding, WallPhoto } from "@/lib/database/types";
import { computeMosaic } from "@/lib/layout/mosaic";
import { computeNatural } from "@/lib/layout/natural";
import { logoFrame } from "@/lib/layout/frame";
import { useLogoAspect } from "./use-logo-aspect";
import { computeFeatured } from "@/lib/layout/featured";
import type { PlacedRect } from "@/lib/layout/types";
import { animateEntrance, animateFeaturedIn, animateFeaturedOut, animateMove, staggerMs } from "@/lib/animations/wall";
import { readableOn } from "@/lib/color";
import { WallLogo } from "./wall-logo";

export interface MosaicStageProps {
  photos: WallPhoto[];
  branding: EventBranding;
  eventName: string;
  /** SVG markup of the guest-upload QR code (shown in the footer band) */
  qrSvg?: string | null;
  /** fill the screen (public wall) or the parent box (previews / landing) */
  contained?: boolean;
  /** show everything immediately, with no staged arrival (used when the data is edited live) */
  instant?: boolean;
  /** hide the ticker / QR band (small previews) */
  chrome?: boolean;
  className?: string;
}

const MIN_CELL_PX = 44;

function preload(url: string, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => resolve();
    img.onload = () => (img.decode ? img.decode().then(done, done) : done());
    img.onerror = done;
    img.src = url;
    setTimeout(done, timeoutMs);
  });
}

interface TileProps {
  photo: WallPhoto;
  rect: PlacedRect;
  radius: number;
  showName: boolean;
  showTable: boolean;
  useDisplay: boolean;
  glow: string;
  register: (id: string, el: HTMLDivElement | null) => void;
}

const Tile = memo(function Tile({ photo, rect, radius, showName, showTable, useDisplay, glow, register }: TileProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = useDisplay || !photo.thumbnail_url ? photo.display_url : photo.thumbnail_url;
  const caption = [showName ? photo.guest_name : null, showTable ? photo.guest_table : null].filter(Boolean).join(" · ");
  return (
    <div
      ref={(el) => register(photo.id, el)}
      className={`wall-tile${loaded ? " loaded" : ""}`}
      style={{
        width: rect.width,
        height: rect.height,
        transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
        transformOrigin: "0 0",
        borderRadius: radius,
        border: "1px solid color-mix(in srgb, var(--brand-border) 28%, transparent)",
      }}
    >
      <div className="shimmer" aria-hidden />
      {failed ? (
        <div className="absolute inset-0 grid place-items-center text-[10px] opacity-50">Photo unavailable</div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={(img) => { if (img?.complete && img.naturalWidth > 0) setLoaded(true); }}
          src={src}
          alt={photo.guest_name ? `Photo shared by ${photo.guest_name}` : "A moment shared at this event"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {caption && rect.width > 130 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate px-2 pb-1.5 pt-6 text-[11px] font-medium" style={{ background: "linear-gradient(transparent, rgb(0 0 0 / 0.55))", color: "#fff" }}>
          {caption}
        </div>
      )}
      <div data-glow aria-hidden className="pointer-events-none absolute inset-0 opacity-0" style={{ borderRadius: radius, boxShadow: `inset 0 0 0 2px ${glow}, inset 0 0 28px ${glow}` }} />
    </div>
  );
});

/** Keep recently removed items around for `ms` so they can animate out. */
function useLingering<T extends { key: string }>(items: T[], ms: number) {
  const [lingering, setLingering] = useState<(T & { leaving: boolean })[]>([]);
  const lastRef = useRef<T[]>([]);
  useEffect(() => {
    const keys = new Set(items.map((i) => i.key));
    const gone = lastRef.current.filter((p) => !keys.has(p.key));
    lastRef.current = items;
    setLingering((cur) => {
      const kept = cur.filter((c) => c.leaving && !keys.has(c.key));
      return [...items.map((i) => ({ ...i, leaving: false })), ...kept, ...gone.map((g) => ({ ...g, leaving: true }))].filter((v, i, a) => a.findIndex((x) => x.key === v.key) === i);
    });
    if (gone.length) {
      const t = setTimeout(() => setLingering((cur) => cur.filter((c) => !c.leaving)), ms);
      return () => clearTimeout(t);
    }
  }, [items, ms]);
  return lingering;
}

function FeaturedTile({ photo, rect, leaving, radius, speed, showName, hashtag, accent }: {
  photo: WallPhoto; rect: { x: number; y: number; width: number; height: number }; leaving: boolean; radius: number; speed: number; showName: boolean; hashtag: string | null; accent: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (leaving) void animateFeaturedOut(el, speed);
    else animateFeaturedIn(el, speed);
  }, [leaving, speed]);
  const name = [showName ? photo.guest_name : null, photo.guest_table].filter(Boolean).join(" · ");
  return (
    <div
      ref={ref}
      className="absolute left-0 top-0 overflow-hidden"
      style={{ width: rect.width, height: rect.height, transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`, borderRadius: radius * 1.6, boxShadow: `0 30px 80px -20px rgb(0 0 0 / 0.7), 0 0 0 3px ${accent}` , zIndex: 20 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.display_url} alt="" className="size-full object-cover" draggable={false} />
      {(name || hashtag) && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-5 pb-4 pt-16 text-white" style={{ background: "linear-gradient(transparent, rgb(0 0 0 / 0.7))" }}>
          <span className="truncate text-xl font-semibold tracking-tight">{name}</span>
          {hashtag && <span className="shrink-0 text-base font-medium opacity-90">{hashtag}</span>}
        </div>
      )}
    </div>
  );
}

export function MosaicStage({ photos, branding: b, eventName, qrSvg, contained, instant, chrome = true, className }: MosaicStageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tileEls = useRef(new Map<string, HTMLDivElement>());
  const prevRects = useRef(new Map<string, { x: number; y: number; width: number; height: number }>());
  const entering = useRef(new Set<string>());
  const displayIds = useRef(new Set<string>());
  const rowsHint = useRef(3);
  const kindRef = useRef<"natural" | "mosaic">("natural");
  const lastCount = useRef(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [shown, setShown] = useState<Set<string>>(() => new Set());
  const known = useRef(new Set<string>());
  const queue = useRef<string[]>([]);
  const primed = useRef(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const photoMap = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const speed = b.animation_speed || 1;

  // Admit photos: everything at once on first load; afterwards one at a time (staggered), preloaded.
  useEffect(() => {
    const ids = new Set(photos.map((p) => p.id));
    let removed = false;
    for (const id of [...known.current]) {
      if (!ids.has(id)) { known.current.delete(id); entering.current.delete(id); removed = true; }
    }
    queue.current = queue.current.filter((id) => ids.has(id));
    const fresh = photos.filter((p) => !known.current.has(p.id));
    if (!primed.current || instant) {
      photos.forEach((p) => known.current.add(p.id));
      primed.current = photos.length > 0 || primed.current;
      setShown(new Set(photos.map((p) => p.id)));
      return;
    }
    fresh.forEach((p) => { known.current.add(p.id); queue.current.push(p.id); });
    if (removed) setShown((cur) => new Set([...cur].filter((id) => ids.has(id))));
  }, [photos, instant]);

  // The ticker reads live values through refs so fresh data never restarts it mid-reveal.
  const live = useRef({ photoMap, style: b.animation_style, speed });
  live.current = { photoMap, style: b.animation_style, speed };

  useEffect(() => {
    if (instant) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      const id = queue.current.shift();
      if (id) {
        const p = live.current.photoMap.get(id);
        if (p) await preload(p.thumbnail_url ?? p.display_url);
        if (!stopped && live.current.photoMap.has(id)) {
          entering.current.add(id);
          setShown((cur) => new Set(cur).add(id));
        }
      }
      // Bursts drain faster, but never more than one reveal per ~120ms.
      const base = staggerMs(live.current.style, live.current.speed);
      const delay = Math.max(120, queue.current.length > 24 ? base * 0.25 : queue.current.length > 8 ? base * 0.55 : base);
      if (!stopped) timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 200);
    return () => { stopped = true; clearTimeout(timer); };
  }, [instant]);

  const bandH = chrome && (b.show_hashtag || b.show_footer) && size.height > 0 ? Math.round(Math.min(96, Math.max(44, size.height * 0.07))) : 0;
  const logoSize = Math.min(220, Math.max(44, (Math.min(size.width, size.height) / 1080) * b.logo_size));
  const gap = Math.round(b.gap * Math.min(1.6, Math.max(0.6, size.height / 1080)));
  const padding = Math.round(b.padding * Math.min(1.6, Math.max(0.6, size.height / 1080)));

  // The layout needs the logo's shape up front, so it is known before the first arrangement.
  const aspect = useLogoAspect(b.logo_url, b.logo_aspect);
  const frame = logoFrame(logoSize, aspect);
  const scale = Math.min(1.6, Math.max(0.6, size.height / 1080));
  const margin = Math.round((b.logo_margin ?? 20) * scale);

  const visible = useMemo(() => photos.filter((p) => shown.has(p.id)), [photos, shown]);

  const layout = useMemo(() => {
    if (!size.width || !size.height || (b.logo_url && aspect === null)) return null;
    if (visible.length < lastCount.current) rowsHint.current = 3;
    lastCount.current = visible.length;
    const items = visible.map((p) => ({ id: p.id, aspect: p.width / p.height }));
    const logo = {
      x: b.logo_position_x * size.width - frame.width / 2,
      y: b.logo_position_y * size.height - frame.height / 2,
      size: logoSize,
      width: frame.width,
      height: frame.height,
    };

    // While the wall is sparse every photo keeps its own shape (no cropping, no stretching). Once
    // they would have to shrink to roughly mosaic-cell size, hand over to the filled mosaic. The
    // way back needs a little more room than the way in, so it never flickers between the two.
    const minDim = Math.min(size.width, size.height);
    const natural = computeNatural(items, {
      width: size.width,
      height: size.height,
      padding,
      gap,
      insetBottom: bandH,
      logo,
      logoClearance: margin,
      minHeight: minDim * (kindRef.current === "mosaic" ? 0.3 : 0.22),
      maxHeight: minDim * 0.62,
    });
    if (natural) {
      kindRef.current = "natural";
      rowsHint.current = 3;
      return { rects: natural.rects, logo };
    }

    kindRef.current = "mosaic";
    const out = computeMosaic(items, {
      width: size.width,
      height: size.height,
      padding,
      gap,
      insetBottom: bandH,
      logoSize,
      logoX: b.logo_position_x,
      logoY: b.logo_position_y,
      logoWidth: frame.width,
      logoHeight: frame.height,
      logoMargin: margin,
      minRows: rowsHint.current,
      maxRows: Math.min(32, Math.max(8, Math.round(size.height / MIN_CELL_PX))),
      maxPhotos: 200,
    });
    rowsHint.current = Math.max(rowsHint.current, out.grid.rows);
    return { rects: out.rects, logo: out.logo };
  }, [visible, size.width, size.height, padding, gap, bandH, logoSize, frame.width, frame.height, margin, aspect, b.logo_url, b.logo_position_x, b.logo_position_y]);

  const register = useRef((id: string, el: HTMLDivElement | null) => {
    if (el) tileEls.current.set(id, el);
    else tileEls.current.delete(id);
  }).current;

  // FLIP: run after layout is committed, before paint.
  useLayoutEffect(() => {
    if (!layout) return;
    const next = new Map<string, { x: number; y: number; width: number; height: number }>();
    let moved = 0;
    for (const r of layout.rects) {
      next.set(r.id, { x: r.x, y: r.y, width: r.width, height: r.height });
      const el = tileEls.current.get(r.id);
      if (!el) continue;
      if (entering.current.has(r.id)) {
        entering.current.delete(r.id);
        animateEntrance(el, r, b.animation_style, speed);
        continue;
      }
      const prev = prevRects.current.get(r.id);
      if (prev && (Math.abs(prev.x - r.x) > 0.5 || Math.abs(prev.y - r.y) > 0.5 || Math.abs(prev.width - r.width) > 0.5 || Math.abs(prev.height - r.height) > 0.5)) {
        // Cap concurrent animations; tiles beyond the cap simply snap.
        if (moved++ < 90) animateMove(el, prev, r, speed);
      }
    }
    prevRects.current = next;
  }, [layout, b.animation_style, speed]);

  // Ambient light sweep, rarely.
  const sweepRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!chrome) return;
    const run = () => sweepRef.current?.animate([{ transform: "translateX(-60%) skewX(-14deg)", opacity: 0 }, { opacity: 0.5, offset: 0.4 }, { transform: "translateX(160%) skewX(-14deg)", opacity: 0 }], { duration: 4200, easing: "ease-in-out" });
    const first = setTimeout(run, 45_000);
    const every = setInterval(run, 150_000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [chrome]);

  const featured = useMemo(() => photos.filter((p) => p.featured && p.feature_slot).map((p) => ({ key: p.id, photo: p })), [photos]);
  const lingering = useLingering(featured, 500);
  const featuredRects = useMemo(() => {
    if (!layout) return new Map<string, { x: number; y: number; width: number; height: number }>();
    const list = computeFeatured(
      lingering.map((f) => ({ slot: f.photo.feature_slot ?? 1, id: f.photo.id, aspect: f.photo.width / f.photo.height })),
      size,
      layout.logo,
      { padding, gap, clearance: margin, insetBottom: bandH },
    );
    return new Map(list.map((r) => [r.id, r]));
  }, [lingering, layout, size, padding, gap, bandH, margin]);

  const accent = b.accent_color;
  const bg = [b.background_gradient, b.background_image_url ? `url(${b.background_image_url}) center / cover` : null].filter(Boolean).join(", ");
  const style = {
    "--brand-bg": b.background_color,
    "--brand-fg": b.primary_color,
    "--brand-accent": accent,
    "--brand-border": b.border_color,
    background: bg ? `${bg}, ${b.background_color}` : b.background_color,
    position: contained ? "absolute" : "fixed",
    cursor: contained ? "auto" : "none",
    inset: 0,
  } as CSSProperties;

  return (
    <div ref={rootRef} className={`wall-stage ${className ?? ""}`} style={style} aria-label={`${eventName} photo wall`}>
      {layout?.rects.map((r) => {
        const p = photoMap.get(r.id);
        if (!p) return null;
        if (Math.max(r.width, r.height) > 380) displayIds.current.add(r.id);
        return (
          <Tile key={r.id} photo={p} rect={r} radius={b.corner_radius} showName={b.show_guest_names} showTable={b.show_table_labels} useDisplay={displayIds.current.has(r.id)} glow={accent} register={register} />
        );
      })}

      {layout && lingering.map((f) => {
        const rect = featuredRects.get(f.photo.id);
        if (!rect) return null;
        return <FeaturedTile key={f.key} photo={f.photo} rect={rect} leaving={f.leaving} radius={b.corner_radius} speed={speed} showName={b.show_guest_names} hashtag={b.show_hashtag ? b.hashtag : null} accent={accent} />;
      })}

      {layout && <WallLogo url={b.logo_url} box={layout.logo} background={b.background_color} accent={accent} initial={eventName.slice(0, 1).toUpperCase()} />}

      <div ref={sweepRef} aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-0" style={{ background: "linear-gradient(90deg, transparent, rgb(255 255 255 / 0.12), transparent)", zIndex: 40 }} />

      {bandH > 0 && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-6" style={{ height: bandH, paddingInline: padding + 6, zIndex: 35 }}>
          <div className="min-w-0 truncate font-semibold tracking-tight" style={{ fontSize: Math.max(14, bandH * 0.4), color: "var(--brand-fg)" }}>
            {b.show_hashtag && b.hashtag ? <span style={{ color: accent }}>{b.hashtag}</span> : null}
            {b.show_footer && b.footer_text ? <span className="ml-3 opacity-75">{b.footer_text}</span> : null}
          </div>
          {b.show_footer && qrSvg && (
            <div className="flex items-center gap-3">
              <span className="hidden font-medium opacity-75 sm:block" style={{ fontSize: Math.max(12, bandH * 0.3), color: "var(--brand-fg)" }}>Scan to add your photo</span>
              <div aria-hidden className="shrink-0 rounded-md bg-white p-1 [&>svg]:size-full" style={{ width: bandH - 10, height: bandH - 10 }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
            </div>
          )}
        </div>
      )}

      {!layout?.rects.length && chrome && (
        <div className="absolute inset-0 grid place-items-center text-center" style={{ color: "var(--brand-fg)" }}>
          <div style={{ marginTop: logoSize * 1.2 }}>
            <p className="text-2xl font-semibold tracking-tight">{b.welcome_message}</p>
            <p className="mt-2 opacity-70">Photos will appear here as guests share them.</p>
          </div>
        </div>
      )}
      <span className="sr-only" style={{ color: readableOn(b.background_color) }}>{eventName}</span>
    </div>
  );
}
