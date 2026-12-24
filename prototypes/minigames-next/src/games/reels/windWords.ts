// The words of «Завод»: gold titles in enamel (tools/make-words.py), thrown at the glass one after another; each tap makes the one that stands hop.
import type { Container, Sprite } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { bell, clamp01, inCubic, lerp, outBack, ring, TAU } from "../../fx/curves";
import { spr } from "./parts";

const W = windLook.words, P = W.peak, R = W.lasts;
/** «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!», «ПОЛНЫЙ ЗАВОД!», «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД» */
const SAYS = ["hint", "more", "go", "peak", "lasts"] as const;
export type Say = (typeof SAYS)[number];
interface One { box: Sprite; on: boolean; t: number; out: number }

export class WindWords {
  private readonly list = SAYS.map((k): [Say, One] => [k, { box: spr(`rl_ww_${k}`), on: false, t: 0, out: -1 }]);
  private readonly all = new Map<Say, One>(this.list);
  private hopT = 1;
  /** how much bigger it grows in a hop */
  private high = 0;
  private clock = 0;
  private x = 0;
  private y = 0;
  private fit = 1;
  constructor(parent: Container) {
    for (const [, { box }] of this.list) {
      box.visible = false;
      parent.addChild(box);
    }
  }
  place(x: number, y: number, fit: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
  }
  /** what stood there goes; the ribbon about the row stands with the climax; `wait`: it comes so much later */
  say(k: Say, wait = 0): void {
    const o = this.all.get(k);
    if (!o) return;
    const stood = k !== "lasts" && this.hush();
    // what stood there goes first: two words never lie over one another
    o.t = -Math.max(wait, stood ? W.outS : 0);
    o.on = true;
    o.out = -1;
    this.hopT = 1;
  }
  /** true: a word stood there */
  hush(): boolean {
    let stood = false;
    for (const [, o] of this.list) {
      if (!o.on || o.out >= 0) continue;
      o.out = 0;
      stood = true;
    }
    return stood;
  }
  hop(k: number): void {
    this.hopT = 0;
    this.high = k;
  }
  step(dt: number): void {
    this.clock += dt;
    this.hopT = Math.min(1, this.hopT + dt / W.hopS);
    for (let i = 0; i < this.list.length; i++) {
      const [k, o] = this.list[i], { box } = o;
      if (!o.on) continue;
      o.t += dt;
      if (o.out >= 0) o.out += dt;
      const peak = k === "peak", inS = peak ? P.inS : W.inS, u = clamp01(o.t / inS), q = clamp01(o.out / W.outS);
      if (q >= 1 || o.t < 0) {
        o.on = q < 1;
        box.visible = false;
        continue;
      }
      const hit = o.t < inS ? 0 : ring(o.t - inS, 26, 9), beat = (peak ? P.beat : W.breath) * Math.sin(this.clock * W.hz * TAU); // not-look: how the glass rings
      // solid from its first frame to its last: it comes and goes by its size, straight, always under the clockwork
      const s = this.fit * lerp(peak ? P.from : W.from, 1, outBack(u, W.over)) * (1 + beat + (peak ? 0 : this.high) * bell(this.hopT)) * lerp(1, W.small, inCubic(q));
      box.visible = true;
      box.position.set(this.x, this.y + this.fit * (peak ? P.y : k === "lasts" ? R.y : W.y));
      box.scale.set(s * (1 + W.ring * hit), s * (1 - W.ring * hit));
    }
  }
}
