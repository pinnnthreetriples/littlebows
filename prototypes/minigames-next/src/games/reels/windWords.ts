// The words of «Завод»: gold titles in enamel (tools/make-words.py) under the clockwork. What to do, «ЕЩЁ!» and «ДАВАЙ!» stand each in its capsule (windSign.ts), one after another; the ribbon about the row stands free. «ПОЛНЫЙ ЗАВОД!» is
// thrown letter by letter (gears/letters.ts), stands till it has been read, and goes into the console's stone.
import type { Container, Sprite } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { clamp01, inCubic, lerp, outBack, outCubic, ring, TAU } from "../../fx/curves";
import { Letters } from "./gears/letters";
import { spr } from "./parts";
import { type Signed, WindSign } from "./windSign";

const W = windLook.words, P = W.peak, R = W.lasts;
/** «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!» */
const SIGNS: readonly Signed[] = ["hint", "more", "go"];
/** the ribbon «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД»; `flat`: the letters over it leap into the stone: it is struck down */
interface Ribbon { box: Sprite; on: boolean; t: number; out: number; flat: boolean }
/** a letter of the climax has struck its place, at (x, y) of the stage; all of them have; one is in the stone, the last one; a capsule has struck its place, that hard */
export interface PeakHost { letter: (x: number, y: number) => void; slam: (x: number, y: number) => void; stone: (last: boolean) => void; board: (x: number, y: number, k: number) => void }

export class WindWords {
  private readonly signs: readonly WindSign[];
  private readonly lasts: Ribbon = { box: spr("rl_ww_lasts"), on: false, t: 0, out: -1, flat: false };
  private clock = 0;
  private x = 0;
  private y = 0;
  private low = 0;
  private fit = 1;
  /** the size of the capsules */
  private snug = 1;
  /** «ПОЛНЫЙ ЗАВОД!» */
  private readonly full: Letters;
  constructor(parent: Container, h: PeakHost) {
    this.full = new Letters(P.lines, (x, y) => h.letter(this.x + x * this.fit, this.peakY + y * this.fit), () => h.slam(this.x, this.peakY), h.stone);
    this.signs = SIGNS.map((k) => new WindSign(k, (hard) => h.board(this.x, this.low, hard)));
    this.lasts.box.visible = false;
    parent.addChild(this.full.under, ...this.signs.map((s) => s.body), this.lasts.box, this.full.body, this.full.shine, ...this.signs.map((s) => s.shine));
  }
  /** `y`: the middle of the watch, the climax stands there; `low`: the middle of what is left under it; how big a word is there, and a capsule */
  place(x: number, y: number, low: number, fit: number, snug: number): void {
    this.low = low;
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.snug = snug;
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
    const o = this.lasts;
    if (!o.on || o.out >= 0) return;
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
  /** What stood there goes first: two words never lie over one another. `wait`: it comes so much later */
  say(k: Signed, wait = 0): void {
    const stood = this.hush();
    this.signs[SIGNS.indexOf(k)].say(Math.max(wait, stood ? windLook.sign.out.s : 0), stood);
  }
  /** the ribbon about the row stands with the climax, `wait` s from now */
  row(wait: number): void {
    const o = this.lasts;
    o.t = -wait;
    o.on = true;
    o.out = -1;
    o.flat = false;
  }
  /** true: a word stood there */
  hush(): boolean {
    let stood = false;
    for (const s of this.signs) {
      if (!s.stays) continue;
      s.leave();
      stood = true;
    }
    if (this.lasts.on && this.lasts.out < 0) this.lasts.out = 0;
    this.full.break();
    return stood;
  }
  /** a tap knocks what stands there: `k` how much bigger the word gets, `h` how hard, `x`: where the finger is */
  hop(k: number, h: number, x: number): void {
    for (const s of this.signs) if (s.stays) s.knock(h, x - this.x, k);
  }
  step(dt: number): void {
    this.clock += dt;
    this.full.step(dt);
    const wave = Math.sin(this.clock * W.hz * TAU);
    for (let i = 0; i < this.signs.length; i++) this.signs[i].step(dt, this.x, this.low, this.snug, (i ? W.breath : W.beg) * wave);
    if (this.lasts.on) this.ribbon(dt, W.breath * wave);
  }
  private ribbon(dt: number, beat: number): void {
    const o = this.lasts, { box } = o;
    o.t += dt;
    if (o.out >= 0) o.out += dt;
    const u = clamp01(o.t / W.inS), X = W.struck, q = clamp01(o.out / (o.flat ? X.outS : W.outS));
    if (q >= 1 || o.t < 0) {
      o.on = q < 1;
      box.visible = false;
      return;
    }
    const hit = o.t < W.inS ? 0 : ring(o.t - W.inS, 26, 9); // not-look: how the glass rings
    // solid from its first frame to its last: it comes and goes by its size, straight, always under the clockwork
    const s = this.fit * lerp(W.from, 1, outBack(u, W.over)) * (1 + beat) * lerp(1, W.small, inCubic(q)), y = this.y + this.fit * R.y;
    box.visible = true;
    if (o.flat) {
      // flat and wide at once, thrown down, gone
      const w = s / lerp(1, W.small, inCubic(q)), f = outCubic(q);
      box.position.set(this.x, y + this.fit * X.down * q);
      box.scale.set(w * lerp(1, X.wide, f) * (1 - inCubic(q)), w * lerp(1, X.flat, f) * (1 - inCubic(q)));
      return;
    }
    box.position.set(this.x, y);
    box.scale.set(s * (1 + W.ring * hit), s * (1 - W.ring * hit));
  }
}
