// The won stars on their way to the wallet: a few pooled sprites on bowed paths, each a function of the time since the start.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { clamp01, lerp, smooth } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { burst, spr } from "./parts";

const F = reelsLook.flock;

export class Flock extends Container {
  private readonly stars: { s: Sprite; x: number; bow: number; home: boolean }[] = [];
  private t = 0;
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private first: (() => void) | null = null;
  constructor(private readonly sparks: Emitter) {
    super({ label: "flock" });
    this.eventMode = "none";
    for (let i = 0; i < F.n; i++) {
      const s = spr("rl_star");
      this.stars.push({ s, x: 0, bow: 0, home: true });
      this.addChild(s);
    }
    this.visible = false;
  }
  /** `first`: called when the first of them has come */
  fly(x: number, y: number, toX: number, toY: number, first: () => void): void {
    this.first?.();
    this.first = first;
    this.from.x = x;
    this.from.y = y;
    this.to.x = toX;
    this.to.y = toY;
    this.t = 0;
    this.visible = true;
    this.stars.forEach((o, i) => {
      o.x = (Math.random() - 0.5) * 2 * F.spread;
      o.bow = (i % 2 ? 1 : -1) * F.bow * Math.random();
      o.home = false;
    });
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    let going = false;
    for (let i = 0; i < this.stars.length; i++) {
      const o = this.stars[i], u = clamp01((this.t - i * F.lag) / F.s);
      o.s.visible = u > 0 && u < 1;
      if (u < 1) going = true;
      else if (!o.home) {
        o.home = true;
        burst(this.sparks, this.to.x, this.to.y, F.sparks);
        this.first?.();
        this.first = null;
      }
      if (!o.s.visible) continue;
      const e = smooth(0, 1, u), bow = Math.sin(e * Math.PI) * o.bow;
      o.s.position.set(lerp(this.from.x + o.x, this.to.x, e) + bow, lerp(this.from.y, this.to.y, e * e));
      o.s.scale.set(F.k * lerp(1, F.end, e));
      o.s.rotation = F.turn * e;
    }
    this.visible = going;
  }
}
