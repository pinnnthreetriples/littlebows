// Motion curves shared by every rig, loop and effect. Pure functions of time: a slow frame moves further, never slower.
import { wheelLook } from "../design/parts/wheel";
const LK = wheelLook.curves;
export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mod = (a: number, n: number): number => ((a % n) + n) % n;
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
export const smooth = (a: number, b: number, v: number): number => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const outCubic = (u: number): number => 1 - Math.pow(1 - clamp01(u), 3);
export const inCubic = (u: number): number => Math.pow(clamp01(u), 3);
export const inQuad = (u: number): number => clamp01(u) ** 2;
export const outQuad = (u: number): number => 1 - (1 - clamp01(u)) ** 2;
export const outBack = (u: number, c: number = LK.outBack.k1): number => {
  const x = clamp01(u) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
};
/** A spring that starts at 1 and rings down to 0. */
export const ring = (x: number, freq: number, damp: number): number => (x < 0 ? 0 : Math.exp(-x * damp) * Math.cos(x * freq));
/** 0 → 1 → 0 over u in 0..1. */
export const bell = (u: number): number => Math.sin(Math.PI * clamp01(u));
/** 0 → 1 → 0 over u in 0..1, still at both ends: the speed does not jump where it begins and where it is over. */
export const hump = (u: number): number => bell(u) ** 2;
/** A sharp periodic flash: max(0, sin)^power. */
export const flash = (phase: number, power: number): number => Math.pow(Math.max(0, Math.sin(phase)), power);
/** Ease toward a target at a rate per second, frame-rate independent. */
export const approach = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * Math.min(1, rate * dt);

/** The longest step a spring takes, s: it moves by one step a frame, and a frame of 50 ms and more would throw it farther with each one. */
const SPRING_STEP = 1 / 40; // not-look: how it is counted
export const springStep = (dt: number): number => Math.min(dt, SPRING_STEP);

/** A value at `t` through `keys` ([time, value], times rising): eased in and out between two keys, so it stands still at
 *  each key (no jump of the speed anywhere); before the first key the first value, after the last the last. */
export function keyed(keys: readonly (readonly [number, number])[], t: number): number {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, v0] = keys[i], [t1, v1] = keys[i + 1], u = clamp01((t - t0) / (t1 - t0));
  return v0 + (v1 - v0) * u * u * (3 - 2 * u);
}

/** A spring's move: a short draw back first, then 0 → 1 on a damped spring that overshoots and rings to rest. `back` is how
 *  far it draws back (a share of the whole way) over `backT` s; `freq` (rad/s) is the spring's own speed, `damp` (0..1) how
 *  fast it rings out (lower = more bounces). A pure function of time: it stands still at 0 and at the bottom of the draw
 *  back, so the speed never jumps, and a slow frame only lands further along the same curve. */
export interface Spring { back: number; backT: number; freq: number; damp: number }
export function sprung(m: Spring, t: number): number {
  if (t <= 0) return 0;
  if (t < m.backT) {
    const u = t / m.backT;
    return -m.back * u * u * (3 - 2 * u);
  }
  const u = t - m.backT, wd = m.freq * Math.sqrt(1 - m.damp * m.damp), k = m.damp * m.freq;
  return 1 - (1 + m.back) * Math.exp(-k * u) * (Math.cos(wd * u) + (k / wd) * Math.sin(wd * u));
}
/** When the spring's first overshoot peaks (s from its start). */
export const sprungPeak = (m: Spring): number => m.backT + Math.PI / (m.freq * Math.sqrt(1 - m.damp * m.damp));
/** When the spring is as good as still: what is left of its swing is under `eps` of the way (s from its start). */
export const sprungRest = (m: Spring, eps = LK.springEps): number => m.backT + Math.log((1 + m.back) / eps) / (m.damp * m.freq);

/** How many times finer a picture's part can really be baked: `k` asked, but the art has `artPx` pixels for the
 *  `bakedPx` the part takes at its own size, and past that a bigger piece only costs memory. Never under 1. */
export const fineCap = (k: number, artPx: number, bakedPx: number): number => Math.max(1, Math.min(k, artPx / bakedPx));

// colours as 0xRRGGBB numbers, mixed by channel in plain arithmetic: these run every frame of the home's slide (a Color object
// per call made garbage the collector then stopped the frames for)
const BYTE = 255;
const chan = (k: number): number => Math.round(Math.min(1, Math.max(0, k)) * BYTE);
/** a brightness 0..1 as a tint */
export const grey = (k: number): number => {
  const v = chan(k);
  return (v << 16) | (v << 8) | v; // not-look: channel shifts
};
/** two colours mixed, `u` of the second */
export const mixTint = (a: number, b: number, u: number): number => {
  const ch = (sh: number): number => Math.round(lerp((a >> sh) & BYTE, (b >> sh) & BYTE, u));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0); // not-look: channel shifts
};

/** Linear keyframes: frames are [at, ...values] sorted by `at`; the values at `u` (0..1) go into `out` (kept by the caller), nothing is made. */
export function keyframesInto(out: number[], u: number, frames: readonly (readonly number[])[]): void {
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (u <= b[0]) {
      const k = b[0] === a[0] ? 1 : (u - a[0]) / (b[0] - a[0]);
      for (let j = 1; j < b.length; j++) out[j - 1] = a[j] + (b[j] - a[j]) * k;
      return;
    }
  }
  const last = frames[frames.length - 1];
  for (let j = 1; j < last.length; j++) out[j - 1] = last[j];
}
