// The number of the six seconds: a small round on the window's upper side, so it goes wherever the window goes. The number changes softly
// every second; near the end it grows warm. How the time runs out is the line of light round the window (rimLight.ts).
import { Container, type Sprite } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, outCubic } from "../../../fx/curves";
import { middle, spr, whiteLight, word } from "../parts";
import type { Pose } from "./pose";

const C = videoLook.clock;

export class Clock extends Container {
  private readonly glow: Sprite;
  private readonly digits: Container[] = [];
  private shown = 0;
  constructor() {
    super({ label: "clock" });
    this.glow = middle(whiteLight(), 0, 0, C.glow);
    this.glow.blendMode = "add";
    this.addChild(this.glow, spr("rl_fm_timer"));
    this.eventMode = "none";
  }
  steps(): (() => void)[] {
    return Array.from({ length: C.n }, (_, i) => () => {
      const w = word(String(i + 1), "cap", undefined, C.digit);
      w.visible = false;
      this.digits[i] = w;
      this.addChild(w);
    });
  }
  number(n: number): void {
    if (n === this.shown) return;
    this.shown = n;
    this.digits.forEach((d, i) => (d.visible = i + 1 === n));
  }
  /** `u`: how much of this second has gone, 0..1; `heat`: 0 calm .. 1 the last moment; `beat`: 0..1 */
  show(u: number, heat: number, beat: number): void {
    const d = this.digits[this.shown - 1];
    this.glow.tint = mixTint(C.calm, C.hot, heat);
    if (d) {
      const come = outCubic(clamp01(u / C.strikeS));
      d.scale.set(C.digit * lerp(C.strike, 1, come));
      d.alpha = lerp(C.dim, 1, come);
      d.tint = mixTint(C.cream, C.hotDigit, heat);
    }
    this.glow.alpha = lerp(C.glowA, 1, heat * beat);
  }
  /** it sits on the window's upper side: it turns, leans and flies with it */
  hang(p: Pose, k = 1): void {
    p.put(0, -C.y);
    this.position.set(p.px, p.py);
    this.rotation = p.rz;
    this.scale.set(C.k * k * p.ps * Math.abs(Math.cos(p.ry)), C.k * k * p.ps);
  }
}
