// The won video's card: the gold frame with the pieces playing in it, and its back, a velvet one with a star, seen while the card turns
// over and over at the end of the count, as a conjurer's card does before it is gone.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { Peek } from "./cuts";
import { bake, down, middle, round, rounded, spr } from "./parts";

const F = reelsLook.film, B = F.back, U = F.runner;

/** the back of the card: velvet in the same frame */
const backTex = (): Texture => bake("rl:filmBack", F.w + 2 * B.over, F.h + 2 * B.over, (c) => {
  const w = F.w + 2 * B.over, h = F.h + 2 * B.over;
  rounded(c, 0, 0, w, h, B.corner, down(c, 0, h, B.velvet));
  c.strokeStyle = B.ring;
  c.lineWidth = B.line;
  c.beginPath();
  c.roundRect(B.inset, B.inset, w - 2 * B.inset, h - 2 * B.inset, B.corner);
  c.stroke();
  round(c, w / 2, h / 2, B.r, B.ring);
  round(c, w / 2, h / 2, B.r - B.line, B.velvet[1][1]);
});
export const cardAhead = (): (() => void)[] => [() => void backTex()];

export class Card extends Container {
  readonly peek = new Peek(F.w + 2 * B.over, F.h + 2 * B.over);
  private readonly face = new Container({ label: "face" });
  private readonly back = new Container({ label: "cardBack" });
  private readonly lights = new Container({ label: "cardLights" });
  private readonly runners: Sprite[];
  private t = 0;
  constructor() {
    super({ label: "card" });
    this.face.addChild(this.peek);
    this.back.addChild(middle(backTex()), spr("rl_star", 0, 0, B.star));
    this.runners = Array.from({ length: U.n }, () => {
      const s = spr("rl_glow", 0, 0, U.k);
      s.tint = U.tint;
      return s;
    });
    this.lights.addChild(...this.runners);
    this.addChild(this.face, this.back, spr("rl_vd_frame"), this.lights);
    this.turn(0);
  }
  /** turned about its upright axis by `a` radians */
  turn(a: number): void {
    const k = Math.cos(a);
    this.face.visible = k >= 0;
    this.back.visible = k < 0;
    this.scale.x = Math.max(B.edge, Math.abs(k));
  }
  /** lights run round the frame, a few bulbs' worth each */
  step(dt: number): void {
    this.peek.step(dt);
    this.t += dt;
    const w = 2 * U.x, h = 2 * U.y, all = 2 * (w + h);
    for (let i = 0; i < U.n; i++) {
      const d = ((this.t * U.speed + i / U.n) % 1) * all, s = this.runners[i];
      if (d < w) s.position.set(d - U.x, -U.y);
      else if (d < w + h) s.position.set(U.x, d - w - U.y);
      else if (d < 2 * w + h) s.position.set(U.x - (d - w - h), U.y);
      else s.position.set(-U.x, U.y - (d - 2 * w - h));
    }
  }
}
