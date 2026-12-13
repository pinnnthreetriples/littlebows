// What every script needs to know about the device and the page, decided once.
import { dev } from "../net/mode.js";
export const gsap = window.gsap;
export const Q = new URLSearchParams(location.search);

/** The player asked the system for less motion. The one switch: nothing else in the project asks matchMedia. */
export const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
/** ?still=1 (only with ?demo, see net/mode.js) — a page opened to be photographed: every entrance jumps to its end. */
export const STILL = dev("still");
/** Ambient and decorative motion may run. */
export const LIVE = !REDUCED && !STILL;

const ratio = window.devicePixelRatio || 1;
/** Canvases redrawn every frame stop at 2x: a 3x phone would push 2.25 times the pixels for no visible gain. */
export const DPR = Math.min(ratio, 2);
/** Letters and anything drawn once stay sharp up to 3x. */
export const TDPR = Math.min(ratio, 3);

export const TAU = Math.PI * 2;
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const mod = (a, n) => ((a % n) + n) % n;
export const smooth = (a, b, v) => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
/** Overshoot-and-settle for canvas maths (0 → 1), `c` = how far it overshoots. */
export const outBack = (u, c = 1.9) => {
  u = clamp01(u);
  return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2);
};

/** An off-screen canvas of w×h stage pixels, already scaled for the screen. Returns [canvas, context].
 *  `soft`: a canvas drawn once and left in the DOM — a software canvas (the first getContext decides) is painted into its parent's
 *  layer like an image instead of getting a GPU layer. Never for canvases redrawn every frame or used as sources for them. */
export function canvas(w, h, dpr = DPR, soft = false) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const x = c.getContext("2d", soft ? { willReadFrequently: true } : undefined);
  x.scale(dpr, dpr);
  return [c, x];
}
