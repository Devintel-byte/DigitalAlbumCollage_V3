/** Shared geometry of the centre logo: the drawn frame and the area photos must stay out of. */

/** Frame that wraps a logo of the given aspect (w/h); its longer side equals `size`. */
export function logoFrame(size: number, aspect: number | null) {
  const a = aspect && isFinite(aspect) && aspect > 0 ? Math.min(8, Math.max(0.125, aspect)) : 1;
  const pad = size * 0.07;
  return a >= 1
    ? { width: size, height: (size - 2 * pad) / a + 2 * pad }
    : { width: (size - 2 * pad) * a + 2 * pad, height: size };
}

/**
 * The area cleared for the logo. `margin` is the visible distance from the frame edge to the
 * nearest photo; photos are always `gap` away from this area, so only the rest is added here.
 */
export function logoHole(args: {
  cx: number;
  cy: number;
  width: number;
  height: number;
  margin: number;
  gap: number;
  viewport: { width: number; height: number };
}) {
  const limit = Math.min(args.viewport.width, args.viewport.height) * 0.5;
  const grow = Math.max(0, args.margin - args.gap);
  const w = Math.min(args.width + 2 * grow, Math.max(args.width, limit));
  const h = Math.min(args.height + 2 * grow, Math.max(args.height, limit));
  return { x0: args.cx - w / 2, x1: args.cx + w / 2, y0: args.cy - h / 2, y1: args.cy + h / 2 };
}
