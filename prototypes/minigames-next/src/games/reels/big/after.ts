// After the big win: the reels are back, and the winners glow once more, one after another, as the stars leave for the wallet.
import { Container, type Sprite } from "pixi.js";
import { ONE } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, lerp, outCubic } from "../../../fx/curves";
import { type Emitter, fly } from "../../../fx/particles";
import { spr } from "../parts";
import type { Cell } from "../reel";

const A = bigLook.after;

export class After {
  /** the stage's own coordinates */
  readonly over = new Container({ label: "bigAfter" });
  private readonly bursts: Sprite[] = [];
  private readonly glows: Sprite[] = [];
  private cells: readonly Cell[] = [];
  private t = -1;
  constructor(private readonly sparks: Emitter) {
    for (let i = 0; i < A.most; i++) {
      const b = spr("rl_vd_burst"), g = spr("rl_glow");
      b.blendMode = g.blendMode = "add";
      b.tint = A.burst.tint;
      g.tint = A.glow.tint;
      this.bursts.push(b);
      this.glows.push(g);
    }
    this.over.addChild(...this.glows, ...this.bursts);
    this.over.visible = false;
  }
  start(cells: readonly Cell[]): void {
    this.rest();
    this.cells = cells;
    this.t = 0;
  }
  /** at once: the reels turn again */
  rest(): void {
    if (this.t >= 0) for (const c of this.cells) c.scale.set(ONE.x);
    this.t = -1;
    this.over.visible = false;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  step(dt: number): void {
    if (this.t < 0) return;
    const was = this.t - A.at;
    this.t += dt;
    const now = this.t - A.at, n = Math.min(A.most, this.cells.length);
    if (now < 0) return;
    this.over.visible = true;
    let live = false;
    for (let i = 0; i < A.most; i++) {
      const b = this.bursts[i], g = this.glows[i], late = i * A.lag, u = clamp01((now - late) / A.s);
      b.visible = g.visible = i < n && u > 0 && u < 1;
      if (i >= n || u >= 1) continue;
      live = true;
      if (u <= 0) continue;
      const c = this.cells[i], k = bell(outCubic(u));
      if (was <= late) fly(this.sparks, bigLook.streak, c.x, c.y, A.streaks);
      c.scale.set(ONE.x * (1 + A.grow * k));
      b.position.set(c.x, c.y);
      g.position.set(c.x, c.y);
      b.scale.set(A.burst.k * lerp(0.5, 1, k)); // not-look: from the half of its size
      b.rotation = A.burst.turn * u + i;
      b.alpha = A.burst.a * k;
      g.scale.set(A.glow.k * k);
      g.alpha = A.glow.a * k;
    }
    if (!live) this.rest();
  }
}
