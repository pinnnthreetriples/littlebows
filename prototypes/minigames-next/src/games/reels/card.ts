// The won video in its film window: the blurred pieces play in it, the film's holes at both sides are lit from behind by lights that run
// down as the film goes. Its back, a blue one with a star, is seen while it turns over.
import { Container, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { bell, mixTint, TAU } from "../../fx/curves";
import { Peek } from "./cuts";
import { bake, down, middle, round, rounded, spr, whiteLight } from "./parts";

const F = reelsLook.film, C = F.card, B = C.back, U = C.run, WHITE = F.colors.white;

/** what is seen through the holes when no light runs there */
const baseTex = (): Texture => bake("rl:filmBase", C.w, C.h, (c) => rounded(c, C.baseIn, C.baseIn, C.w - 2 * C.baseIn, C.h - 2 * C.baseIn, C.baseR, C.base));
const backTex = (): Texture => bake("rl:filmBack", C.peek, C.peek, (c) => {
  const w = C.peek, h = C.peek, i = B.inset;
  rounded(c, 0, 0, w, h, C.baseR, down(c, 0, h, B.fill));
  c.strokeStyle = B.ring;
  c.lineWidth = B.line;
  c.beginPath();
  c.roundRect(i, i, w - 2 * i, h - 2 * i, B.corner);
  c.stroke();
  round(c, w / 2, h / 2, B.r, B.ring);
  round(c, w / 2, h / 2, B.r - B.line, B.fill[1][1]);
});
export const cardAhead = (): (() => void)[] => [() => void baseTex(), () => void backTex()];

export class Card extends Container {
  readonly peek = new Peek(C.peek, C.peek);
  private readonly face = new Container({ label: "face" });
  private readonly back = new Container({ label: "cardBack" });
  private readonly runs: Sprite[];
  private readonly flash = middle(Texture.WHITE);
  private readonly play = spr("pc_play", C.play.x, C.play.y, C.play.k);
  private readonly base = middle(baseTex());
  private readonly rim = spr("rl_vs_window");
  private readonly tinge = middle(whiteLight(), 0, C.low, C.wash.k);
  private t = 0;
  constructor() {
    super({ label: "card" });
    this.flash.setSize(C.peek, C.peek);
    this.back.y = C.low;
    this.flash.tint = C.flashTint;
    this.runs = Array.from({ length: 2 * U.n }, (_, i) => {
      const s = middle(whiteLight(), i % 2 ? C.hole : -C.hole);
      s.tint = U.tint;
      return s;
    });
    this.tinge.alpha = 0;
    this.face.addChild(this.peek, this.flash);
    this.back.addChild(middle(backTex()), spr("rl_star", 0, 0, B.star));
    this.addChild(this.base, ...this.runs, this.face, this.back, this.tinge, this.rim, this.play);
    this.turn(0);
  }
  /** turned about its upright axis by `a` radians */
  turn(a: number): void {
    const k = Math.cos(a);
    this.face.visible = this.play.visible = k >= 0;
    this.back.visible = k < 0;
    this.scale.x = Math.max(C.edge, Math.abs(k));
  }
  /** it is being led to a side: that side's light falls on it, `k` 0..1 */
  wash(color: number, k: number): void {
    this.tinge.tint = color;
    this.tinge.alpha = k * C.wash.a;
  }
  /** its lights go out, `k` 0..1 */
  dim(k: number): void {
    const c = mixTint(WHITE, F.gone.dark, k);
    this.rim.tint = this.peek.tint = this.base.tint = this.play.tint = c;
    for (const s of this.runs) s.tint = mixTint(U.tint, 0, k);
  }
  step(dt: number): void {
    this.peek.step(dt);
    this.t += dt;
    const f = this.peek.flash;
    this.flash.alpha = f * C.flash;
    this.face.y = C.low - C.jump * f;
    this.play.scale.set(C.play.k * (1 + C.play.beat * Math.sin(this.t * C.play.hz)));
    for (let i = 0; i < this.runs.length; i++) {
      const s = this.runs[i], u = (this.t * U.speed + Math.floor(i / 2) / U.n) % 1, k = bell(u);
      s.y = C.low + (2 * u - 1) * C.far;
      s.scale.set(U.w, U.h);
      s.alpha = U.a * Math.min(1, k * TAU);
    }
  }
}
