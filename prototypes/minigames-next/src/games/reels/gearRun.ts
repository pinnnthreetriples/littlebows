// How a loose gear flies: the emerald throws it to a place of its own, then it springs off the console again and again, each in its gait.
// Two of them push each other away before they meet. A frame only moves numbers: nothing is made, and the walls always turn it back.
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { clamp01 } from "../../fx/curves";

const R = gearsLook.run, W = reelsLook.stage.w;
/** lob: high and slow; toss: quicker; skip: low bounds across the field; float: hangs as if it weighed nothing */
export type Gait = "lob" | "toss" | "skip" | "float";
export const GAITS: readonly Gait[] = ["lob", "toss", "skip", "float"];
export interface Runner {
  gait: Gait; x: number; y: number; vx: number; vy: number;
  /** its own quickness; s since it was thrown; it has just sprung off the ground */
  pace: number; age: number; sprang: boolean;
}

export const runner = (): Runner => ({ gait: "lob", x: 0, y: 0, vx: 0, vy: 0, pace: 1, age: 0, sprang: false });
const between = (a: number, b: number): number => a + (b - a) * Math.random();
const within = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Throws it out of the console's middle: `side` -1 to 1, how far to that side it goes; `y`: how high it rises; `top` and `low`: the field. */
export function setOff(o: Runner, gait: Gait, side: number, y: number, top: number, low: number): void {
  const G = R[gait], ground = low - R.wall, up = within(y, Math.max(top + R.wall, ground - R.rise), ground - G.high[0]);
  o.gait = gait;
  o.pace = between(1 - R.vary, 1 + R.vary);
  o.age = 0;
  o.sprang = false;
  o.x = W / 2;
  o.y = ground;
  o.vy = -Math.sqrt(2 * G.g * (ground - up));
  o.vx = within((side * (W / 2 - R.wall) * G.g) / -o.vy, -R.most, R.most);
}

/** One frame. */
export function run(o: Runner, dt: number, top: number, low: number): void {
  const G = R[o.gait], left = R.wall, right = W - R.wall, roof = top + R.wall, ground = low - R.wall, cruise = (o.vx < 0 ? -1 : 1) * G.v * o.pace;
  o.age += dt;
  o.sprang = false;
  o.vy += G.g * dt;
  // the first throw keeps its own speed, then it comes to its gait's
  if (o.age > R.young) o.vx += (cruise - o.vx) * Math.min(1, R.settle * dt);
  o.vx = within(o.vx, -R.most, R.most);
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  if ((o.x < left && o.vx < 0) || (o.x > right && o.vx > 0)) o.vx = -o.vx * R.turnBack;
  o.x = within(o.x, left, right);
  if (o.y < roof) {
    o.y = roof;
    o.vy = Math.abs(o.vy) * R.roofK;
  }
  if (o.y < ground) return;
  o.y = ground;
  o.sprang = true;
  o.vy = -Math.sqrt(2 * G.g * Math.min(ground - roof, between(G.high[0], G.high[1])));
}

/** The loose ones keep out of each other's way: the nearer, the harder they push. `loose`: does it still fly. */
export function keepApart(all: readonly Runner[], loose: readonly boolean[], dt: number): void {
  for (let i = 0; i < all.length; i++) {
    if (!loose[i]) continue;
    for (let j = i + 1; j < all.length; j++) {
      if (!loose[j]) continue;
      const a = all[i], b = all[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d >= R.apart) continue;
      // they all come out of one place: a young one is let through
      const k = clamp01(Math.min(a.age, b.age) / R.young), nx = d > 1 ? dx / d : 1, ny = d > 1 ? dy / d : 0, push = R.push * k * (1 - d / R.apart) * dt;
      a.vx -= nx * push;
      b.vx += nx * push;
      a.vy -= ny * push * 0.5;
      b.vy += ny * push * 0.5;
      if (d >= R.core) continue;
      const off = ((R.core - d) / 2) * k * Math.min(1, R.coreK * dt);
      a.x -= nx * off;
      b.x += nx * off;
      a.y -= ny * off;
      b.y += ny * off;
    }
  }
}
