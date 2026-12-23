// The words of «Завод»: bare letters with no plate under them, edged in dark honey, thrown at the glass one after another; each tap makes the one that stands hop.
import { Container } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { bell, clamp01, inCubic, lerp, outBack, ring, TAU } from "../../fx/curves";
import { word } from "./parts";

const W = windLook.words, P = W.peak, R = W.lasts;
export type Say = "hint" | "more" | "go" | "peak" | "lasts";
interface One { box: Container; on: boolean; t: number; out: number }

export class WindWords {
  private readonly all = new Map<Say, One>();
  private readonly list: [Say, One][] = [];
  private hopT = 1;
  /** how much bigger it grows in a hop */
  private high = 0;
  private clock = 0;
  private x = 0;
  private y = 0;
  private fit = 1;
  constructor(private readonly parent: Container) {}
  /** `text` on a line, or on two if it is of two words or has a dash (which does not end a line) */
  make(k: Say, text: string): void {
    const box = new Container({ label: `wind:${k}` }), L = k === "peak" ? P : k === "lasts" ? R : W, cut = text.lastIndexOf(" ", k === "lasts" ? text.length * 0.6 : text.length); // not-look: a long one is broken near its middle
    const lines = cut < 0 ? [text] : [text.slice(0, cut).replace(/\s*—$/, ""), text.slice(cut + 1)], high = L.line;
    lines.forEach((line, i) => {
      const w = word(line, "big", 0, L.k, W.ink);
      w.scale.set(Math.min(L.k, L.w / w.wide));
      w.y = (i - (lines.length - 1) / 2) * high;
      box.addChild(w);
    });
    box.visible = false;
    this.parent.addChild(box);
    const one = { box, on: false, t: 0, out: -1 };
    this.all.set(k, one);
    this.list.push([k, one]);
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
