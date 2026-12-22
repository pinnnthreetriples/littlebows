// The won video's card: the gold frame with the pieces playing in it, and its back, a velvet one with a star, seen while the card turns
// over and over at the end of the count, as a conjurer's card does before it is gone.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { Peek } from "./cuts";
import { bake, down, middle, round, rounded, spr } from "./parts";

const F = reelsLook.film, FR = F.frame, W = F.w + 2 * F.rim, H = F.h + 2 * F.rim;

/** the frame: gold, a ruby band with bulbs, a gold line; its middle is cut out for the screen */
const frameTex = (): Texture => bake("rl:filmFrame", W, H, (c) => {
  rounded(c, 0, 0, W, H, FR.r, down(c, 0, H, FR.gold));
  rounded(c, FR.bandIn, FR.bandIn, W - 2 * FR.bandIn, H - 2 * FR.bandIn, FR.bandR, FR.band);
  rounded(c, FR.lineIn, FR.lineIn, W - 2 * FR.lineIn, H - 2 * FR.lineIn, FR.lineR, FR.line);
  const all = 2 * (F.w + F.h), a = F.rim - FR.lampOff, far = F.rim + FR.lampOff;
  for (let i = 0; i < FR.lamps; i++) {
    const d = (all * i) / FR.lamps, w = F.w, h = F.h;
    const [x, y] = d < w ? [F.rim + d, a] : d < w + h ? [w + far, F.rim + d - w] : d < 2 * w + h ? [F.rim + 2 * w + h - d, h + far] : [a, F.rim + all - d];
    round(c, x, y, FR.glowR, FR.lampGlow);
    round(c, x, y, FR.lampR, FR.lamp);
  }
  c.globalCompositeOperation = "destination-out";
  rounded(c, F.rim, F.rim, F.w, F.h, FR.holeR, "black");
});

const backTex = (): Texture => bake("rl:filmBack", W, H, (c) => {
  const B = F.back;
  rounded(c, 0, 0, W, H, FR.r, down(c, 0, H, FR.gold));
  rounded(c, FR.bandIn, FR.bandIn, W - 2 * FR.bandIn, H - 2 * FR.bandIn, FR.bandR, down(c, 0, H, B.velvet));
  c.strokeStyle = FR.line;
  c.lineWidth = B.line;
  c.beginPath();
  c.roundRect(F.rim, F.rim, F.w, F.h, FR.holeR);
  c.stroke();
  round(c, W / 2, H / 2, B.r, B.ring);
  round(c, W / 2, H / 2, B.r - B.line, B.velvet[1][1]);
});
export const cardAhead = (): (() => void)[] => [() => void frameTex(), () => void backTex()];

export class Card extends Container {
  readonly peek = new Peek(F.w, F.h);
  private readonly face = new Container({ label: "face" });
  private readonly back = new Container({ label: "cardBack" });
  constructor() {
    super({ label: "card" });
    const star: Sprite = spr("rl_star", 0, 0, F.back.star);
    this.face.addChild(this.peek, middle(frameTex()));
    this.back.addChild(middle(backTex()), star);
    this.addChild(this.face, this.back);
    this.turn(0);
  }
  /** turned about its upright axis by `a` radians */
  turn(a: number): void {
    const k = Math.cos(a);
    this.face.visible = k >= 0;
    this.back.visible = k < 0;
    this.scale.x = Math.max(F.back.edge, Math.abs(k));
  }
}
