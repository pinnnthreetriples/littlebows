// A sprite that comes and goes many times a second (a spark, a glint, the light on a ruby). Pixi keeps the list of what a group draws as long as nobody in it is hidden or shown, and
// makes all of it anew when one is: in the reels, 600 pictures for every spark that went out, in nine frames of ten (a quarter of a frame's work, 24 Dec 2026). This one stays in the list
// and is drawn as nothing: a picture of no size. It costs its four corners, so it is for what stands beside others of its page and its blend; a whole layer that rests is still hidden.
import { Sprite } from "pixi.js";

/** no width, no height */
const NOTHING = { minX: 0, maxX: 0, minY: 0, maxY: 0 };

export class Flicker extends Sprite {
  private out = false;
  override get visible(): boolean {
    return !this.out;
  }
  override set visible(on: boolean) {
    if (on !== this.out) return;
    this.out = !on;
    // it has another size now: only its own corners are written again
    this.onViewUpdate();
  }
  override get visualBounds(): Sprite["visualBounds"] {
    return this.out ? NOTHING : super.visualBounds;
  }
}
