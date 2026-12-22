// The six seconds: a small dial set into the window's crown, so it goes wherever the window goes. Its light runs out round the face in one
// smooth sweep, the number changes softly every second; near the end it all grows warm, then red.
import { Container, Mesh, MeshGeometry, type Sprite, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, outCubic, TAU } from "../../../fx/curves";
import { middle, spr, whiteLight, word } from "../parts";
import type { Pose } from "./pose";

const C = videoLook.clock, PIE = C.pie;

export class Clock extends Container {
  private readonly glow: Sprite;
  private readonly pos: Float32Array;
  private readonly pie: Mesh<MeshGeometry>;
  private readonly hand = middle(Texture.WHITE);
  private readonly digits: Container[] = [];
  private shown = 0;
  constructor() {
    super({ label: "clock" });
    this.glow = middle(whiteLight(), 0, 0, C.glow);
    this.glow.blendMode = "add";
    const n = PIE.n, idx = new Uint32Array(n * 3), pos = new Float32Array((n + 2) * 2); // not-look: three corners a slice
    for (let i = 0; i < n; i++) idx.set([0, i + 1, i + 2], i * 3); // not-look: as above
    const geometry = new MeshGeometry({ positions: pos, uvs: new Float32Array(pos.length).fill(0.5), indices: idx }); // not-look: one colour
    geometry.batchMode = "batch";
    this.pie = new Mesh({ geometry, texture: Texture.WHITE });
    this.pie.alpha = PIE.a;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.hand.anchor.set(0.5, 1);
    this.hand.setSize(C.hand.w, PIE.r);
    this.addChild(this.glow, spr("rl_fm_timer"), this.pie, this.hand);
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
  /** `left`: the share of the six seconds left; `u`: how much of this second has gone, 0..1; `heat`: 0 calm .. 1 the last moment; `beat`: 0..1 */
  show(left: number, u: number, heat: number, beat: number): void {
    const { pos } = this, a = left * TAU, n = PIE.n, d = this.digits[this.shown - 1], light = mixTint(C.calm, C.hot, heat);
    for (let i = 0; i <= n; i++) {
      const b = (i / n) * a;
      pos[2 * i + 2] = -Math.sin(b) * PIE.r;
      pos[2 * i + 3] = -Math.cos(b) * PIE.r;
    }
    this.pie.geometry.getBuffer("aPosition").update();
    this.pie.tint = this.hand.tint = this.glow.tint = light;
    this.hand.rotation = -a;
    if (d) {
      const come = outCubic(clamp01(u / C.strikeS));
      d.scale.set(C.digit * lerp(C.strike, 1, come));
      d.alpha = lerp(C.dim, 1, come);
      d.tint = mixTint(C.cream, C.hotDigit, heat);
    }
    this.glow.alpha = lerp(C.glowA, 1, heat * beat);
  }
  /** it is set into the window's crown: it turns, leans and flies with it */
  hang(p: Pose, k = 1): void {
    p.put(0, -C.y);
    this.position.set(p.px, p.py);
    this.rotation = p.rz;
    this.scale.set(C.k * k * p.ps * Math.abs(Math.cos(p.ry)), C.k * k * p.ps);
  }
  override destroy(): void {
    const g = this.pie.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
