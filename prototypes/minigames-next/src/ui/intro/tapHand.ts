// «Tap here»: the game's own hand pokes the lit object and a ring runs from its fingertip, over and over, until the player
// taps. It stands under the object, its finger up and toward the screen's edge, clear of the card. Built once;
// one looping timeline moves it. Its numbers are design/parts/intro.ts `hand`.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { palette } from "../../design/tokens";
import { ring as ringTex } from "../../fx/textures";
import { pic } from "../pixi/kit";

const H = introLook.hand;

export class TapHand extends Container {
  private hand = new Container({ label: "hand" });
  private ring = new Sprite(ringTex());
  private tl: gsap.core.Timeline;

  constructor() {
    super({ label: "tapHand" });
    this.eventMode = "none";
    const [bx, by] = H.back;
    this.hand.addChild(pic("hd_hand", H.w, 0, 0));
    this.hand.pivot.set(H.tipX, H.tipY);
    this.hand.position.set(bx, by);
    this.ring.anchor.set(0.5);
    this.ring.blendMode = "add";
    this.ring.tint = palette[H.ring.tint];
    this.ring.width = this.ring.height = H.ring.size;
    this.ring.alpha = 0;
    this.addChild(this.ring, this.hand);
    const k = this.ring.scale.x, P = H.press, R = H.ring;
    this.tl = gsap.timeline({ repeat: -1, repeatDelay: H.rest })
      .to(this.hand, { x: 0, y: 0, duration: P.in, ease: P.inEase }, 0)
      .to(this.hand.scale, { x: P.scale, y: P.scale, duration: P.in, ease: P.inEase }, 0)
      .fromTo(this.ring, { alpha: 1 }, { alpha: 0, duration: R.duration, ease: R.ease, immediateRender: false }, P.in)
      .fromTo(this.ring.scale, { x: k * R.from, y: k * R.from }, { x: k * R.to, y: k * R.to, duration: R.duration, ease: R.ease, immediateRender: false }, P.in)
      .to(this.hand, { x: bx, y: by, duration: P.out, ease: P.outEase }, P.in)
      .to(this.hand.scale, { x: 1, y: 1, duration: P.out, ease: P.outEase }, P.in); // not-look: back to its own size
  }

  /** the fingertip at (x, y) on the screen, the finger pointing up and right (`side` 1) or left (-1: as the picture is drawn) */
  point(x: number, y: number, side: 1 | -1): void {
    this.position.set(x, y);
    this.scale.x = -side;
  }

  dispose(): void {
    this.tl.kill();
    this.destroy({ children: true });
  }
}
