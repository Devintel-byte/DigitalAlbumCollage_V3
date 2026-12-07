"use client";

import { useState } from "react";

/**
 * The centre logo. The frame wraps the logo's own shape (a wide wordmark gets a wide frame, a tall
 * crest a tall one) with the longer side equal to the reserved logo size, so it can never touch a
 * photo. The image is shown whole (object-fit: contain), never cropped.
 */
export function WallLogo({
  url,
  box,
  background,
  accent,
  initial,
}: {
  url: string | null;
  /** the square the layout reserves for the logo */
  box: { x: number; y: number; size: number };
  background: string;
  accent: string;
  initial: string;
}) {
  const [aspect, setAspect] = useState<number | null>(null);

  const pad = box.size * 0.07;
  const a = aspect ?? 1;
  const width = url ? (a >= 1 ? box.size : (box.size - 2 * pad) * a + 2 * pad) : box.size;
  const height = url ? (a >= 1 ? (box.size - 2 * pad) / a + 2 * pad : box.size) : box.size;
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  const radius = Math.round(Math.min(width, height) * 0.2);

  return (
    <div
      className="wall-logo-ring absolute grid place-items-center overflow-hidden"
      style={{
        left: cx - width / 2,
        top: cy - height / 2,
        width,
        height,
        borderRadius: radius,
        background,
        border: `1.5px solid color-mix(in srgb, ${accent} 70%, transparent)`,
        zIndex: 30,
        // Hidden until the logo's shape is known, so the frame never flashes square first.
        opacity: url && aspect === null ? 0 : 1,
        transition: "opacity 300ms ease-out, width 400ms, height 400ms",
      }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          draggable={false}
          ref={(img) => {
            if (img?.complete && img.naturalWidth > 0 && aspect === null) setAspect(img.naturalWidth / img.naturalHeight);
          }}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            setAspect(w > 0 && h > 0 ? w / h : 1); // SVGs without intrinsic size read as square
          }}
          onError={() => setAspect(1)}
          style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", display: "block", padding: pad, boxSizing: "border-box" }}
        />
      ) : (
        <span className="font-bold" style={{ fontSize: box.size * 0.46, color: accent }}>{initial}</span>
      )}
    </div>
  );
}
