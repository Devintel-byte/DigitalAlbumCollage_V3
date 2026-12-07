import { describe, expect, it } from "vitest";
import { computeNatural, type NaturalOptions } from "./natural";

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
  { width: 1024, height: 768 },
  { width: 1080, height: 1920 },
];
const ASPECTS = [0.75, 1.5, 1, 0.56, 1.78, 0.67, 1.33];
const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, aspect: ASPECTS[i % ASPECTS.length] }));

const opts = (v: { width: number; height: number }): NaturalOptions => ({
  ...v, padding: 14, gap: 7, insetBottom: 0,
  logo: { x: v.width / 2 - 55, y: v.height / 2 - 55, size: 110 },
  logoClearance: 20, minHeight: Math.min(v.width, v.height) * 0.2, maxHeight: Math.min(v.width, v.height) * 0.62,
});

const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width - 0.01 && a.x + a.width > b.x + 0.01 && a.y < b.y + b.height - 0.01 && a.y + a.height > b.y + 0.01;

describe.each(VIEWPORTS)("natural layout at $width×$height", (vp) => {
  for (const n of [1, 2, 3, 6, 12]) {
    it(`${n} photos: exact aspect ratios, no overlap, clear of the logo`, () => {
      const o = opts(vp);
      const out = computeNatural(photos(n), o);
      expect(out).not.toBeNull();
      const logo = { x: o.logo.x, y: o.logo.y, width: o.logo.size, height: o.logo.size };
      const input = photos(n);
      for (const [i, r] of out!.rects.entries()) {
        const want = input.find((p) => p.id === r.id)!.aspect;
        expect(r.width / r.height).toBeCloseTo(want, 3); // never cropped or stretched
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(vp.width + 0.01);
        expect(r.y + r.height).toBeLessThanOrEqual(vp.height + 0.01);
        expect(overlap(r, logo)).toBe(false);
        for (let j = i + 1; j < out!.rects.length; j++) expect(overlap(r, out!.rects[j])).toBe(false);
      }
    });
  }

  it("photos get smaller as more arrive, and it gives up (null) once they'd be below the minimum", () => {
    const o = opts(vp);
    let prev = Infinity;
    let gaveUp = false;
    for (let n = 1; n <= 80; n++) {
      const out = computeNatural(photos(n), o);
      if (!out) { gaveUp = true; continue; }
      expect(gaveUp).toBe(false); // once it can't fit it never fits again
      expect(out.photoHeight).toBeLessThanOrEqual(prev + 0.6);
      prev = out.photoHeight;
    }
    expect(gaveUp).toBe(true);
  });

  it("is deterministic", () => {
    expect(computeNatural(photos(9), opts(vp))).toEqual(computeNatural(photos(9), opts(vp)));
  });
});

it("a single portrait photo keeps its shape and sits beside the logo, not on it", () => {
  const o = opts({ width: 1920, height: 1080 });
  const out = computeNatural([{ id: "a", aspect: 0.75 }], o)!;
  expect(out.rects[0].width / out.rects[0].height).toBeCloseTo(0.75, 3);
  expect(out.rects[0].x + out.rects[0].width).toBeLessThan(o.logo.x);
});
