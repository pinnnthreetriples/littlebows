// How a loose gear flies: thrown out of the dial it runs over the stage in a straight line and bounces off its four edges: the two sides of the
// screen, the arch above, the console's hill below. All of them lie in one plane, none comes nearer to the player. An edge turns it, gives it a speed
// and a slant of its own and sets its spin the way it rubbed; two that meet push each other away. The way is exact however long a frame is: the frame of
// a bounce ends at the edge, what is left of its time goes into the next one. It only moves numbers: nothing is made in a frame.
import { gearsLook } from "../../design/parts/reelsGears";
import { clamp01, lerp, outBack, outCubic, outQuad, ring, smooth, TAU } from "../../fx/curves";

const F = gearsLook.flight, E = F.edge, J = F.open, S = F.shove, D = F.floor, M = F.meet, FEW = 1e-3;
/** fly: over the stage, to be caught; flee: off the screen; drop: it comes apart and falls */
export type Leg = "fly" | "flee" | "drop";
/** where they fly: its four edges, units; the dial's middle; the floor is a hill whose top is `y1` */
export interface Field { x0: number; y0: number; x1: number; y1: number; x: number; y: number }
export interface Runner {
  leg: Leg; /** which of them; s in this leg (under 0: it waits), how long the leg lasts; s since it was thrown */ i: number; t: number; s: number; age: number;
  /** its radius, units; its weight; its own speed, the speed it goes back to after a blow */
  r: number; w: number; own: number; pace: number;
  /** where it is, how fast it goes, how it turns, rad a s */
  x: number; y: number; vx: number; vy: number; spin: number;
  /** how big (1: its own size), how much of it is seen; 0 deep in the dial, 1 out of it */
  k: number; alpha: number; near: number;
  /** how far it has come apart, 0..1; a blow opens its joints a little: the blow, what it does */
  open: number; jolt: number; loose: number;
  /** the last edge it met: how many so far, which way it pushes, where it was touched, how hard, s since; what was left of that frame */
  hits: number; nx: number; ny: number; px: number; py: number; power: number; since: number; late: number;
  /** where it set off from when they fled, which way */
  x1: number; y1: number; dx: number; dy: number;
}

export const runner = (): Runner => ({ leg: "fly", i: 0, t: 0, s: 0, age: 0, r: 1, w: 1, own: 0, pace: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, k: 0, alpha: 0, near: 0, open: 0, jolt: 0, loose: 0, hits: 0, nx: 0, ny: 0, px: 0, py: 0, power: 0, since: 1, late: 0, x1: 0, y1: 0, dx: 0, dy: 0 }); // not-look: nothing yet, `setOff` fills it in
export const stage = (): Field => ({ x0: 0, y0: 0, x1: 0, y1: 0, x: 0, y: 0 });

/** the console's hill: how low the floor is there */
export const floorAt = (at: Field, x: number): number => at.y1 + D.sag * smooth(D.from, D.to, Math.abs(x - at.x));

/** It is thrown out of the dial: the `i`th, `r` its radius, `turn`: how this game is dealt. One after another they go to opposite sides. */
export function setOff(o: Runner, i: number, r: number, turn: number, at: Field): void {
  const a = turn + F.ways[i % F.ways.length] * TAU, c = slant(Math.cos(a)), s = slant(Math.sin(a)), n = Math.hypot(c, s);
  o.leg = "fly";
  o.i = i;
  o.r = r;
  o.w = r * r;
  // the small ones are quick, the great ones are heavy
  o.own = o.pace = lerp(F.v[1], F.v[0], clamp01((r - F.weigh[0]) / (F.weigh[1] - F.weigh[0])));
  o.x = at.x;
  o.y = at.y;
  o.vx = (c / n) * F.out.v;
  o.vy = (s / n) * F.out.v;
  o.spin = (i % 2 ? 1 : -1) * F.spin.out;
  o.t = o.age = o.hits = o.jolt = o.loose = o.late = o.power = o.nx = o.ny = o.near = 0;
  o.k = F.out.k;
  o.alpha = o.since = 1;
  o.open = J.first;
}
/** no way runs along an edge */
const slant = (v: number): number => (v < 0 ? -1 : 1) * Math.max(Math.abs(v), F.slant);

