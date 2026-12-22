// The star prizes of 100 and more: one rig for each amount step, each from its own pictures in layers (the sheet
// "stars8" of the "night" bundle). Which layer a rig draws, where and how it moves: design/parts/starRigs.ts.
// Their parts are baked one by one, only when their rig is first drawn: the pictures come with the secret room's
// bundle, so a wheel drawn before it has arrived takes the plain heap instead (rigs.ts). This file comes with the
// room's script: only the room, the lab and the fx page import it and hand `starRigs` to rigs.ts `plugStars`.
import { starRigsLook as LK, type StarKey, type StarLayer, type StarRig } from "../../design/parts/starRigs";
import { has } from "../../core/assets";
import { bakeParts, type Painter, type Part } from "../../ui/pixi/painter";
import { bell, clamp01, inCubic, outCubic, ring, TAU } from "../../fx/curves";
import type { ArtName } from "../../design/art";
import { wheelLook } from "../../design/parts/wheel";
import type { Geo } from "./geometry";
import type { PrizeFit } from "./view";

/** parts by the size they were baked at (1: the wheel's own) */
const sets = new Map<number, Map<StarKey, Part>>();

const starReady = (rig: StarRig): boolean => has(LK.parts[LK.rigs[rig].layers[0].part][0]);

function setOf(k: number): Map<StarKey, Part> {
  let set = sets.get(k);
  if (!set) sets.set(k, (set = new Map()));
  return set;
}
function bake(key: StarKey, k: number): Part {
  const set = setOf(k);
  let p = set.get(key);
  if (!p) set.set(key, (p = bakeParts({ one: LK.parts[key] as unknown as [ArtName, number] }, k).one));
  return p;
}
/** the part at size `k` if it was baked ahead (never baked in the middle of a show), else the wheel's own */
const part = (key: StarKey, k: number): Part => (k > 1 ? setOf(k).get(key) : undefined) ?? bake(key, 1);

/** What is left to bake of a rig's parts at size `k`, one part a step. */
function starSteps(rig: StarRig, k: number): (() => void)[] {
  const def = LK.rigs[rig], keys = new Set<StarKey>(def.layers.map((l) => l.part));
  if (def.burst) keys.add(def.burst.part);
  return [...keys].filter((key) => !setOf(k).has(key)).map((key) => () => void bake(key, k));
}

function layer(c: Painter, l: StarLayer, p: Part, tau: number, a: number, t: number): void {
  const M = LK.motion, since = tau - l.delay, live = a && since >= 0 && since < M.show;
  if (l.move === "star") {
    const S = M.star;
    const j = live ? bell(since / S.jumpTime) : 0;
    const pop = live ? ring(since - S.jumpTime, S.popF, S.popD) * clamp01((since - S.jumpTime) * S.popIn) : 0;
    const rot = l.turn + (a ? S.wobble * Math.sin(t * S.wobbleF + l.phase) : 0) + (live ? TAU * outCubic(since / S.spinTime) * l.spin * a : 0);
    const s = l.size * (1 + (a ? S.pulse * Math.sin(t * S.pulseF + l.phase) : 0) + S.jumpS * j * a + S.popS * pop * a);
    const y = l.y - l.lift * j * a + (a ? S.float * Math.sin(t * S.floatF + l.phase) : 0);
    c.put(p, l.x, y, rot, s);
    if (a) {
      c.glowOn(Math.max(0, S.glow + S.glowWave * Math.sin(t * S.pulseF + l.phase) + S.glowJump * j));
      c.put(p, l.x, y, rot, s);
      c.glowOff();
    }
  } else if (l.move === "fly") {
    // a satellite: floats at rest, on the call shoots out from the rig's middle and settles back
    const F = M.fly;
    const out = live ? bell(since / F.time) * a : 0;
    const x = l.x * (1 + F.out * out), y = l.y - l.lift * out + (a ? F.float * Math.sin(t * F.floatF + l.phase) : 0);
    const rot = l.turn + (a ? F.wobble * Math.sin(t * F.wobbleF + l.phase) : 0) + (live ? TAU * outCubic(since / F.time) * l.spin * a : 0);
    c.put(p, x, y, rot, l.size * (1 + F.grow * out + (a ? F.pulse * Math.sin(t * F.pulseF + l.phase) : 0)));
  } else if (l.move === "lid") {
    // rattles now and then; on the call flies open and settles back
    const D = M.lid;
    const k = a ? ((t + l.phase) % D.every) / D.rattle : 1;
    const kn = a && k < 1 ? Math.sin(k * Math.PI * D.shakes) * (1 - k) : 0;
    const open = live ? Math.sin(clamp01(since / D.openTime) * Math.PI) ** D.hang * a : 0;
    // `turn` is how the open lid stands at rest, `lift` how far it flies up
    c.put(p, l.x, l.y + p.h * l.size / 2 - l.lift * open - D.gap * Math.max(0, kn), l.turn * (1 + open) + D.tilt * kn, l.size, l.size, 0.5, 1);
  } else {
    // "base", "rise" and "hop": stands on its bottom edge, breathes, squashes on the call; a "hop" one jumps first, a
    // "rise" one heaves up
    const B = M.base;
    const land = live ? ring(since, B.landF, B.landD) * clamp01(since * B.landIn) : 0;
    const jump = l.move === "hop" && live ? Math.abs(Math.sin(since * B.hopF)) * Math.exp(-since * B.hopD) * a : 0;
    const up = l.move === "rise" && live ? B.rise * bell(since / B.riseTime) * a : 0;
    const sq = B.land * land * a + (a ? B.breath * Math.sin(t * B.breathF + l.phase) : 0);
    c.put(p, l.x, l.y + p.h * l.size / 2 - l.lift * jump, l.turn, l.size * (1 + sq), l.size * (1 - sq + up), 0.5, 1);
  }
}

