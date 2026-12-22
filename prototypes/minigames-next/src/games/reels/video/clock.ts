// The six seconds: a dial like the leader of an old film. Every second its hand goes once round and darkens the paper behind it, the number
// strikes in; near the end it goes red, beats harder and shakes.
import { Container, Mesh, MeshGeometry, type Sprite, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, outBack, outCubic, TAU } from "../../../fx/curves";
import { middle, spr, whiteLight, word } from "../parts";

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
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.hand.anchor.set(0.5, 1);
    this.hand.setSize(C.hand.w, PIE.r);
    this.hand.tint = C.ink;
    this.addChild(this.glow, spr("rl_fm_dial"), this.pie, this.hand);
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
  /** `u`: how much of this second has gone, 0..1; `struck`: how far the number has struck in; `heat`: 0 calm .. 1 the last second; `t`: s that never stop */
  show(u: number, heat: number, t: number, struck = clamp01(u / C.strikeS)): void {
    const { pos } = this, a = u * TAU, n = PIE.n, d = this.digits[this.shown - 1];
    for (let i = 0; i <= n; i++) {
      const b = (i / n) * a;
      pos[2 * i + 2] = Math.sin(b) * PIE.r;
      pos[2 * i + 3] = -Math.cos(b) * PIE.r;
    }
    this.pie.geometry.getBuffer("aPosition").update();
    this.pie.tint = mixTint(C.ink, C.red, heat);
    this.pie.alpha = PIE.a;
    this.hand.rotation = a;
    if (d) {
      d.scale.set(C.digit * lerp(C.strike + C.strikeHot * heat, 1, outCubic(struck)));
      d.tint = mixTint(C.inkDigit, C.redDigit, heat);
    }
    this.glow.tint = mixTint(C.calm, C.red, clamp01(heat * 2)); // not-look: red by the middle of the way
    this.glow.alpha = lerp(C.glowA, 1, heat * (1 - u));
    const shake = C.shake * heat * heat;
    this.pivot.set(Math.sin(t * C.shakeHz) * shake, Math.cos(t * C.shakeHz * 1.3) * shake); // not-look: the two never in step
  }
  come(u: number, k: number): void {
    this.visible = u > 0;
    this.scale.set(k * outBack(u, C.over));
    this.rotation = C.swing * (1 - outBack(u, C.over));
  }
  override destroy(): void {
    const g = this.pie.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
