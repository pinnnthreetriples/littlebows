// Where a loose gear has met an edge of the stage: the edge gives a little, a dent of light that lies along it, white-hot at first, runs out to both
// sides and is gone in a blink; a few sparks fly back from it. A few of the dents are made ahead and used in turn.
import { Container, type Sprite } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { clamp01, lerp, mixTint, outCubic } from "../../../fx/curves";
import { type Emitter, scaled } from "../../../fx/particles";
import { spr } from "../parts";

const D = gearsLook.dent, P = D.spark, K = gearsLook.colors;
interface Dent { box: Container; glow: Sprite; line: Sprite; t: number; k: number }

export class Dents extends Container {
  private readonly all: Dent[] = [];
  private at = 0;
  constructor() {
    super({ label: "dents" });
    for (let i = 0; i < D.n; i++) {
      const o: Dent = { box: new Container(), glow: spr("rl_glow"), line: spr("rl_glow"), t: -1, k: 1 };
      for (const s of [o.glow, o.line]) s.blendMode = "add";
      o.box.addChild(o.glow, o.line);
      o.box.visible = false;
      this.all.push(o);
      this.addChild(o.box);
    }
  }
  /** `x`, `y`: where; `nx`, `ny`: which way the edge pushes; `k`: how hard, 0..1 */
  hit(x: number, y: number, nx: number, ny: number, k: number): void {
    const o = this.all[this.at++ % this.all.length];
    o.t = 0;
    o.k = k;
    o.box.position.set(x + nx * D.inset, y + ny * D.inset);
    // it lies along the edge
    o.box.rotation = Math.atan2(nx, -ny);
    o.box.visible = true;
    this.draw(o);
  }
  clear(): void {
    for (const o of this.all) {
      o.t = -1;
      o.box.visible = false;
    }
  }
  step(dt: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i];
      if (o.t < 0) continue;
      o.t += dt;
      this.draw(o);
      if (o.t < D.s) continue;
      o.t = -1;
      o.box.visible = false;
    }
  }
  private draw(o: Dent): void {
    const u = clamp01(o.t / D.s), run = outCubic(u), a = (1 - u) * (1 - u);
    o.glow.scale.set(lerp(D.glow.wide[0], D.glow.wide[1], run) * o.k, D.glow.high * (1 - u / 2) * o.k);
    o.glow.alpha = D.glow.a * a;
    o.glow.tint = mixTint(K.warm, D.tint, run);
    o.line.scale.set(lerp(D.line.wide[0], D.line.wide[1], run) * o.k, D.line.high * (1 - u));
    o.line.alpha = a;
  }
}

/** sparks fly back from an edge at `x`, `y` that pushes along `nx`, `ny` */
export function throwSparks(e: Emitter, x: number, y: number, nx: number, ny: number, n: number, k: number): void {
  const way = Math.atan2(ny, nx);
  for (let i = 0, all = scaled(n); i < all; i++) {
    const a = way + lerp(-P.fan, P.fan, Math.random()), v = lerp(P.v[0], P.v[1], Math.random()) * k;
    e.add({ art: "rl_fm_streak", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: P.g, drag: P.drag, size: lerp(P.size[0], P.size[1], Math.random()), life: lerp(P.life[0], P.life[1], Math.random()), fade: P.fade, align: true });
  }
}
