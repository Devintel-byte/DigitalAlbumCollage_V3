export interface FeaturedInput {
  slot: number; // 1..4
  id: string;
  aspect: number; // width / height
}

export interface FeaturedRect {
  slot: number;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Box { x: number; y: number; width: number; height: number }

/**
 * Where featured photos grow to. They are an overlay on the mosaic (the base layout is never
 * mutated), so they live in two columns that sit either side of the centre logo:
 *   slot 1 -> left column, slot 2 -> right column, slot 3 -> left (second), slot 4 -> right (second)
 * Each photo keeps its own aspect ratio (no crop) inside its box.
 */
export function computeFeatured(
  inputs: FeaturedInput[],
  viewport: { width: number; height: number },
  logo: { x: number; y: number; size: number; width?: number },
  opts: { padding: number; gap: number; clearance?: number; insetBottom?: number } = { padding: 16, gap: 8 },
): FeaturedRect[] {
  const { width: W, height: H } = viewport;
  const pad = Math.max(opts.padding, 8) + 8;
  const clearance = opts.clearance ?? 20;
  const bottom = H - pad - (opts.insetBottom ?? 0);
  const top = pad;
  const logoLeft = logo.x - clearance;
  const logoRight = logo.x + (logo.width ?? logo.size) + clearance;

  const leftZone = { x0: pad, x1: Math.max(pad + 40, logoLeft - opts.gap) };
  const rightZone = { x0: Math.min(W - pad - 40, logoRight + opts.gap), x1: W - pad };
  // Zones that would be too narrow (tiny viewports) fall back to using the whole width.
  const narrow = leftZone.x1 - leftZone.x0 < W * 0.2;

  const colOf = (slot: number) => (slot % 2 === 1 ? "left" : "right");
  const bySide = { left: inputs.filter((i) => colOf(i.slot) === "left").sort((a, b) => a.slot - b.slot), right: inputs.filter((i) => colOf(i.slot) === "right").sort((a, b) => a.slot - b.slot) };

  const out: FeaturedRect[] = [];
  (["left", "right"] as const).forEach((side) => {
    const list = bySide[side];
    if (!list.length) return;
    const zone = narrow ? { x0: pad, x1: W - pad } : side === "left" ? leftZone : rightZone;
    const boxW = (zone.x1 - zone.x0) * 0.94;
    const slotH = (bottom - top - opts.gap * (list.length - 1)) / list.length;
    list.forEach((item, idx) => {
      const box: Box = { x: zone.x0 + ((zone.x1 - zone.x0) - boxW) / 2, y: top + idx * (slotH + opts.gap), width: boxW, height: slotH * 0.94 };
      const aspect = Math.min(4, Math.max(0.25, item.aspect || 1));
      let w = box.width;
      let h = w / aspect;
      if (h > box.height) { h = box.height; w = h * aspect; }
      out.push({
        slot: item.slot,
        id: item.id,
        x: box.x + (box.width - w) / 2,
        y: box.y + (slotH - h) / 2,
        width: w,
        height: h,
      });
    });
  });
  return out.sort((a, b) => a.slot - b.slot);
}