/** The time is over. `past`: they run off the screen, else they come apart and fall; `wait` s before it does. */
export function leave(o: Runner, past: boolean, wait: number, at: Field): void {
  const dx = o.x - at.x, dy = o.y - at.y, d = Math.hypot(dx, dy);
  o.leg = past ? "flee" : "drop";
  o.s = past ? F.fleeS : F.dropS;
  o.t = -F.hold - wait;
  o.x1 = o.x;
  o.y1 = o.y;
  o.dx = d > 1 ? dx / d : 1;
  o.dy = d > 1 ? dy / d : 0;
}
/** A blow at `x`, `y` throws it away from there, the nearer the harder. */
export function shove(o: Runner, x: number, y: number, k: number): void {
  const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy) || 1, u = k * clamp01(1 - d / S.far);
  o.vx += (dx / d) * S.v * u;
  o.vy += (dy / d) * S.v * u;
  o.spin += Math.sign(o.spin) * S.spin * u;
  jolt(o, u);
}
/** Its joints give a little and close again. */
export const jolt = (o: Runner, k: number): void => void (o.jolt = Math.max(o.jolt, clamp01(k)));
/** It can be caught: all the while it flies. */
export const within = (o: Runner): boolean => o.leg === "fly";
/** It has just snapped shut: it was open before this frame, `was`. */
export const shut = (o: Runner, was: number): boolean => o.leg === "fly" && o.age <= F.out.s + J.springS && was > J.shut && o.open <= J.shut;
/** It has gone for good: off the screen, or down. */
export const away = (o: Runner): boolean => o.leg !== "fly" && o.t >= o.s;
/** How it is pressed against the edge it has met: a share of its size, rings out in a few frames. */
export const press = (o: Runner): number => E.press * o.power * ring(o.since, E.hz, E.damp);

/** Two of them that touch push each other away and turn against each other, like wheels that mesh. True: it was a click. */
export function meet(a: Runner, b: Runner): boolean {
  if (a.leg !== "fly" || b.leg !== "fly" || a.age < M.after || b.age < M.after) return false;
  const dx = b.x - a.x, dy = b.y - a.y, room = (a.r + b.r) * M.near, d = Math.hypot(dx, dy);
  if (d >= room || d < FEW) return false;
  const nx = dx / d, ny = dy / d, all = a.w + b.w, over = room - d, v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  a.x -= (nx * over * b.w) / all;
  a.y -= (ny * over * b.w) / all;
  b.x += (nx * over * a.w) / all;
  b.y += (ny * over * a.w) / all;
  if (v <= 0) return false;
  const p = ((1 + M.give) * v) / all;
  a.vx -= p * b.w * nx;
  a.vy -= p * b.w * ny;
  b.vx += p * a.w * nx;
  b.vy += p * a.w * ny;
  b.spin = -Math.sign(a.spin) * Math.abs(b.spin);
  if (v < M.least) return false;
  jolt(a, M.jolt);
  jolt(b, M.jolt);
  return true;
}

