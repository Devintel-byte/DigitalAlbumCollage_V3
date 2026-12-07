import type {
  Footprint,
  LayoutOptions,
  LayoutPhoto,
  MosaicLayout,
  PlacedRect,
} from "./types";
import { logoHole } from "./frame";

/** Footprints supported by the engine, in (cols x rows). */
export const FOOTPRINTS: Footprint[] = [
  { w: 1, h: 1 },
  { w: 1, h: 2 },
  { w: 2, h: 1 },
  { w: 2, h: 2 },
  { w: 1, h: 3 },
  { w: 3, h: 1 },
];

const FREE = -1;
const BLOCKED = -2;
const MIN_ROWS = 3;
const DEFAULT_MAX_ROWS = 16;

/** FNV-1a, deterministic per photo id */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

interface Grid {
  /** number of column / row tracks */
  cols: number;
  rows: number;
  /** regular rows across the full height (the "ladder" step) */
  ladder: number;
  /** regular cell size */
  cw: number;
  ch: number;
  gap: number;
  xs: number[];
  ws: number[];
  ys: number[];
  hs: number[];
  occ: Int32Array;
}

/**
 * Split one axis into tracks so that a run of tracks is exactly the logo's cleared area. The cells before
 * and after it are stretched to fill their side, so the space around the logo is exact rather than
 * rounded up to whole cells.
 */
function tracks(a0: number, a1: number, h0: number, h1: number, target: number, gap: number) {
  let lo = Math.max(a0, Math.min(h0, a1));
  let hi = Math.max(lo, Math.min(h1, a1));
  let before = lo - gap - a0;
  let after = a1 - hi - gap;
  // A sliver of space beside the logo is not worth a cell: the logo track absorbs it.
  if (before < target / 3) { before = 0; lo = a0; }
  if (after < target / 3) { after = 0; hi = a1; }
  const pos: number[] = [];
  const len: number[] = [];
  const side = (start: number, length: number) => {
    if (length < 0) return 0;
    const n = Math.max(1, Math.round((length + gap) / (target + gap)));
    const size = (length - (n - 1) * gap) / n;
    for (let i = 0; i < n; i++) { pos.push(start + i * (size + gap)); len.push(size); }
    return n;
  };
  if (before > 0) side(a0, before);
  const hole = pos.length;
  // A large cleared area is itself split into ordinary-sized tracks, so the rows and columns that
  // cross it elsewhere on the wall stay normal.
  const holeCount = side(lo, hi - lo);
  if (after > 0) side(hi + gap, after);
  return { pos, len, hole, holeCount };
}

function buildGrid(o: LayoutOptions, ladder: number): Grid {
  const innerW = o.width - 2 * o.padding;
  const innerH = o.height - 2 * o.padding - (o.insetBottom ?? 0);
  const ch = (innerH - (ladder - 1) * o.gap) / ladder;
  const regularCols = Math.max(2, Math.round((innerW + o.gap) / (ch + o.gap)));
  const cw = (innerW - (regularCols - 1) * o.gap) / regularCols;

  const hole = logoHole({
    cx: (o.logoX ?? 0.5) * o.width,
    cy: (o.logoY ?? 0.5) * o.height,
    width: o.logoWidth ?? o.logoSize,
    height: o.logoHeight ?? o.logoSize,
    margin: o.logoMargin ?? o.logoClearance ?? o.gap * 2,
    gap: o.gap,
    viewport: o,
  });
  const x = tracks(o.padding, o.padding + innerW, hole.x0, hole.x1, cw, o.gap);
  const y = tracks(o.padding, o.padding + innerH, hole.y0, hole.y1, ch, o.gap);

  const cols = x.pos.length;
  const rows = y.pos.length;
  const occ = new Int32Array(cols * rows).fill(FREE);
  for (let r = y.hole; r < y.hole + y.holeCount; r++)
    for (let c = x.hole; c < x.hole + x.holeCount; c++) occ[r * cols + c] = BLOCKED;
  return { cols, rows, ladder, cw, ch, gap: o.gap, xs: x.pos, ws: x.len, ys: y.pos, hs: y.len, occ };
}

const spanW = (g: Grid, c: number, w: number) => g.xs[c + w - 1] + g.ws[c + w - 1] - g.xs[c];
const spanH = (g: Grid, r: number, h: number) => g.ys[r + h - 1] + g.hs[r + h - 1] - g.ys[r];

