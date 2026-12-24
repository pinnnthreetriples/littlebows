// The words of «Завод»: gold titles in enamel (tools/make-words.py), thrown at the glass one after another; each tap makes the one that stands hop.
import type { Container, Sprite } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, ring, TAU } from "../../fx/curves";
import { spr } from "./parts";

const W = windLook.words, P = W.peak, R = W.lasts;
/** «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!», «ПОЛНЫЙ ЗАВОД!», «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД» */
const SAYS = ["hint", "more", "go", "peak", "lasts"] as const;
export type Say = (typeof SAYS)[number];
interface One { box: Sprite; on: boolean; t: number; out: number; /** the dial has run into it */ flat: boolean }

export class WindWords {
  private readonly list = SAYS.map((k): [Say, One] => [k, { box: spr(`rl_ww_${k}`), on: false, t: 0, out: -1, flat: false }]);
  private readonly all = new Map<Say, One>(this.list);
  private hopT = 1;
  /** how much bigger it grows in a hop */
  private high = 0;
  private clock = 0;
  private x = 0;
  private y = 0;
  private low = 0;
  private fit = 1;
  constructor(parent: Container) {
    for (const [, { box }] of this.list) {
      box.visible = false;
      parent.addChild(box);
    }
  }
  /** `y`: the middle of the watch, the climax stands there; `low`: the middle of what is left under it */
  place(x: number, y: number, low: number, fit: number): void {
    this.low = low;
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
    o.flat = false;
    this.hopT = 1;
  }
  /** true: a word stood there */
  hush(): boolean {
    return this.drop(false);
  }
  /** the clockwork goes: what called for a tap goes with it, the words of the climax stay till it strikes them */
  leave(): void {
    this.drop(true);
  }
  private drop(climax: boolean): boolean {
    let stood = false;
    for (const [k, o] of this.list) {
      if (!o.on || o.out >= 0 || (climax && (k === "peak" || k === "lasts"))) continue;
      o.out = 0;
      stood = true;
    }
    return stood;
  }
  /** the lower edge of the dial, on its way into the stone, is at `y`: what it has come to is struck away; `all`: it is in the stone */
  struck(y: number, all: boolean): void {
    for (const [k, o] of this.list) {
      if (!o.on || o.out >= 0 || (!all && y < this.at(k) - W.struck.near * this.fit)) continue;
      o.out = 0;
      o.flat = true;
    }
  }
  /** the middle of a word */
  private at(k: Say): number {
    return k === "peak" || k === "lasts" ? this.y + this.fit * (k === "peak" ? P : R).y : this.low;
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
      const peak = k === "peak", inS = peak ? P.inS : W.inS, u = clamp01(o.t / inS), X = W.struck, q = clamp01(o.out / (o.flat ? X.outS : W.outS));
      if (q >= 1 || o.t < 0) {
        o.on = q < 1;
        box.visible = false;
        continue;
      }
      const hit = o.t < inS ? 0 : ring(o.t - inS, 26, 9), beat = (peak ? P.beat : k === "hint" ? W.beg : W.breath) * Math.sin(this.clock * W.hz * TAU); // not-look: how the glass rings
      // solid from its first frame to its last: it comes and goes by its size, straight, always under the clockwork
      const s = this.fit * lerp(peak ? P.from : W.from, 1, outBack(u, W.over)) * (1 + beat + (peak ? 0 : this.high) * bell(this.hopT)) * lerp(1, W.small, inCubic(q));
      box.visible = true;
      if (o.flat) {
        // it is run over: flat and wide at once, thrown down before the dial, gone
        const w = s / lerp(1, W.small, inCubic(q)), f = outCubic(q);
        box.position.set(this.x, this.at(k) + this.fit * X.down * q);
        box.scale.set(w * lerp(1, X.wide, f) * (1 - inCubic(q)), w * lerp(1, X.flat, f) * (1 - inCubic(q)));
        continue;
      }
      box.position.set(this.x, this.at(k));
      box.scale.set(s * (1 + W.ring * hit), s * (1 - W.ring * hit));
    }
  }
}