/** Draws a star prize at the painter's origin. `spark`: the core glint every rig twinkles with. */
function drawStar(c: Painter, rig: StarRig, spark: Part, tau: number, a: number, t: number, k: number): void {
  const def = LK.rigs[rig], M = LK.motion;
  const live = a && tau < M.show;
  const flare = live ? bell(tau / M.rays.time) * a : 0;
  if (a) {
    c.glowOn(Math.max(0, def.rays.alpha + M.rays.wave * Math.sin(t * M.rays.waveF) + M.rays.flare * flare));
    c.put(spark, 0, def.rays.y, t * M.rays.turn, def.rays.size + M.rays.grow * flare);
    c.glowOff();
  }
  for (let i = 0; i < def.layers.length; i++) {
    const l = def.layers[i];
    layer(c, l, part(l.part, k), tau, a, t);
  }
  // the burst's piece is taken with the rest at the very first draw (the room measures its prizes while it is built): made at the
  // first burst, it went to the graphics card while a window was opening
  const b = def.burst, p = b && part(b.part, k);
  if (b && p && live && tau < M.burst.time) {
    const U = M.burst;
    for (let n = 0; n < b.count; n++) {
      const u = clamp01((tau - n * U.stagger) / U.fly), dir = (n - (b.count - 1) / 2) / b.count * 2;
      if (u <= 0 || u >= 1) continue;
      const flip = U.flipMin + U.flipMax * Math.abs(Math.cos(u * U.flip + n));
      c.put(p, dir * U.spread * u, b.y - U.up * u + U.fall * u * u, u * U.turn + n, b.size, b.size * flip, 0.5, 0.5, 1 - inCubic(u));
    }
  }
  if (a)
    for (let i = 0; i < def.twinkles.length; i++) {
      const s = def.twinkles[i];
      const tw = Math.pow(Math.max(0, Math.sin(t * M.twinkle.f + s.phase)), M.twinkle.sharp);
      if (tw > M.twinkle.min) {
        c.glowOn(tw);
        c.put(spark, s.x, s.y, t, M.twinkle.size * tw);
        c.glowOff();
      }
    }
}

/** A star prize's size: the same area for each, whatever its shape, never over its number, under the rim or past the
 *  sector's sides (design/parts/starRigs.ts `sector`). */
function fitStar(b: { x: number; y: number; w: number; h: number }, numH: number, g: Geo, edge: number): PrizeFit {
  const F = wheelLook.geometry.prize, S = LK.sector;
  const inner = g.numR + numH / 2 + F.gap + S.clear, outer = edge - S.rim, half = Math.tan(g.step / 2) * S.wide;
  let s = Math.min((S.size * g.iconK) / Math.sqrt(b.w * b.h), (outer - inner) / b.h);
  for (let i = 0; i < F.passes && b.w * s > 2 * ((inner + outer - b.h * s) / 2) * half; i++) s = (2 * ((inner + outer - b.h * s) / 2) * half) / b.w;
  return { c: (inner + outer) / 2, s, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
}

export const starRigs = { ready: starReady, steps: starSteps, draw: drawStar, fit: fitStar };
export type StarRigs = typeof starRigs;
