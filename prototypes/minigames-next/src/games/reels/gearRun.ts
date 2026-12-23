// How a loose gear flies: out of the dial's depth right at the player's face, back to its working size, then it glides nearer round a place of its own and at last
// goes past the glass and comes out of the depth again. The places are spread over the whole field, so they never lie in a heap. It only
// moves numbers: nothing is made in a frame.
import { gearsLook } from "../../design/parts/reelsGears";
import { bell, clamp01, inQuad, lerp, outBack, outCubic, outQuad } from "../../fx/curves";

const F = gearsLook.flight, S = F.spring, J = F.open;
/** rush: out of the depth; glide: the time to catch it; pass: past the glass; gap: behind the player; flee: all of them go past the glass; drop: it comes apart and falls */
export type Leg = "rush" | "glide" | "pass" | "gap" | "flee" | "drop";
export interface Runner {
  leg: Leg; /** s in this leg, how long it lasts */ t: number; s: number; lap: number;
  /** its place from the dial's middle; how it goes round it: where it is now, rad, which way, how far */
  hx: number; hy: number; a: number; dir: number; rx: number; ry: number;
  /** where it is, how big (1: its working size), how much of it is seen, how fast it goes */
  x: number; y: number; k: number; alpha: number; vx: number; vy: number;
  /** how near: 0 deep in the dial, 1 at its working place */
  near: number;
  /** a blow has thrown it aside: how far, how fast; how much quicker it turns */
  ox: number; oy: number; ovx: number; ovy: number; whirl: number;
  /** how far it has come apart, 0..1; a blow opens its joints a little: the blow, what it does */
  open: number; jolt: number; loose: number;
  /** its glide's own length; where it set off from when they fled */
  own: number; k0: number; r0: number; age: number;
}
export interface Oval { x: number; y: number; rx: number; ry: number }

export const runner = (): Runner => ({ leg: "gap", t: 0, s: 0, lap: 0, hx: 0, hy: 0, a: 0, dir: 1, rx: 0, ry: 0, x: 0, y: 0, k: 0, alpha: 0, vx: 0, vy: 0, near: 0, ox: 0, oy: 0, ovx: 0, ovy: 0, whirl: 0, open: 0, jolt: 0, loose: 0, own: 1, k0: 1, r0: 1, age: 0 });

/** How far from the dial's middle a field from `top` to `low` has room for them. */
export function oval(out: Oval, x: number, y: number, top: number, low: number): void {
  out.x = x;
  out.y = y;
  out.rx = F.rx;
  out.ry = Math.min(F.ry, (Math.min(y - top, low - y) - F.wall) / F.far);
}
function begin(o: Runner, leg: Leg, s: number): void {
  o.leg = leg;
  o.t = 0;
  o.s = s;
}
/** It sets off out of the depth for the first time: the `i`th, `turn`: how this game is dealt. */
export function setOff(o: Runner, i: number, turn: number, o2: Oval): void {
  // one after another they go to opposite sides
  const [x, y] = F.seats[i % F.seats.length], deal = Math.floor(turn), R = F.round;
  // the places are mirrored from game to game
  o.rx = Math.min(R.x, o2.rx * R.most);
  o.ry = Math.min(R.y, o2.ry * R.most);
  o.hx = (deal & 1 ? -x : x) * (o2.rx - o.rx);
  o.hy = (deal & 2 ? -y : y) * (o2.ry - o.ry);
  o.dir = i % 2 ? 1 : -1;
  o.a = turn + i * F.vary * Math.PI * 2;
  o.own = F.glideS[0] + (F.glideS[1] - F.glideS[0]) * ((i * F.vary) % 1);
  o.ox = o.oy = o.ovx = o.ovy = o.whirl = o.jolt = o.loose = o.age = o.lap = 0;
  o.open = F.open.first;
  o.near = o.alpha = 0;
  o.x = o2.x;
  o.y = o2.y;
  begin(o, "rush", F.faceS);
}
/** The time is over. `past`: they all fly past the player, else they come apart and fall; `wait` s before it does. */
export function leave(o: Runner, past: boolean, wait: number): void {
  o.k0 = o.k;
  o.r0 = o.near;
  begin(o, past ? "flee" : "drop", past ? F.fleeS : F.dropS);
  o.t = -F.hold - wait;
}
/** A blow at `x`, `y` throws it aside, the nearer the farther. */
export function shove(o: Runner, x: number, y: number, k: number): void {
  const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy) || 1, v = S.v * k * clamp01(1 - d / S.far);
  o.ovx += (dx / d) * v;
  o.ovy += (dy / d) * v;
  o.whirl = Math.max(o.whirl, S.whirl * k * clamp01(1 - d / S.far));
  jolt(o, k * clamp01(1 - d / S.far));
}
/** Its joints give a little and close again. */
export const jolt = (o: Runner, k: number): void => void (o.jolt = Math.max(o.jolt, clamp01(k)));
/** It can be caught: all the while it is seen, and a moment after it has gone past. */
export const within = (o: Runner): boolean => o.leg === "rush" || o.leg === "glide" || o.leg === "pass" || (o.leg === "gap" && o.t < F.graceS);
/** It has just snapped shut: it was open before this frame, `was`. */
export const shut = (o: Runner, was: number): boolean => o.leg === "rush" && was > J.spring && o.open <= J.spring;
/** It has gone for good: past the player, or down. */
export const away = (o: Runner): boolean => (o.leg === "flee" || o.leg === "drop") && o.t >= o.s;