function rectFree(g: Grid, c: number, r: number, f: Footprint): boolean {
  if (c + f.w > g.cols || r + f.h > g.rows) return false;
  // Never place a photo into a thin sliver: tracks beside the logo can be narrower than a cell.
  if (spanW(g, c, f.w) < g.cw * 0.6 || spanH(g, r, f.h) < g.ch * 0.6) return false;
  for (let y = r; y < r + f.h; y++)
    for (let x = c; x < c + f.w; x++) if (g.occ[y * g.cols + x] !== FREE) return false;
  return true;
}

function firstFree(g: Grid, f: Footprint): number {
  for (let r = 0; r + f.h <= g.rows; r++)
    for (let c = 0; c + f.w <= g.cols; c++) if (rectFree(g, c, r, f)) return r * g.cols + c;
  return -1;
}

/** Absolute log aspect mismatch between a photo and a block of tracks. */
function aspectError(g: Grid, photoAspect: number, c: number, r: number, w: number, h: number) {
  return Math.abs(Math.log(photoAspect / (spanW(g, c, w) / Math.max(1, spanH(g, r, h)))));
}

function stamp(g: Grid, idx: number, c: number, r: number, f: Footprint) {
  for (let y = r; y < r + f.h; y++)
    for (let x = c; x < c + f.w; x++) g.occ[y * g.cols + x] = idx;
}

interface Slot {
  c: number;
  r: number;
  w: number;
  h: number;
}

function tryPlaceAll(g: Grid, photos: LayoutPhoto[], slots: Slot[]): boolean {
  const total = g.cols * g.rows;
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const a = clampAspect(p.aspect);
    // ~16% of photos are "heroes" that prefer bigger footprints for visual variety
    const hero = hash32(p.id) % 100 < 16;
    let best: { score: number; pos: number; f: Footprint } | null = null;
    for (const f of FOOTPRINTS) {
      const pos = firstFree(g, f);
      if (pos < 0) continue;
      const area = f.w * f.h;
      let score = aspectError(g, a, pos % g.cols, Math.floor(pos / g.cols), f.w, f.h) * 1.0 + (pos / total) * 0.45;
      if (hero && area >= 2) score -= 0.18;
      if (!hero && area >= 4) score += 0.3;
      if (p.featured && area < 2) score += 0.65;
      if (p.featured && area >= 4) score -= 0.4;
      if (best === null || score < best.score - 1e-9) best = { score, pos, f };
    }
    if (!best) return false;
    const c = best.pos % g.cols;
    const r = Math.floor(best.pos / g.cols);
    stamp(g, i, c, r, best.f);
    slots[i] = { c, r, w: best.f.w, h: best.f.h };
  }
  return true;
}

function clampAspect(a: number) {
  if (!isFinite(a) || a <= 0) return 1;
  return Math.min(4, Math.max(0.25, a));
}

/**
 * Grow photos into leftover free cells. A photo only grows by a full edge strip of
 * free cells (so it stays a rectangle). Picks the growth with the best aspect fit.
 */
function fillHoles(g: Grid, photos: LayoutPhoto[], slots: Slot[]) {
  const maxSpan = 5; // never let a single photo exceed 5 tracks in either direction
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 4000) {
    changed = false;
    for (let cell = 0; cell < g.occ.length; cell++) {
      if (g.occ[cell] !== FREE) continue;
      const c = cell % g.cols;
      const r = Math.floor(cell / g.cols);
      let best: { err: number; idx: number; slot: Slot } | null = null;
      const consider = (nc: number, nr: number) => {
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) return;
        const owner = g.occ[nr * g.cols + nc];
        if (owner < 0) return;
        const s = slots[owner];
        const asp = clampAspect(photos[owner].aspect);
        const cands: Slot[] = [];
        // right
        if (c === s.c + s.w && r >= s.r && r < s.r + s.h) cands.push({ ...s, w: s.w + 1 });
        // left
        if (c === s.c - 1 && r >= s.r && r < s.r + s.h) cands.push({ ...s, c: s.c - 1, w: s.w + 1 });
        // down
        if (r === s.r + s.h && c >= s.c && c < s.c + s.w) cands.push({ ...s, h: s.h + 1 });
        // up
        if (r === s.r - 1 && c >= s.c && c < s.c + s.w) cands.push({ ...s, r: s.r - 1, h: s.h + 1 });
        for (const n of cands) {
          if (n.w > maxSpan || n.h > maxSpan) continue;
          if (!extensionFree(g, s, n)) continue;
          const err = aspectError(g, asp, n.c, n.r, n.w, n.h);
          if (best === null || err < best.err) best = { err, idx: owner, slot: n };
        }
      };
      consider(c - 1, r);
      consider(c + 1, r);
      consider(c, r - 1);
      consider(c, r + 1);
      if (best) {
        const b = best as { err: number; idx: number; slot: Slot };
        stamp(g, b.idx, b.slot.c, b.slot.r, { w: b.slot.w, h: b.slot.h });
        slots[b.idx] = b.slot;
        changed = true;
      }
    }
  }
}