/** The edge that pushes along `nx`, `ny` throws it back: it goes on with its next speed, a little turned, never along an edge; its spin is what the edge has rubbed into it. */
function bounce(o: Runner, nx: number, ny: number): void {
  const law = F.laws[(o.i + ++o.hits) % F.laws.length], v = Math.hypot(o.vx, o.vy);
  // never weaker than it goes by itself: every blow is seen
  o.power = clamp01(Math.max(E.least, v / E.full));
  const a = Math.atan2(o.vy, o.vx) + law.turn;
  let c = slant(Math.cos(a)), s = slant(Math.sin(a));
  if (nx) c = nx * Math.abs(c);
  if (ny) s = ny * Math.abs(s);
  const n = Math.hypot(c, s);
  o.pace = o.own * law.k;
  o.vx = (c / n) * Math.max(v * E.keep, o.pace * E.kick);
  o.vy = (s / n) * Math.max(v * E.keep, o.pace * E.kick);
  const rub = (o.vy * nx - o.vx * ny) / o.r;
  o.spin = Math.sign(rub || 1) * Math.max(F.spin.least, Math.abs(rub) * F.spin.rub);
  o.nx = nx;
  o.ny = ny;
  o.px = o.x - nx * o.r;
  o.py = o.y - ny * o.r;
  o.since = 0;
  jolt(o, E.jolt * o.power);
}
/** Straight on for `dt`, up to the first edge. True: it has met one. */
function go(o: Runner, dt: number, at: Field): boolean {
  const t = dt + o.late, r = o.r, left = at.x0 + r, right = at.x1 - r, top = at.y0 + r;
  o.late = 0;
  let x = o.x + o.vx * t, y = o.y + o.vy * t, first = 1, nx = 0, ny = 0;
  if (x < left && o.vx < 0) nx = 1;
  else if (x > right && o.vx > 0) nx = -1;
  if (nx) first = ((nx > 0 ? left : right) - o.x) / (o.vx * t);
  const low = floorAt(at, x) - r, over = y < top && o.vy < 0, under = y > low && o.vy > 0, u = over ? (top - o.y) / (o.vy * t) : under ? (low - o.y) / (o.vy * t) : 1;
  if ((over || under) && u <= first) {
    first = u;
    nx = 0;
    ny = over ? 1 : -1;
  }
  const hit = nx !== 0 || ny !== 0;
  if (hit) {
    first = clamp01(first);
    x = o.x + o.vx * t * first;
    y = o.y + o.vy * t * first;
    o.late = Math.min(t * (1 - first), E.late);
  }
  // a blow of another gear, a field that has grown smaller: it is never left outside
  o.x = Math.min(right, Math.max(left, x));
  o.y = Math.min(floorAt(at, o.x) - r, Math.max(top, y));
  if (hit) bounce(o, nx, ny);
  return hit;
}

/** One frame; `rush`: how much quicker all of them go. True: it has met an edge. */
export function run(o: Runner, dt: number, at: Field, rush = 1): boolean {
  o.age += dt;
  o.t += dt;
  o.since += dt;
  o.loose += (o.jolt - o.loose) * Math.min(1, J.quick * dt);
  o.jolt *= Math.exp(-J.calm * dt);
  if (o.leg !== "fly") {
    gone(o, dt);
    return false;
  }
  // what a blow has given it is soon over; so is what a blow has taken
  const v = Math.hypot(o.vx, o.vy), to = o.pace * rush, k = v > FEW ? (to + (v - to) * Math.exp(-(v > to ? F.calm : F.wake) * dt)) / v : 0;
  if (k > 0) {
    o.vx *= k;
    o.vy *= k;
  } else o.vx = to;
  o.spin += (Math.sign(o.spin) * F.spin.rest - o.spin) * Math.min(1, F.spin.calm * dt);
  const u = clamp01(o.age / F.out.s);
  o.near = lerp(F.out.near, 1, outQuad(u));
  o.k = lerp(F.out.k, 1, outBack(u, F.out.over));
  o.open = clamp01(J.first * (1 - outCubic(u)) + J.spring * ring(o.age - F.out.s, J.springHz, J.springDamp) + J.jolt * o.loose);
  return go(o, dt, at);
}
/** the time is over: off the screen, a step back first; or apart and down, a hop first */
function gone(o: Runner, dt: number): void {
  const x = o.x, y = o.y, s = Math.max(0, o.t), u = clamp01(o.t / o.s), flee = o.leg === "flee", far = flee ? F.flee * u * u * u - F.back * Math.sin(Math.PI * Math.min(1, u * 2)) : F.dropWide * outQuad(u);
  o.x = o.x1 + o.dx * far;
  o.y = o.y1 + o.dy * far + (flee ? 0 : s * ((s * F.fall) / 2 - F.hop));
  o.alpha = o.t >= o.s ? 0 : flee ? 1 : clamp01((1 - u) / F.melt);
  o.open = clamp01((flee ? 0 : outCubic(u / J.burst)) + J.jolt * o.loose);
  if (dt <= 0) return;
  o.vx = (o.x - x) / dt;
  o.vy = (o.y - y) / dt;
}
