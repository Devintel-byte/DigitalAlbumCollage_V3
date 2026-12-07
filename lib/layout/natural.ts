import type { LayoutPhoto, LogoRect, PlacedRect } from "./types";
import { logoHole } from "./frame";

export interface NaturalOptions {
  width: number;
  height: number;
  padding: number;
  gap: number;
  /** px reserved at the bottom (ticker / QR) */
  insetBottom?: number;
  logo: LogoRect;
  /** visible distance from the logo frame to the nearest photo */
  logoClearance: number;
  /** smallest photo height to consider, px. Below this the caller should use the mosaic. */
  minHeight: number;
  /** largest photo height, px (stops a lone first photo from filling the whole screen) */
  maxHeight: number;
}

export interface NaturalLayout {
  rects: PlacedRect[];
  /** the single photo height every photo shares */
  photoHeight: number;
}

interface Region { x: number; y: number; width: number; height: number }
interface Row { used: number; items: number[] }
interface Bucket { region: Region; rows: Row[]; usedArea: number }

const clampAspect = (a: number) => (!isFinite(a) || a <= 0 ? 1 : Math.min(4, Math.max(0.25, a)));

/**
 * Sparse-wall layout: every photo keeps its own aspect ratio (nothing is cropped or stretched).
 * Photos share one height, chosen as large as will fit, and are spread over the areas around
 * the centre logo: the left side, the right side, then above and below the logo.
 * Returns null when they would have to be smaller than `minHeight`; the caller then switches
 * to the filled mosaic.
 */
export function computeNatural(photos: LayoutPhoto[], o: NaturalOptions): NaturalLayout | null {
  if (photos.length === 0) return { rects: [], photoHeight: o.maxHeight };

  const top = o.padding;
  const bottom = o.height - o.padding - (o.insetBottom ?? 0);
  const left = o.padding;
  const right = o.width - o.padding;
  const frameW = o.logo.width ?? o.logo.size;
  const frameH = o.logo.height ?? o.logo.size;
  const { x0: lx0, x1: lx1, y0: ly0, y1: ly1 } = logoHole({
    cx: o.logo.x + frameW / 2,
    cy: o.logo.y + frameH / 2,
    width: frameW,
    height: frameH,
    margin: o.logoClearance,
    gap: o.gap,
    viewport: o,
  });

  // Landscape screens: the big areas are left and right of the logo. Portrait screens (phones,
  // vertical totems): they are above and below it. The narrow remainder is used last.
  const sides: Region[] = [
    { x: left, y: top, width: lx0 - o.gap - left, height: bottom - top },
    { x: lx1 + o.gap, y: top, width: right - (lx1 + o.gap), height: bottom - top },
  ];
  const centre: Region[] = [
    { x: lx0, y: top, width: lx1 - lx0, height: ly0 - o.gap - top },
    { x: lx0, y: ly1 + o.gap, width: lx1 - lx0, height: bottom - (ly1 + o.gap) },
  ];
  const bands: Region[] = [
    { x: left, y: top, width: right - left, height: ly0 - o.gap - top },
    { x: left, y: ly1 + o.gap, width: right - left, height: bottom - (ly1 + o.gap) },
  ];
  const strips: Region[] = [
    { x: left, y: ly0, width: lx0 - o.gap - left, height: ly1 - ly0 },
    { x: lx1 + o.gap, y: ly0, width: right - (lx1 + o.gap), height: ly1 - ly0 },
  ];
  const regions: Region[] = (o.width >= o.height ? [...sides, ...centre] : [...bands, ...strips]).filter(
    (r) => r.width > 24 && r.height > 24,
  );
  if (!regions.length) return null;

  const aspects = photos.map((p) => clampAspect(p.aspect));

  const assign = (h: number): Bucket[] | null => {
    const buckets: Bucket[] = regions.map((region) => ({ region, rows: [], usedArea: 0 }));
    for (let i = 0; i < photos.length; i++) {
      const w = h * aspects[i];
      let best: { b: Bucket; row: Row | null; score: number } | null = null;
      for (const b of buckets) {
        if (w > b.region.width) continue;
        const rowCap = Math.floor((b.region.height + o.gap) / (h + o.gap));
        // best-fit existing row (least space left over)
        let fit: Row | null = null;
        let leftover = Infinity;
        for (const r of b.rows) {
          const rest = b.region.width - (r.used + o.gap + w);
          if (rest >= 0 && rest < leftover) { fit = r; leftover = rest; }
        }
        if (!fit && b.rows.length >= rowCap) continue;
        // Spread photos over regions in proportion to their size.
        const score = b.usedArea / (b.region.width * b.region.height) + (fit ? 0 : 0.0001);
        if (!best || score < best.score - 1e-9) best = { b, row: fit, score };
      }
      if (!best) return null;
      let row = best.row;
      if (!row) { row = { used: 0, items: [] }; best.b.rows.push(row); }
      row.used += (row.items.length ? o.gap : 0) + w;
      row.items.push(i);
      best.b.usedArea += w * h;
    }
    return buckets;
  };

  let lo = o.minHeight;
  let hi = Math.min(o.maxHeight, Math.max(...regions.map((r) => r.height)));
  if (hi < lo || !assign(lo)) return null;
  let best = assign(lo)!;
  let bestH = lo;
  for (let i = 0; i < 22 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    const a = assign(mid);
    if (a) { best = a; bestH = mid; lo = mid; } else hi = mid;
  }

  const h = bestH;
  const rects: PlacedRect[] = [];
  for (const b of best) {
    const totalH = b.rows.length * h + Math.max(0, b.rows.length - 1) * o.gap;
    let y = b.region.y + (b.region.height - totalH) / 2;
    for (const row of b.rows) {
      let x = b.region.x + (b.region.width - row.used) / 2;
      for (const idx of row.items) {
        const w = h * aspects[idx];
        rects.push({ id: photos[idx].id, x, y, width: w, height: h, col: 0, row: 0, cols: 0, rows: 0 });
        x += w + o.gap;
      }
      y += h + o.gap;
    }
  }
  // Keep the caller's photo order (oldest first) so keys/animations stay stable.
  const order = new Map(photos.map((p, i) => [p.id, i]));
  rects.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return { rects, photoHeight: h };
}