function extensionFree(g: Grid, from: Slot, to: Slot): boolean {
  for (let y = to.r; y < to.r + to.h; y++) {
    for (let x = to.c; x < to.c + to.w; x++) {
      const inside = x >= from.c && x < from.c + from.w && y >= from.r && y < from.r + from.h;
      if (inside) continue;
      if (g.occ[y * g.cols + x] !== FREE) return false;
    }
  }
  return true;
}

function toRect(g: Grid, id: string, s: Slot): PlacedRect {
  return {
    id,
    x: g.xs[s.c],
    y: g.ys[s.r],
    width: spanW(g, s.c, s.w),
    height: spanH(g, s.r, s.h),
    col: s.c,
    row: s.r,
    cols: s.w,
    rows: s.h,
  };
}

/**
 * Compute the mosaic. Pure & deterministic: same input => same output.
 * Photos are placed in the order given (callers pass oldest-first) so adding a photo
 * at the end only changes positions locally while the grid size stays the same.
 */
export function computeMosaic(input: LayoutPhoto[], opts: LayoutOptions): MosaicLayout {
  const maxPhotos = opts.maxPhotos ?? 400;
  let photos = input;
  let overflow: string[] = [];
  if (photos.length > maxPhotos) {
    overflow = photos.slice(0, photos.length - maxPhotos).map((p) => p.id);
    photos = photos.slice(photos.length - maxPhotos);
  }

  const maxRows = Math.max(MIN_ROWS, opts.maxRows ?? DEFAULT_MAX_ROWS);
  const startRows = Math.min(maxRows, Math.max(MIN_ROWS, opts.minRows ?? MIN_ROWS));
  const frameW = opts.logoWidth ?? opts.logoSize;
  const frameH = opts.logoHeight ?? opts.logoSize;
  const logo = {
    x: (opts.logoX ?? 0.5) * opts.width - frameW / 2,
    y: (opts.logoY ?? 0.5) * opts.height - frameH / 2,
    size: opts.logoSize,
    width: frameW,
    height: frameH,
  };

  let grid: Grid | null = null;
  let slots: Slot[] = [];
  let used = photos;
  for (let rows = startRows; rows <= maxRows; rows++) {
    const g = buildGrid(opts, rows);
    const s: Slot[] = new Array(photos.length);
    if (tryPlaceAll(g, photos, s)) {
      grid = g;
      slots = s;
      break;
    }
    if (rows === maxRows) {
      // Wall is saturated at the smallest allowed cell: keep the newest photos that fit.
      grid = g;
      let keep = photos.length;
      while (keep > 0) {
        keep = Math.floor(keep * 0.97) - 1;
        const g2 = buildGrid(opts, rows);
        const s2: Slot[] = new Array(Math.max(0, keep));
        const sub = photos.slice(photos.length - Math.max(0, keep));
        if (keep <= 0 || tryPlaceAll(g2, sub, s2)) {
          grid = g2;
          slots = s2;
          used = sub;
          overflow = overflow.concat(photos.slice(0, photos.length - sub.length).map((p) => p.id));
          break;
        }
      }
    }
  }
  if (!grid) grid = buildGrid(opts, startRows);

  if (opts.fillHoles !== false && used.length > 0) fillHoles(grid, used, slots);

  const rects = used.map((p, i) => toRect(grid!, p.id, slots[i]));
  let free = 0;
  let usable = 0;
  for (let i = 0; i < grid.occ.length; i++) {
    if (grid.occ[i] === BLOCKED) continue;
    usable++;
    if (grid.occ[i] === FREE) free++;
  }
  return {
    rects,
    overflow,
    grid: { cols: grid.cols, rows: grid.ladder },
    cell: { width: grid.cw, height: grid.ch },
    logo,
    coverage: usable === 0 ? 1 : (usable - free) / usable,
  };
}
