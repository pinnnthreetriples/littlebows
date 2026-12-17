// The stopwatch beside a discount's countdown (art sw_case, sw_btn, sw_hand): the case drawn sharp (sharpPic: at 27–36 px a
// picture shrunk by the GPU came out soft and stepped, owner 2026-12-17), the crown button that hops at the start of each
// second, the hand that ticks `steps` times a second. One build for the home's discount plate and the «ЛИЧНАЯ СКИДКА»
// sheet; each gives its own sizes (design/parts/home.ts offerPlate.watch, sheets.ts offer.cap.watch). Origin: the case's middle.
import { Container, type Sprite } from "pixi.js";
import { pic, sharpPic } from "./kit";

export interface StopwatchLook {
  /** the case's width; the crown button's width and its y; the hand's width, its y and its pivot (share of its height) */
  size: number; btn: number; btnY: number; hand: number; handY: number; handAnchor: number;
  /** the hand's ticks a second; the button's hop down and for which share of the second it stays down */
  steps: number; hop: number; hopFrac: number;
}

export class Stopwatch extends Container {
  private btn: Sprite;
  private hand: Sprite;
  constructor(private look: StopwatchLook) {
    super({ label: "watch" });
    this.btn = pic("sw_btn", look.btn);
    this.btn.y = look.btnY;
    this.hand = pic("sw_hand", look.hand, 0.5, look.handAnchor);
    this.hand.y = look.handY;
    this.addChild(this.btn, sharpPic("sw_case", look.size), this.hand);
  }
  /** `t`: seconds of the clock */
  tick(t: number): void {
    const L = this.look, s = t % 1;
    this.hand.rotation = (Math.floor(s * L.steps) / L.steps) * Math.PI * 2;
    this.btn.y = L.btnY + (s < L.hopFrac ? L.hop : 0);
  }
}