function next(o: Runner): void {
  const more = o.t - o.s;
  if (o.leg === "rush") begin(o, "glide", o.own);
  else if (o.leg === "glide") begin(o, "pass", F.passS);
  else if (o.leg === "pass") begin(o, "gap", F.gapS);
  else {
    o.lap++;
    o.own = F.glideS[1];
    begin(o, "rush", F.rushS);
  }
  o.t = more;
}

/** One frame. */
export function run(o: Runner, dt: number, at: Oval): void {
  const x0 = o.x, y0 = o.y;
  o.age += dt;
  o.t += dt;
  while (o.t >= o.s && o.leg !== "flee" && o.leg !== "drop") next(o);
  const ends = o.leg === "flee" || o.leg === "drop";
  if (!ends || o.t >= 0) o.a += o.dir * F.round.rate * dt;
  o.loose += (o.jolt - o.loose) * Math.min(1, J.quick * dt);
  o.jolt *= Math.exp(-J.calm * dt);
  if (o.leg === "gap") {
    o.alpha = 0;
    return;
  }
  const u = clamp01(o.t / o.s);
  let swirl = 0, open = 0, fall = 0;
  o.alpha = 1;
  if (o.leg === "rush") {
    swirl = F.swirl * (1 - outCubic(u));
    o.near = lerp(0, F.near, outQuad(u));
    // its pieces come out of the depth, snap shut at the glass and spring once
    const from = o.lap ? J.againFrom : J.from, till = o.lap ? J.againTill : J.till;
    open = u < from ? lerp(o.lap ? J.again : J.first, J.held, u / from) : J.held * (1 - inQuad((u - from) / (till - from))) + J.spring * bell((u - till) / J.springW);
    // the first time it comes right up to the glass and springs back from it
    if (!o.lap) o.k = u < F.face.at ? lerp(F.deep, F.face.k, inQuad(u / F.face.at)) : lerp(F.face.k, F.from, outBack((u - F.face.at) / (1 - F.face.at), F.face.over));
    else o.k = lerp(F.deep, F.from, outCubic(u)) + F.leap * bell(u);
    o.k *= 1 + F.face.punch * bell((u - till) / J.springW);
    if (o.lap) o.alpha = clamp01((o.near - F.clear[0]) / (F.clear[1] - F.clear[0]));
  } else if (o.leg === "glide") {
    o.k = lerp(F.from, F.out, u);
    o.near = lerp(F.near, F.far, u);
  } else if (o.leg === "pass") {
    o.k = lerp(F.out, F.past, inQuad(u));
    o.near = lerp(F.far, F.wide, inQuad(u));
    open = J.pass * inQuad(u);
    o.alpha = clamp01((1 - u) / F.fade);
  } else if (o.leg === "flee") {
    o.k = lerp(o.k0, F.past, u);
    o.near = lerp(o.r0, F.fleeWide, outQuad(u));
    open = J.flee * outCubic(u / J.burst);
    o.alpha = o.t >= o.s ? 0 : clamp01((1 - u) / F.melt);
  } else {
    const s = Math.max(0, o.t);
    o.k = o.k0;
    o.near = o.r0 + F.dropWide * outQuad(u);
    open = J.drop * outCubic(u / J.burst);
    fall = s * (s * F.fall / 2 - F.hop);
    o.alpha = o.t >= o.s ? 0 : clamp01((1 - u) / F.melt);
  }
  o.open = clamp01(open + J.jolt * o.loose);
  // a spring draws it back after a blow
  o.ovx += (-S.k * o.ox - S.damp * o.ovx) * dt;
  o.ovy += (-S.k * o.oy - S.damp * o.ovy) * dt;
  o.ox += o.ovx * dt;
  o.oy += o.ovy * dt;
  o.whirl *= Math.exp(-S.calm * dt);
  const x = o.hx + Math.cos(o.a) * o.rx, y = o.hy + Math.sin(o.a) * o.ry, c = Math.cos(swirl) * o.near, s = Math.sin(swirl) * o.near, bob = F.bob * Math.min(1, o.near);
  o.x = at.x + x * c - y * s + o.ox + bob * Math.sin(o.age * F.bobHz);
  o.y = at.y + x * s + y * c + o.oy + fall + bob * Math.cos(o.age * F.bobHz * F.bobY);
  if (dt <= 0) return;
  o.vx = (o.x - x0) / dt;
  o.vy = (o.y - y0) / dt;
}
