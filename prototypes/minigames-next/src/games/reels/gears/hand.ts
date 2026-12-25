// The glove of the hints («Завод», «Лови шестерёнки»): it hangs over a place, drops on it with its weight, presses and lifts off again. Its
// shadow lies under it, far away while the hand is high and right under the finger when it touches. Every move is a function of its time.
import { Container } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { clamp01, inCubic, lerp, outBack, smooth } from "../../../fx/curves";
import { spr } from "../parts";

const H = gearsLook.hand, S = H.shadow, Y = H.fly;

export class Hand extends Container {
  private readonly shade = spr("rl_ct_glove");
  private readonly glove = spr("rl_ct_glove");
  private t = 0;
  private a = 0;
  private live = false;
  constructor() {
    super({ label: "hand" });
    for (const s of [this.shade, this.glove]) s.anchor.set(H.ax, H.ay);
    this.shade.tint = S.color;
    this.addChild(this.shade, this.glove);
    this.eventMode = "none";
    this.visible = false;
  }
  show(): void {
    if (!this.live) this.t = this.a = 0;
    this.live = true;
  }
  hide(): void {
    this.live = false;
  }
  /** at once, without fading */
  drop(): void {
    this.live = this.visible = false;
    this.a = 0;
  }
  get shown(): boolean {
    return this.live;
  }
  /** it comes from the right or, near the right edge, from the left; `k`: how big */
  turn(left: boolean, k = 1): void {
    this.scale.set(left ? -k : k, k);
  }
  /** it lies high over the place again: a poke is over */
  get poked(): boolean {
    return this.t >= H.every;
  }
  /** `x`, `y`: the place it points at. True in the frame the finger touches it. */
  step(dt: number, x: number, y: number): boolean {
    if (!this.live && !this.visible) return false;
    const was = (this.t % H.every) / H.every;
    this.t += dt;
    this.a = clamp01(this.a + (this.live ? dt / H.inS : -dt / H.outS));
    this.visible = this.a > 0;
    const u = (this.t % H.every) / H.every, down = inCubic((u - H.from) / (H.hit - H.from)), up = outBack((u - H.lift) / (1 - H.lift), H.over);
    // 1: high over the place, 0: the finger lies on it
    const high = u < H.lift ? 1 - down : up, press = smooth(H.hit, H.deep, u) * (1 - smooth(H.lift, H.free, u));
    // its flight: thrown in quickly and caught, jerked away
    const far = this.live ? (1 - this.a) ** 3 : 1 - this.a * this.a * this.a, fx = Y.x * far, fy = Y.y * far;
    this.position.set(x, y);
    this.alpha = Math.min(1, this.a / Y.solid);
    this.glove.position.set(H.dx * high + fx, H.dy * high + H.sink * press + fy);
    this.glove.rotation = H.swing * high - H.bend * press + Y.turn * far;
    this.glove.scale.set(H.k * (1 + H.near * high), H.k * (1 + H.near * high - H.squash * press));
    this.shade.position.set(H.dx * high + S.dx * lerp(S.least, 1, high) + fx, H.dy * high + S.dy * lerp(S.least, 1, high) + fy);
    this.shade.rotation = this.glove.rotation;
    this.shade.scale.copyFrom(this.glove.scale);
    this.shade.alpha = lerp(S.a, S.far, high);
    return this.live && was < H.hit && u >= H.hit;
  }
}
