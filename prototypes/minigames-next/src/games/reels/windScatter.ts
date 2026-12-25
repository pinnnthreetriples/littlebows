// How what flies out of the watch moves (windFinale.ts): it scatters over the reels, held back by the air, and the four edges of the field give it back. Only numbers: nothing is made in a frame.
import { reelsLook } from "../../design/parts/reels";
import { finaleLook as L } from "../../design/parts/reelsFinale";

const F = L.fly, WIDE = reelsLook.stage.w;
/** half of how wide it is; where it is, how fast it goes, how it turns; the edge it has just met: which way that pushes, how hard it was struck, units a s (0: none) */
export interface Body { r: number; x: number; y: number; vx: number; vy: number; rot: number; spin: number; nx: number; ny: number; blow: number }

/** On for `d` s between `top` and `foot`. True: an edge has given it back. */
export function scatter(o: Body, d: number, top: number, foot: number): boolean {
  const air = Math.exp(-F.drag * d), { r } = o;
  o.vx *= air;
  o.vy = o.vy * air + F.g * d;
  o.x += o.vx * d;
  o.y += o.vy * d;
  o.rot += o.spin * d;
  o.nx = o.x < r ? 1 : o.x > WIDE - r ? -1 : 0;
  o.ny = o.y < top + r ? 1 : o.y > foot - r ? -1 : 0;
  o.blow = 0;
  if (o.nx) {
    o.x = o.nx > 0 ? r : WIDE - r;
    if (o.vx * o.nx < 0) {
      o.blow = Math.abs(o.vx);
      o.vx = o.nx * o.blow * F.keep;
      o.spin = o.spin * F.rub + (o.vy * o.nx) / (r * 4);
    }
  }
  if (o.ny) {
    o.y = o.ny > 0 ? top + r : foot - r;
    if (o.vy * o.ny < 0) {
      o.blow = Math.max(o.blow, Math.abs(o.vy));
      o.vy = -o.vy * F.keep;
      o.spin = o.spin * F.rub - (o.vx * o.ny) / (r * 4);
    }
  }
  return o.blow > 0;
}
