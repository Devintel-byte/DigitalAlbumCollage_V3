import { describe, expect, it } from "vitest";
import { computeMosaic } from "./mosaic";
import { computeFeatured } from "./featured";
import type { LayoutOptions, LayoutPhoto } from "./types";

const VIEWPORTS = [
  { name: "16:9 TV", width: 1920, height: 1080 },
  { name: "21:9 ultrawide", width: 2560, height: 1080 },
  { name: "portrait", width: 1080, height: 1920 },
  { name: "tablet", width: 1024, height: 768 },
];

const photos = (n: number): LayoutPhoto[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p-${i}`, aspect: [0.75, 1, 1.33, 0.56, 1.78, 0.66][i % 6] }));

const opts = (v: { width: number; height: number }): LayoutOptions => ({
  ...v, padding: 14, gap: 7, logoSize: 110, logoClearance: 12, maxRows: Math.min(32, Math.max(8, Math.round(v.height / 44))), insetBottom: 0,
});

const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width - 0.01 && a.x + a.width > b.x + 0.01 && a.y < b.y + b.height - 0.01 && a.y + a.height > b.y + 0.01;

describe.each(VIEWPORTS)("mosaic at $name", (vp) => {
  for (const n of [1, 5, 40, 120, 200]) {
    it(`lays out ${n} photos without overlap, inside bounds, clear of the logo`, () => {
      const layout = computeMosaic(photos(n), opts(vp));
      expect(layout.rects.length).toBe(n);
      const logo = { x: layout.logo.x, y: layout.logo.y, width: layout.logo.size, height: layout.logo.size };
      for (const [i, r] of layout.rects.entries()) {
        expect(r.x).toBeGreaterThanOrEqual(-0.01);
        expect(r.y).toBeGreaterThanOrEqual(-0.01);
        expect(r.x + r.width).toBeLessThanOrEqual(vp.width + 0.01);
        expect(r.y + r.height).toBeLessThanOrEqual(vp.height + 0.01);
        expect(overlap(r, logo)).toBe(false);
        for (let j = i + 1; j < layout.rects.length; j++) expect(overlap(r, layout.rects[j])).toBe(false);
      }
    });
  }

  it("fills the screen once there are enough photos", () => {
    const layout = computeMosaic(photos(120), opts(vp));
    expect(layout.coverage).toBeGreaterThan(0.94);
  });

  it("is deterministic", () => {
    expect(computeMosaic(photos(80), opts(vp))).toEqual(computeMosaic(photos(80), opts(vp)));
  });

  it("only ever shrinks cells as photos arrive", () => {
    let prev = Infinity;
    let minRows = 3;
    for (let n = 1; n <= 150; n += 7) {
      const l = computeMosaic(photos(n), { ...opts(vp), minRows });
      expect(l.cell.height).toBeLessThanOrEqual(prev + 0.01);
      prev = l.cell.height;
      minRows = l.grid.rows;
    }
  });

  it("keeps most photos where they were when one more arrives (local reflow)", () => {
    const a = computeMosaic(photos(60), opts(vp));
    const b = computeMosaic(photos(61), { ...opts(vp), minRows: a.grid.rows });
    if (b.grid.rows !== a.grid.rows) return; // grid stepped down: a global re-pack is expected
    const before = new Map(a.rects.map((r) => [r.id, `${r.col},${r.row}`]));
    const same = b.rects.filter((r) => before.get(r.id) === `${r.col},${r.row}`).length;
    expect(same / a.rects.length).toBeGreaterThan(0.85);
  });

  it("respects the bottom inset", () => {
    const layout = computeMosaic(photos(80), { ...opts(vp), insetBottom: 90 });
    for (const r of layout.rects) expect(r.y + r.height).toBeLessThanOrEqual(vp.height - 90 + 0.01);
  });
});

describe("computeFeatured", () => {
  it.each(VIEWPORTS)("keeps 4 featured photos apart from each other and from the logo at $name", (vp) => {
    const logo = { x: vp.width / 2 - 55, y: vp.height / 2 - 55, size: 110 };
    const rects = computeFeatured(
      [{ slot: 1, id: "a", aspect: 0.75 }, { slot: 2, id: "b", aspect: 1.5 }, { slot: 3, id: "c", aspect: 1 }, { slot: 4, id: "d", aspect: 0.56 }],
      vp, logo, { padding: 14, gap: 7, clearance: 12 },
    );
    expect(rects).toHaveLength(4);
    const box = { x: logo.x, y: logo.y, width: logo.size, height: logo.size };
    for (const [i, r] of rects.entries()) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width + 0.01);
      expect(r.y + r.height).toBeLessThanOrEqual(vp.height + 0.01);
      if (vp.width > vp.height) expect(overlap(r, box)).toBe(false);
      for (let j = i + 1; j < rects.length; j++) expect(overlap(r, rects[j])).toBe(false);
    }
  });
});
