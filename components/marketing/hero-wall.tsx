"use client";

import { useEffect, useMemo, useState } from "react";
import { MosaicStage } from "@/components/wall/mosaic-stage";
import { DEMO_BRANDING, demoPhotos } from "@/lib/demo";

const START = 14;
const MAX = 26;

/**
 * The landing hero: the real wall engine receiving a photo every couple of seconds.
 * (Respects reduced motion: shows a finished wall and stays still.)
 */
export function HeroWall({ className }: { className?: string }) {
  const [count, setCount] = useState(START);
  const [cycle, setCycle] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setStill(m.matches);
    if (m.matches) setCount(22);
  }, []);

  useEffect(() => {
    if (still) return;
    const t = setTimeout(() => {
      if (count >= MAX) {
        setCycle((c) => c + 1);
        setCount(START);
      } else setCount((c) => c + 1);
    }, count >= MAX ? 5200 : 2300);
    return () => clearTimeout(t);
  }, [count, still]);

  const photos = useMemo(() => demoPhotos(count, cycle * 7), [count, cycle]);
  return (
    <div className={className}>
      <MosaicStage photos={photos} branding={DEMO_BRANDING} eventName="Keepsake" contained chrome={false} instant={cycle > 0 && count === START} />
    </div>
  );
}
