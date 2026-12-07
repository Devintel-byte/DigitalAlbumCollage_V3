import { describe, expect, it } from "vitest";
import { computeMosaic } from "./mosaic";
import { computeNatural } from "./natural";
import { computeFeatured } from "./featured";
import { logoFrame } from "./frame";

const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p-${i}`, aspect: [0.75, 1, 1.33, 0.56, 1.78, 0.66][i % 6] }));

type R = { x: number; y: number; width: number; height: number };
/** Shortest distance between two rectangles' edges along the axis that separates them. */
const distance = (a: R, b: R) => Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));

const VIEWPORTS = [{ width: 1920, height: 1080 }, { width: 2560, height: 1080 }, { width: 1024, height: 768 }, { width: 1080, height: 1920 }];
const SHAPES = [{ name: "square", aspect: 1 }, { name: "wide", aspect: 3.2 }, { name: "tall", aspect: 0.45 }];
const GAP = 7;
const SIZE = 130;

describe.each(VIEWPORTS)("logo margin at $width×$height", (vp) => {
  describe.each(SHAPES)("$name logo", (shape) => {
    for (const margin of [0, 24, 120]) {
      it(`margin ${margin}: exact on every side, nothing closer, wall still filled`, () => {
        const frame = logoFrame(SIZE, shape.aspect);
        const layout = computeMosaic(photos(120), {
          ...vp, padding: 14, gap: GAP, logoSize: SIZE, logoWidth: frame.width, logoHeight: frame.height, logoMargin: margin,
          maxRows: Math.min(32, Math.max(8, Math.round(vp.height / 44))),
        });
        const logo = { x: layout.logo.x, y: layout.logo.y, width: frame.width, height: frame.height };
        const want = Math.max(margin, GAP);
        for (const r of layout.rects) expect(distance(r, logo)).toBeGreaterThanOrEqual(want - 0.5);

        const inColumn = (r: R) => r.x < logo.x + logo.width && r.x + r.width > logo.x;
        const inRow = (r: R) => r.y < logo.y + logo.height && r.y + r.height > logo.y;
        const near = (list: R[], d: (r: R) => number) => Math.min(...list.map(d));
        expect(near(layout.rects.filter((r) => inColumn(r) && r.y < logo.y), (r) => logo.y - (r.y + r.height))).toBeCloseTo(want, 0);
        expect(near(layout.rects.filter((r) => inColumn(r) && r.y > logo.y), (r) => r.y - (logo.y + logo.height))).toBeCloseTo(want, 0);
        expect(near(layout.rects.filter((r) => inRow(r) && r.x < logo.x), (r) => logo.x - (r.x + r.width))).toBeCloseTo(want, 0);
        expect(near(layout.rects.filter((r) => inRow(r) && r.x > logo.x), (r) => r.x - (logo.x + logo.width))).toBeCloseTo(want, 0);

        expect(layout.rects).toHaveLength(120);
        expect(layout.coverage).toBeGreaterThan(0.93);
        for (const [i, r] of layout.rects.entries()) {
          for (let j = i + 1; j < layout.rects.length; j++) expect(distance(r, layout.rects[j])).toBeGreaterThanOrEqual(GAP - 0.5);
        }
      });
    }

    it("sparse wall: photos stay at least the margin away", () => {
      const frame = logoFrame(SIZE, shape.aspect);
      const logo = { x: vp.width / 2 - frame.width / 2, y: vp.height / 2 - frame.height / 2, size: SIZE, ...frame };
      const out = computeNatural(photos(5), { ...vp, padding: 14, gap: GAP, logo, logoClearance: 80, minHeight: Math.min(vp.width, vp.height) * 0.15, maxHeight: Math.min(vp.width, vp.height) * 0.62 });
      expect(out).not.toBeNull();
      for (const r of out!.rects) expect(distance(r, logo)).toBeGreaterThanOrEqual(80 - 0.5);
    });

    it("featured photos stay off the logo frame", () => {
      if (vp.width < vp.height) return;
      const frame = logoFrame(SIZE, shape.aspect);
      const logo = { x: vp.width / 2 - frame.width / 2, y: vp.height / 2 - frame.height / 2, size: SIZE, ...frame };
      const out = computeFeatured([{ slot: 1, id: "a", aspect: 1.5 }, { slot: 2, id: "b", aspect: 0.75 }], vp, logo, { padding: 14, gap: GAP, clearance: 60 });
      for (const r of out) expect(distance(r, logo)).toBeGreaterThanOrEqual(60 - 0.5);
    });
  });

  it("a logo near an edge still never gets covered", () => {
    for (const pos of [0.1, 0.9]) {
      const layout = computeMosaic(photos(90), { ...vp, padding: 14, gap: GAP, logoSize: SIZE, logoX: pos, logoY: pos, logoMargin: 24, maxRows: 24 });
      const logo = { x: layout.logo.x, y: layout.logo.y, width: SIZE, height: SIZE };
      for (const r of layout.rects) expect(distance(r, logo)).toBeGreaterThanOrEqual(24 - 0.5);
    }
  });
});
