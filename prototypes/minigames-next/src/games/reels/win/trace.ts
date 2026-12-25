// What a symbol leaves behind when it has become a prize and flown away: for a moment its own shape hangs in the empty place as star dust,
// a faint light of its picture under it, and rises apart. Made once, a function of the time since it went.
// It is laid over the dark cell, not added to it: added light among the symbols would cost two more draw calls.
import type { Sprite } from "pixi.js";
import { tex } from "../../../core/assets";
import { Fold } from "../../../core/fold";
import type { ArtName } from "../../../design/art";
import { reelsDust } from "../../../design/parts/reelsParts";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, lerp, outCubic, smooth, TAU } from "../../../fx/curves";
import { scaled } from "../../../fx/particles";
import { middle, part, spr } from "../parts";
import type { Cell } from "../reel";

const T = winLook.trace, MOST = reelsDust.seven.length / 2;

export class Trace extends Fold {
  private readonly ghost = spr("rl_lit_seven");
  private readonly dust: Sprite[] = [];
  private points: readonly number[] = reelsDust.seven;
  private t = Infinity;
  private fit = 1;
  /** how many of the points this phone draws */
  private n = 0;
  constructor() {
    super({ label: "winTrace" });
    this.ghost.tint = T.ghost.tint;
    this.addChild(this.ghost);
    for (let i = 0; i < MOST; i++) {
      const s = middle(tex(i % T.dust.starEvery ? T.dust.art : T.dust.star));
      s.tint = T.dust.tints[i % T.dust.tints.length];
      this.dust.push(s);
      this.addChild(s);
    }
    this.visible = false;
  }
  start(cell: Cell, order: number): void {
    this.points = reelsDust[cell.id];
    this.ghost.texture = part(`rl_lit_${cell.id}` as ArtName);
    this.position.set(cell.x, cell.y);
    this.fit = cell.fit;
    this.n = Math.min(MOST, scaled(MOST));
    this.t = -order * T.lag;
    this.visible = true;
    this.step(0);
  }
  stop(): void {
    this.t = Infinity;
    this.visible = false;
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    if (this.t >= T.s) return this.stop();
    const { ghost, points, fit, t } = this, G = T.ghost, D = T.dust, u = clamp01(t / T.s), go = outCubic(smooth(T.hold, 1, u));
    ghost.scale.set(fit * lerp(1, G.grow, u));
    ghost.alpha = t < 0 ? 0 : G.a * smooth(0, T.inS, t) * (1 - smooth(0, G.off, u));
    for (let i = 0; i < this.dust.length; i++) {
      const s = this.dust[i], q = (i * D.vary) % 1; // each its own share of 0..1, the same every time
      s.visible = i < this.n && t >= 0;
      if (!s.visible) continue;
      const star = i % D.starEvery === 0, one = lerp(star ? D.starSize : D.size, star ? D.starMax : D.sizeMax, q) / s.texture.width;
      const x = points[2 * i] * fit, y = points[2 * i + 1] * fit, off = smooth(lerp(T.hold, D.late, q), 1, u);
      s.position.set(x * (1 + D.out * go) + D.sway * go * Math.sin(TAU * (q + u)), y - D.up * go * (1 + q) / 2);
      s.rotation = TAU * q + D.turn * u;
      s.scale.set((one * smooth(0, T.inS, t) * (1 + D.flash * bell(clamp01(t / D.flashS)))) * (1 - off / 2));
      s.alpha = (1 - off) * (1 - D.twinkle * (0.5 + 0.5 * Math.sin(TAU * (q + D.hz * t)))); // not-look: a sine from 0 to 1
    }
  }
}
