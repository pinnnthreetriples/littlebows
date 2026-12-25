// The sparks, the coins and the paper of the theatre. On a screen wider than it they end at its pillars, as they end at a phone's edge: nothing flies over the cloth that hangs beside them.
// What crosses a pillar goes out in its last steps over it, a tail of light ends at it; no mask is needed for that. On a phone it costs one question a frame.
import type { Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { fieldLook } from "../../design/parts/reelsField";
import { clamp01 } from "../../fx/curves";
import { Emitter } from "../../fx/particles";

const MID = reelsLook.stage.w / 2, OUT = MID + fieldLook.posts.half;
let stand = false;
/** the pillars stand at the theatre's sides (a wide screen), or do not */
export const walls = (on: boolean): boolean => (stand = on);
/** how much is left of the light of a thing at `x` that reaches `reach` to its sides: it is gone as its middle comes to the pillar's outer edge */
export const cut = (x: number, reach: number): number => (stand ? (1 - clamp01((Math.abs(x - MID) + reach - OUT) / reach)) ** 2 : 1); // not-look: quicker than it goes
/** how long a line of light from `x` may be before it ends at the pillar; `way`: the share of it that goes across, under 0: to the left */
export const untilWall = (x: number, way: number): number => (stand && way ? Math.max(0, OUT - Math.sign(way) * (x - MID)) / Math.abs(way) : Infinity);

export class Walled extends Emitter {
  override step(dt: number): void {
    super.step(dt);
    if (!stand || !this.count) return;
    const { children } = this;
    for (let i = 0; i < children.length; i++) {
      const s = children[i] as Sprite;
      if (s.visible) s.alpha *= cut(s.x, (Math.abs(Math.cos(s.rotation) * s.scale.x) * s.texture.width + Math.abs(Math.sin(s.rotation) * s.scale.y) * s.texture.height) / 2); // not-look: half of its size
    }
  }
}
