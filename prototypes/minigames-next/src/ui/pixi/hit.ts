// The tap zone of a part, kept at least `touch.min` on the SCREEN (not in the part's own units): a part inside a scaled
// container (a small window scales the scene down) has its hit area in local units, so a local 48 is less on the screen.
// The zone is the part's `hit` box grown (never shrunk) to `touch.min` on each axis, evenly on both sides; `room` is how far, in the part's own
// units per side, it may grow along an axis (a neighbour stands close: the gap between two is shared by halves). `room` may name each
// side (`[before, after]`: left/right, top/bottom): the growth a side cannot take is taken by the other one.
import type { Container } from "pixi.js";
import { touch } from "../../design/tokens";

export interface HitBox { x: number; y: number; w: number; h: number }
export type Side = number | readonly [number, number];
export interface HitRoom { x?: Side; y?: Side }

/** Sets `c.hitArea`: the `hit` box (local units) grown to `touch.min` on the screen, by at most `room` a side. Call after `pressable`. */
export function screenHit(c: Container, hit: HitBox, room: HitRoom = {}): void {
  // how far the box goes before and after itself along an axis: the need split by halves, what one side cannot take goes to the other
  const grow = (size: number, k: number, free: Side = Infinity): [number, number] => {
    const [lo, hi] = typeof free === "number" ? [free, free] : free, need = Math.max(0, touch.min / k - size);
    const after = Math.min(need / 2, hi), before = Math.min(need - after, lo);
    return [before, Math.min(need - before, hi)];
  };
  c.hitArea = {
    contains: (x: number, y: number): boolean => {
      const t = c.worldTransform, k = Math.hypot(t.a, t.b) || 1, [l, r] = grow(hit.w, k, room.x), [u, d] = grow(hit.h, k, room.y);
      return x >= hit.x - l && x <= hit.x + hit.w + r && y >= hit.y - u && y <= hit.y + hit.h + d;
    },
  };
}
