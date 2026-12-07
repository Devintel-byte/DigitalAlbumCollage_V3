import type { AnimationStyle } from "@/lib/database/types";

export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

interface Spec {
  scale0: number;
  blur0: number;
  rise: number;
  opacityMs: number;
  transformMs: number;
  filterMs: number;
  overshoot?: number;
  stagger: number;
}

const SPECS: Record<AnimationStyle, Spec> = {
  smooth: { scale0: 0.84, blur0: 12, rise: 0, opacityMs: 450, transformMs: 700, filterMs: 450, stagger: 520 },
  pop: { scale0: 0.6, blur0: 6, rise: 0, opacityMs: 300, transformMs: 650, filterMs: 350, overshoot: 1.05, stagger: 420 },
  cinematic: { scale0: 0.92, blur0: 26, rise: 30, opacityMs: 1000, transformMs: 1500, filterMs: 1000, stagger: 900 },
  minimal: { scale0: 1, blur0: 0, rise: 0, opacityMs: 500, transformMs: 0, filterMs: 0, stagger: 380 },
};

/** WAAPI ignores the CSS reduced-motion rule, so honour the preference here. */
const still = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const staggerMs = (style: AnimationStyle, speed: number) => SPECS[style].stagger / speed;

/** Entrance for a newly approved photo. Only transform, opacity and filter are animated. */
export function animateEntrance(el: HTMLElement, rect: { x: number; y: number; width: number; height: number }, style: AnimationStyle, speed: number) {
  if (still()) return;
  const s = SPECS[style];
  const d = (ms: number) => Math.max(1, ms / speed);
  const { x, y, width: w, height: h } = rect;
  const at = (scale: number, rise: number) =>
    `translate3d(${x + (w * (1 - scale)) / 2}px, ${y + (h * (1 - scale)) / 2 + rise}px, 0) scale(${scale})`;
  const final = `translate3d(${x}px, ${y}px, 0) scale(1)`;

  if (s.transformMs > 0) {
    const frames: Keyframe[] = [{ transform: at(s.scale0, s.rise), offset: 0 }];
    if (s.overshoot) frames.push({ transform: at(s.overshoot, 0), offset: 0.62 });
    frames.push({ transform: final, offset: 1 });
    el.animate(frames, { duration: d(s.transformMs), easing: EASE, fill: "backwards" });
  }
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: d(s.opacityMs), easing: "ease-out", fill: "backwards" });
  if (s.filterMs > 0) {
    el.animate([{ filter: `blur(${s.blur0}px)` }, { filter: "blur(0px)" }], { duration: d(s.filterMs), easing: EASE, fill: "backwards" });
  }
  const glow = el.querySelector<HTMLElement>("[data-glow]");
  glow?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: d(1500), easing: "ease-out", fill: "backwards" });
}

/** FLIP: the tile is already at its new geometry; animate from where it was. */
export function animateMove(
  el: HTMLElement,
  from: { x: number; y: number; width: number; height: number },
  to: { x: number; y: number; width: number; height: number },
  speed: number,
) {
  if (still()) return;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  el.animate(
    [
      { transform: `translate3d(${from.x}px, ${from.y}px, 0) scale(${sx}, ${sy})` },
      { transform: `translate3d(${to.x}px, ${to.y}px, 0) scale(1, 1)` },
    ],
    { duration: Math.max(1, 750 / speed), easing: EASE },
  );
}

export function animateFeaturedIn(el: HTMLElement, speed: number) {
  if (still()) return;
  el.animate(
    [
      { opacity: 0, transform: "scale(0.9)", filter: "blur(10px)" },
      { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
    ],
    { duration: 800 / speed, easing: EASE, fill: "backwards" },
  );
}

export function animateFeaturedOut(el: HTMLElement, speed: number) {
  if (still()) { el.style.opacity = "0"; return Promise.resolve(); }
  const a = el.animate(
    [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(0.94)" },
    ],
    { duration: 450 / speed, easing: "ease-in", fill: "forwards" },
  );
  return a.finished.catch(() => undefined);
}
