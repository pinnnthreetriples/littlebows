// How a loose gear runs about the reels: four gaits. A frame only moves numbers: nothing is made, and the walls always turn it back.
import { reelsLook } from "../../design/parts/reels";

const R = reelsLook.catch.run, W = reelsLook.stage.w;
const TURN = 2 * Math.PI;
/** hop: bounds off the console like a ball; roll: races along its row; wave: soars up and down; dart: sits still for a blink, then darts away */
export type Gait = "hop" | "roll" | "wave" | "dart";
export const GAITS: readonly Gait[] = ["hop", "roll", "wave", "dart"];
export interface Runner { gait: Gait; x: number; y: number; vx: number; vy: number; /** the row of a roll or a wave */ row: number; /** its own clock: a wave's phase, the time to the next dart */ beat: number; goX: number; goY: number }

export const runner = (): Runner => ({ gait: "hop", x: 0, y: 0, vx: 0, vy: 0, row: 0, beat: 0, goX: 0, goY: 0 });
const between = (a: number, b: number): number => a + (b - a) * Math.random();

/** Sets it off from outside the screen: `side` -1 left, 1 right; `y`: how high; `top` and `low`: the field. */
export function setOff(o: Runner, gait: Gait, side: number, y: number, top: number, low: number): void {
  const pace = between(1 - R.vary, 1 + R.vary);
  o.gait = gait;
  o.x = side < 0 ? -R.out : W + R.out;
  o.y = o.row = Math.max(top + R.wall, Math.min(low - R.wall, y));
  o.vy = 0;
  o.vx = -side * pace * (gait === "hop" ? R.hop.v : gait === "roll" ? R.roll.v : R.wave.v);
  o.beat = gait === "wave" ? Math.random() * TURN : 0;
  if (gait === "wave") o.row = Math.max(top + R.wall + R.wave.h, Math.min(low - R.wall - R.wave.h, o.y));
  if (gait === "hop") o.y = Math.max(o.y, low - R.wall - R.hop.high[1]);       // no higher than it can bounce
  if (gait === "dart") aim(o, W / 2 + side * R.dart.first, o.y);
}
function aim(o: Runner, x: number, y: number): void {
  o.goX = x;
  o.goY = y;
  o.beat = between(R.dart.every[0], R.dart.every[1]);
}

/** One frame. */
export function run(o: Runner, dt: number, top: number, low: number): void {
  const left = R.wall, right = W - R.wall, roof = top + R.wall, floor = low - R.wall;
  if (o.gait === "dart") {
    o.beat -= dt;
    if (o.beat <= 0) {
      // far enough to be seen going: over to the other half
      const half = o.x < W / 2 ? 1 : 0;
      aim(o, between(left + (half * (right - left)) / 2, left + ((half + 1) * (right - left)) / 2), between(Math.max(roof, o.y - R.dart.climb), Math.min(floor, o.y + R.dart.climb)));
    }
    const k = 1 - Math.exp(-R.dart.k * dt), x = o.x + (o.goX - o.x) * k;
    o.vx = dt > 0 ? (x - o.x) / dt : 0;
    o.x = x;
    o.y += (o.goY - o.y) * k;
    return;
  }
  o.x += o.vx * dt;
  if ((o.x < left && o.vx < 0) || (o.x > right && o.vx > 0)) {
    o.x = o.vx < 0 ? left : right;
    o.vx = -o.vx;
  }
  if (o.gait === "hop") {
    o.vy += R.hop.g * dt;
    o.y += o.vy * dt;
    if (o.y > floor) {
      o.y = floor;
      o.vy = -Math.sqrt(2 * R.hop.g * Math.min(floor - roof, between(R.hop.high[0], R.hop.high[1])));
    }
  } else if (o.gait === "roll") {
    o.beat += dt;
    o.y = o.row - R.roll.hop * Math.abs(Math.sin(o.beat * R.roll.w));
  } else {
    o.beat += dt * R.wave.w;
    const to = o.row + R.wave.h * Math.sin(o.beat);
    o.y += (to - o.y) * (1 - Math.exp(-R.wave.k * dt));
  }
}
