// A sprite that comes and goes many times a second (a spark, a glint, the light on a ruby). Pixi keeps the list of what a group draws as long as nobody in it is hidden or shown, and
// makes all of it anew when one is: in the reels, 600 pictures for every spark that went out, in nine frames of ten (a quarter of a frame's work, 24 Dec 2026). This one stays in the list
// and is drawn as nothing: a picture of no size. It costs its four corners, so it is for what stands beside others of its page and its blend; a whole layer that rests is still hidden.
import { Container, type ContainerOptions, Sprite } from "pixi.js";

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
    if (this.parent instanceof Flickers) this.parent.count(on ? 1 : -1);
    // it has another size now: only its own corners are written again
    this.onViewUpdate();
  }
  override get visualBounds(): Sprite["visualBounds"] {
    return this.out ? NOTHING : super.visualBounds;
  }
}

/** A layer of them (what else is in it is hidden with them): in the list from the first that is lit to the last that goes out, so at rest it costs nothing and parts no batch.
 *  It hides itself by `renderable`: `visible` stays its owner's. */
export class Flickers extends Container {
  private lit = 0;
  constructor(options?: ContainerOptions) {
    super(options);
    this.renderable = false;
    this.on("childAdded", (c: Container) => c instanceof Flicker && c.visible && this.count(1));
  }
  count(by: number): void {
    this.lit += by;
    this.renderable = this.lit > 0;
  }
}
