// The chance that was won waits for the next spin: gold breathes round the emerald until it is pressed; then the light of the start runs up to the arch and the
// number there takes a blow of its own (`step` says when). (The light on the arch is the counter's own.)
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
  /** it was waited for in the last frame; s since a spin has taken it (under 0: none has, or its blow has been) */
  private held = false;
  private sent = -1;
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
  /** it is waited for, or its light is still on its way */
  get lives(): boolean {
    return this.kept || this.visible || this.sent >= 0;
  }
  /** true in the frame its light has come to the number on the arch */
  step(dt: number): boolean {
    const come = this.sent >= 0 && this.sent < V.blow.at && this.sent + dt >= V.blow.at;
    if (this.kept || come) this.sent = -1;
    else if (this.held) this.sent = 0;
    else if (this.sent >= 0) this.sent += dt;
    this.held = this.kept;
    if (this.kept || this.visible) this.breathe(dt);
    return come;
  }
  private breathe(dt: number): void {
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
