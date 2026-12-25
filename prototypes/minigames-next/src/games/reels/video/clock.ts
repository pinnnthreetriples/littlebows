// The number of the six seconds: a small round on the window's upper side, so it goes wherever the window goes. The number changes softly
// every second; near the end it grows warm. How the time runs out is the line of light round the window (rimLight.ts).
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, outCubic } from "../../../fx/curves";
import { Digits } from "../digits";
import { middle, spr, whiteLight } from "../parts";
import type { Pose } from "./pose";

const C = videoLook.clock, HIGH = reelsLook.digit.h;

export class Clock extends Container {
  /** its light: it lies under the window's word, with the other lights (the show puts it there) */
  readonly glow: Sprite;
  /** the same painted figures as in WIN over it */
  private readonly digit = new Digits("rl_dw", 1);
  private shown = 0;
  constructor() {
    super({ label: "clock" });
    this.glow = middle(whiteLight(), 0, 0, C.glow);
    this.glow.blendMode = "add";
    this.addChild(spr("rl_fm_timer"), this.digit);
    this.eventMode = "none";
  }
  number(n: number): void {
    if (n === this.shown) return;
    this.shown = n;
    this.digit.begin();
    this.digit.put(n, 0, 0, 1, 1, -HIGH, HIGH);
    this.digit.end();
  }
  /** `u`: how much of this second has gone, 0..1; `heat`: 0 calm .. 1 the last moment; `beat`: 0..1 */
  show(u: number, heat: number, beat: number): void {
    const { digit } = this, come = outCubic(clamp01(u / C.strikeS));
    this.glow.tint = mixTint(C.calm, C.hot, heat);
    digit.scale.set(C.digit * lerp(C.strike, 1, come));
    digit.alpha = lerp(C.dim, 1, come);
    digit.tint = mixTint(C.cream, C.hotDigit, heat);
    this.glow.alpha = lerp(C.glowA, 1, heat * beat);
  }
  /** it sits on the window's upper side: it turns, leans and flies with it */
  hang(p: Pose, k = 1): void {
    p.put(0, -C.y);
    this.position.set(p.px, p.py);
    this.rotation = p.rz;
    this.scale.set(C.k * k * p.ps * Math.abs(Math.cos(p.ry)), C.k * k * p.ps);
    this.glow.position.copyFrom(this.position);
    this.glow.scale.set(C.glow * this.scale.x, C.glow * this.scale.y);
  }
}
