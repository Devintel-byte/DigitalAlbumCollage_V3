import type {
  Footprint,
  LayoutOptions,
  LayoutPhoto,
  MosaicLayout,
  PlacedRect,
} from "./types";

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
  cols: number;
  rows: number;
  cw: number;
  ch: number;
  pad: number;
  gap: number;
  occ: Int32Array;
}

function span(n: number, cell: number, gap: number) {
  return n * cell + (n - 1) * gap;
}

function buildGrid(o: LayoutOptions, rows: number): Grid {
  const innerW = o.width - 2 * o.padding;
  const innerH = o.height - 2 * o.padding - (o.insetBottom ?? 0);
  const ch0 = (innerH - (rows - 1) * o.gap) / rows;
  let cols = Math.round((innerW + o.gap) / (ch0 + o.gap));
  cols = Math.max(2, cols);
  const cw = (innerW - (cols - 1) * o.gap) / cols;
  const ch = ch0;
  const occ = new Int32Array(cols * rows).fill(FREE);

  // Block every cell touched by the logo + clearance
  const lx = (o.logoX ?? 0.5) * o.width;
  const ly = (o.logoY ?? 0.5) * o.height;
  const clr = o.logoClearance ?? o.gap * 2;
  const half = o.logoSize / 2 + clr;
  const x0 = lx - half;
  const x1 = lx + half;
  const y0 = ly - half;
  const y1 = ly + half;
  for (let r = 0; r < rows; r++) {
    const cy0 = o.padding + r * (ch + o.gap);
    const cy1 = cy0 + ch;
    // include the gap so no photo hugs the logo ring
    if (cy1 + o.gap / 2 <= y0 || cy0 - o.gap / 2 >= y1) continue;
    for (let c = 0; c < cols; c++) {
      const cx0 = o.padding + c * (cw + o.gap);
      const cx1 = cx0 + cw;
      if (cx1 + o.gap / 2 <= x0 || cx0 - o.gap / 2 >= x1) continue;
      occ[r * cols + c] = BLOCKED;
    }
  }
  return { cols, rows, cw, ch, pad: o.padding, gap: o.gap, occ };
}

function rectFree(g: Grid, c: number, r: number, f: Footprint): boolean {
  if (c + f.w > g.cols || r + f.h > g.rows) return false;
  for (let y = r; y < r + f.h; y++)
    for (let x = c; x < c + f.w; x++) if (g.occ[y * g.cols + x] !== FREE) return false;
  return true;
}

function firstFree(g: Grid, f: Footprint): number {
  for (let r = 0; r + f.h <= g.rows; r++)
    for (let c = 0; c + f.w <= g.cols; c++) if (rectFree(g, c, r, f)) return r * g.cols + c;
  return -1;
}

function aspectOf(g: Grid, w: number, h: number) {
  return span(w, g.cw, g.gap) / span(h, g.ch, g.gap);
}

/** Absolute log aspect mismatch between a photo and a rectangle of cells. */
function aspectError(g: Grid, photoAspect: number, w: number, h: number) {
  return Math.abs(Math.log(photoAspect / aspectOf(g, w, h)));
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
      let score = aspectError(g, a, f.w, f.h) * 1.0 + (pos / total) * 0.45;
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
  const maxSpan = 4; // never let a single photo exceed 4 cells in either direction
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
          const err = aspectError(g, asp, n.w, n.h);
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
    x: g.pad + s.c * (g.cw + g.gap),
    y: g.pad + s.r * (g.ch + g.gap),
    width: span(s.w, g.cw, g.gap),
    height: span(s.h, g.ch, g.gap),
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
  const logo = {
    x: (opts.logoX ?? 0.5) * opts.width - opts.logoSize / 2,
    y: (opts.logoY ?? 0.5) * opts.height - opts.logoSize / 2,
    size: opts.logoSize,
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
    grid: { cols: grid.cols, rows: grid.rows },
    cell: { width: grid.cw, height: grid.ch },
    logo,
    coverage: usable === 0 ? 1 : (usable - free) / usable,
  };
}
