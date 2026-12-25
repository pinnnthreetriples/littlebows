// The blows of «Лови шестерёнки» and «Завод»: a painted burst, a hoop that runs out, a soft light under them. A few of them made ahead and used
// in turn, and the handfuls that fly out of a blow: lights with tails, small gears, screws.
import type { Sprite } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { clamp01, lerp, outCubic, TAU } from "../../../fx/curves";
import { Flickers } from "../../../fx/flicker";
import { type Emitter, fly, scaled } from "../../../fx/particles";
import { blink } from "../parts";

const B = gearsLook.blow, S = gearsLook.small, V = gearsLook.screw, W = reelsLook.stage.w;
interface One { burst: Sprite; hoop: Sprite; glow: Sprite; t: number; k: number; wide: number; quick: number; soft: number }

export class Blows extends Flickers {
  private readonly all: One[] = [];
  private at = 0;
  constructor(n: number = B.n) {
    super({ label: "blows" });
    for (let i = 0; i < n; i++) {
      const o: One = { burst: blink("rl_vd_burst"), hoop: blink("rl_bw_hoop"), glow: blink("rl_glow"), t: -1, k: 1, wide: 1, quick: 2, soft: 1 };
      o.glow.tint = gearsLook.colors.gold;
      o.hoop.tint = gearsLook.colors.warm;
      for (const s of [o.glow, o.burst, o.hoop]) s.blendMode = "add";
      this.out(o);
      this.all.push(o);
      this.addChild(o.glow, o.burst, o.hoop);
    }
  }
  /** the colour of the bursts */
  tone(tint: number): void {
    for (const o of this.all) o.burst.tint = tint;
  }
  private out(o: One): void {
    o.t = -1;
    o.glow.visible = o.burst.visible = o.hoop.visible = false;
  }
  /** `k`: how big the burst; `wide`: how far the hoop runs (0: none); `quick`: how soon its light is out; `soft`: how much of the light under it */
  hit(x: number, y: number, k: number, wide: number, quick = 2, soft = 1): void {
    const o = this.all[this.at++ % this.all.length];
    o.t = 0;
    o.k = k;
    o.wide = wide;
    o.quick = quick;
    o.soft = soft;
    for (const s of [o.glow, o.burst, o.hoop]) s.position.set(x, y);
    o.glow.visible = o.burst.visible = true;
    this.draw(o);
  }
  /** one of them still burns */
  get burning(): boolean {
    for (let i = 0; i < this.all.length; i++) if (this.all[i].t >= 0) return true;
    return false;
  }
  clear(): void {
    for (const o of this.all) this.out(o);
  }
  step(dt: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const o = this.all[i];
      if (o.t < 0) continue;
      o.t += dt;
      this.draw(o);
      if (o.t >= B.s) this.out(o);
    }
  }
  private draw(o: One): void {
    const u = clamp01(o.t / B.s), h = clamp01(o.t / B.hoopS), out = Math.pow(1 - u, o.quick);
    o.burst.scale.set(o.k * lerp(B.from, 1, outCubic(u * 2)));
    o.burst.rotation = B.turn * u;
    o.burst.alpha = out;
    o.glow.scale.set(o.k * B.glow * lerp(0.5, 1, u));
    o.glow.alpha = B.glowA * o.soft * out;
    o.hoop.visible = o.wide > 0 && h < 1;
    o.hoop.scale.set(lerp(B.hoopFrom, 1, outCubic(h)) * o.wide);
    o.hoop.alpha = B.hoopA * (1 - h) * (1 - h);
  }
}

/** small gears and stars, as if something had come apart */
export function throwBits(e: Emitter, x: number, y: number, n: number, k = 1, spread = Math.PI): void {
  for (let i = 0, all = scaled(n); i < all; i++) {
    const a = -Math.PI / 2 + lerp(-spread, spread, Math.random()), v = lerp(S.v, S.vMax, Math.random()) * k;
    e.add({ art: S.arts[i % S.arts.length] as ArtName, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: S.g, drag: S.drag, vr: lerp(-S.spin, S.spin, Math.random()), size: lerp(S.size, S.sizeMax, Math.random()), life: S.life * lerp(0.6, 1, Math.random()), fade: S.fade }); // not-look: as above
  }
}
/** two fountains of small gears and stars, from the left and the right of the stage; `thin`: words are on their way in between, they stay at the edges */
export function throwFounts(e: Emitter, y: number, thin = false): void {
  const F = gearsLook.last.fount, lean = thin ? 0 : F.lean, spread = thin ? F.thin.spread : F.spread;
  for (let i = 0, all = scaled(thin ? F.thin.n : F.n) * 2; i < all; i++) {
    const side = i % 2 ? 1 : -1, a = -Math.PI / 2 - side * lean + lerp(-spread, spread, Math.random()), v = lerp(F.v, F.vMax, Math.random());
    e.add({ art: S.arts[(i >> 1) % S.arts.length] as ArtName, x: W / 2 + side * (W / 2 - F.x), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, vr: lerp(-S.spin, S.spin, Math.random()), size: lerp(F.size, F.sizeMax, Math.random()), life: F.life * lerp(0.6, 1, Math.random()), fade: F.fade }); // not-look: they do not go out all at once
  }
}
/** the screws of what has come apart */
export function throwScrews(e: Emitter, x: number, y: number, n: number, k = 1): void {
  for (let i = 0, all = scaled(n); i < all; i++) {
    const a = -Math.PI / 2 + lerp(-V.fan, V.fan, Math.random()), v = lerp(V.v, V.vMax, Math.random()) * k;
    e.add({ art: "rl_pt_screw", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: V.g, drag: V.drag, vr: lerp(-V.spin, V.spin, Math.random()), size: lerp(V.size, V.sizeMax, Math.random()), life: V.life * lerp(0.6, 1, Math.random()), fade: V.fade }); // not-look: they do not go out all at once
  }
}
export const throwLights = (e: Emitter, x: number, y: number, n: number): void => fly(e, gearsLook.streak, x, y, n);
/** lights drawn in to a place: something is about to happen there */
export function drawIn(e: Emitter, x: number, y: number): void {
  const D = gearsLook.start.charge;
  for (let i = 0, n = scaled(D.n); i < n; i++) {
    const a = Math.random() * TAU, r = D.r * lerp(D.near, 1, Math.random()), v = r / D.life;
    e.add({ art: "rl_fm_streak", x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: lerp(D.size, D.sizeMax, Math.random()), life: D.life, fade: D.fade, align: true });
  }
}
