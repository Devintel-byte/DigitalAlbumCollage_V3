import { describe, expect, it } from "vitest";
import { computeMosaic } from "./mosaic";
import type { LayoutOptions, LayoutPhoto } from "./types";

const options: LayoutOptions = {
  width: 1440,
  height: 900,
  padding: 18,
  gap: 7,
  logoSize: 96,
  logoClearance: 12,
  maxRows: 18,
};

const photos: LayoutPhoto[] = Array.from({ length: 48 }, (_, index) => ({
  id: `photo-${index}`,
  aspect: [0.72, 1, 1.5, 0.9, 1.9][index % 5],
}));

describe("computeMosaic", () => {
  it("is deterministic and keeps photo rectangles separate", () => {
    const first = computeMosaic(photos, options);
    const second = computeMosaic(photos, options);
    expect(first.rects).toEqual(second.rects);

    for (let i = 0; i < first.rects.length; i++) {
      for (let j = i + 1; j < first.rects.length; j++) {
        const a = first.rects[i];
        const b = first.rects[j];
        const overlaps = a.x < b.x + b.width && a.x + a.width > b.x
          && a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("reserves the centered logo zone from every photo", () => {
    const result = computeMosaic(photos, options);
    for (const rect of result.rects) {
      const intersectsLogo = rect.x < result.logo.x + result.logo.size
        && rect.x + rect.width > result.logo.x
        && rect.y < result.logo.y + result.logo.size
        && rect.y + rect.height > result.logo.y;
      expect(intersectsLogo).toBe(false);
    }
  });

  it("keeps the newest photos when the render cap is exceeded", () => {
    const result = computeMosaic(photos, { ...options, maxPhotos: 10 });
    expect(result.rects).toHaveLength(10);
    expect(result.overflow).toHaveLength(38);
    expect(result.rects[0].id).toBe("photo-38");
  });

  it("lays out a 150-photo burst within the render cap", () => {
    const batch = Array.from({ length: 150 }, (_, index) => ({
      id: `burst-${index}`,
      aspect: [0.7, 1, 1.4, 1.8][index % 4],
    }));
    const result = computeMosaic(batch, {
      ...options,
      width: 1920,
      height: 1080,
      maxPhotos: 200,
    });
    expect(result.rects).toHaveLength(150);
    expect(result.overflow).toHaveLength(0);
  });
});
