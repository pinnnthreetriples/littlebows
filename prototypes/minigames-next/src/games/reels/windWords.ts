// The words of «Завод»: gold titles in enamel (tools/make-words.py), thrown at the glass one after another; each tap makes the one that stands hop. «ПОЛНЫЙ ЗАВОД!» is thrown letter by letter
// (gears/letters.ts), stands till it has been read, and goes into the console's stone.
import type { Container, Sprite } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, ring, TAU } from "../../fx/curves";
import { Letters } from "./gears/letters";
import { spr } from "./parts";

const W = windLook.words, P = W.peak, R = W.lasts;
/** «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!», «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД» */
const SAYS = ["hint", "more", "go", "lasts"] as const;
export type Say = (typeof SAYS)[number];
interface One { box: Sprite; on: boolean; t: number; out: number; /** the letters over it leap into the stone: it is struck down */ flat: boolean }
/** a letter of the climax has struck its place, at (x, y) of the stage; all of them have; one is in the stone, the last one */
export interface PeakHost { letter: (x: number, y: number) => void; slam: (x: number, y: number) => void; stone: (last: boolean) => void }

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
  /** «ПОЛНЫЙ ЗАВОД!» */
  private readonly full: Letters;
  constructor(parent: Container, h: PeakHost) {
    this.full = new Letters(P.lines, (x, y) => h.letter(this.x + x * this.fit, this.peakY + y * this.fit), () => h.slam(this.x, this.peakY), h.stone);
    parent.addChild(this.full.under);
    for (const [, { box }] of this.list) {
      box.visible = false;
      parent.addChild(box);
    }
    parent.addChild(this.full.body, this.full.shine);
  }
  /** `y`: the middle of the watch, the climax stands there; `low`: the middle of what is left under it */
  place(x: number, y: number, low: number, fit: number): void {
    this.low = low;
    this.x = x;
    this.y = y;
    this.fit = fit;
  }
  // ---- the climax ----
  peak(): void {
    this.hush();
    this.full.pose(this.x, this.peakY, this.fit);
    this.full.say();
  }
  /** a finger at (x, y) of the stage */
  poke(x: number, y: number): void {
    this.full.poke((x - this.x) / this.fit, (y - this.peakY) / this.fit);
  }
  /** the letters go into the stone, at (x, y) of the stage; the ribbon under them is thrown down before them */
  sink(x: number, y: number): void {
    this.full.dive((x - this.x) / this.fit, (y - this.peakY) / this.fit);
    const o = this.all.get("lasts");
    if (!o?.on || o.out >= 0) return;
    o.out = 0;
    o.flat = true;
  }
  /** s from then till the last letter is in the stone */
  get sinks(): number {
    return this.full.dives;
  }
  /** the middle of the letters */
  private get peakY(): number {
    return this.y + P.y * this.fit;
  }

  // ---- the others ----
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
    let stood = false;
    for (const [, o] of this.list) {
      if (!o.on || o.out >= 0) continue;
      o.out = 0;
      stood = true;
    }
    this.full.break();
    return stood;
  }
  hop(k: number): void {
    this.hopT = 0;
    this.high = k;
  }
  step(dt: number): void {
    this.clock += dt;
    this.full.step(dt);
    this.hopT = Math.min(1, this.hopT + dt / W.hopS);
    for (let i = 0; i < this.list.length; i++) {
      const [k, o] = this.list[i], { box } = o;
      if (!o.on) continue;
      o.t += dt;
      if (o.out >= 0) o.out += dt;
      const u = clamp01(o.t / W.inS), X = W.struck, q = clamp01(o.out / (o.flat ? X.outS : W.outS));
      if (q >= 1 || o.t < 0) {
        o.on = q < 1;
        box.visible = false;
        continue;
      }
      const hit = o.t < W.inS ? 0 : ring(o.t - W.inS, 26, 9), beat = (k === "hint" ? W.beg : W.breath) * Math.sin(this.clock * W.hz * TAU); // not-look: how the glass rings
      // solid from its first frame to its last: it comes and goes by its size, straight, always under the clockwork
      const s = this.fit * lerp(W.from, 1, outBack(u, W.over)) * (1 + beat + this.high * bell(this.hopT)) * lerp(1, W.small, inCubic(q));
      const y = k === "lasts" ? this.y + this.fit * R.y : this.low;
      box.visible = true;
      if (o.flat) {
        // flat and wide at once, thrown down, gone
        const w = s / lerp(1, W.small, inCubic(q)), f = outCubic(q);
        box.position.set(this.x, y + this.fit * X.down * q);
        box.scale.set(w * lerp(1, X.wide, f) * (1 - inCubic(q)), w * lerp(1, X.flat, f) * (1 - inCubic(q)));
        continue;
      }
      box.position.set(this.x, y);
      box.scale.set(s * (1 + W.ring * hit), s * (1 - W.ring * hit));
    }
  }
}
