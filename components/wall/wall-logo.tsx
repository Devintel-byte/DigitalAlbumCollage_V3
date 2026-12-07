"use client";

/**
 * The centre logo. Its frame is computed by the stage from the logo's own shape, and the same
 * rectangle is what the layouts keep clear, so the two can never disagree. The image is shown
 * whole (object-fit: contain), never cropped.
 */
export function WallLogo({
  url,
  box,
  background,
  accent,
  initial,
}: {
  url: string | null;
  box: { x: number; y: number; size: number; width?: number; height?: number };
  background: string;
  accent: string;
  initial: string;
}) {
  const width = box.width ?? box.size;
  const height = box.height ?? box.size;
  const pad = box.size * 0.07;

  return (
    <div
      className="wall-logo-ring absolute grid place-items-center overflow-hidden"
      style={{
        left: box.x,
        top: box.y,
        width,
        height,
        borderRadius: Math.round(Math.min(width, height) * 0.2),
        background,
        border: `1.5px solid color-mix(in srgb, ${accent} 70%, transparent)`,
        zIndex: 30,
      }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", display: "block", padding: pad, boxSizing: "border-box" }} />
      ) : (
        <span className="font-bold" style={{ fontSize: box.size * 0.46, color: accent }}>{initial}</span>
      )}
    </div>
  );
}
