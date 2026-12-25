// The chance that was won waits for the next spin: gold breathes round the emerald until it is pressed. (The light on the arch is the counter's own.)
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, clamp01, lerp, outCubic } from "../../../fx/curves";
import { spr } from "../parts";

const V = gearsLook.vow, GEM = reelsLook.console.gem, DK = reelsLook.console.k;

export class Vow extends Container {
  private readonly glow: Sprite = spr("rl_glow");
  private readonly hoop: Sprite = spr("rl_bw_hoop");
  /** it is waited for; how much of the light there is, 0..1 */
  kept = false;
  private lit = 0;
  private t = 0;
  constructor() {
    super({ label: "vow" });
    for (const s of [this.glow, this.hoop]) {
      s.blendMode = "add";
      s.tint = V.tint;
      this.addChild(s);
    }
    this.eventMode = "none";
    this.visible = false;
  }
  /** `desk`: where the console begins */
  place(desk: number): void {
    this.position.set(GEM.x * DK, desk + GEM.y * DK);
  }
  step(dt: number): void {
    if (!this.kept && !this.visible) return;
    this.lit = approach(this.lit, this.kept ? 1 : 0, this.kept ? V.inRate : V.outRate, dt);
    this.visible = this.lit > gearsLook.few;
    // it begins with a breath in
    this.t = this.visible ? this.t + dt : 0;
    const u = (this.t % V.every) / V.every, v = clamp01(u / V.hoop.of);
    this.glow.scale.set(V.glow.k);
    this.glow.alpha = this.lit * lerp(V.glow.a[0], V.glow.a[1], (1 - Math.cos(u * Math.PI * 2)) / 2);
    this.hoop.scale.set(lerp(V.hoop.k[0], V.hoop.k[1], outCubic(v)));
    this.hoop.alpha = this.lit * V.hoop.a * (1 - v) * (1 - v);
  }
}
