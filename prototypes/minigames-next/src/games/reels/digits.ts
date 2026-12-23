// Numbers on rolling drums. A digit half way over the edge of its window is cut by moving the edge of its own quad and of its picture
// (no mask): all the digits of a place are one small mesh, its vertices written in place, drawn in one batch with the pictures round it.
import { Mesh, MeshGeometry } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { part } from "./parts";

const D = reelsLook.digit, CORNERS = 8, SIDES = [0, 1, 2, 0, 2, 3]; // not-look: numbers of one quad's four corners; its two triangles
const DIGITS = 10;

export class Digits extends Mesh {
  private n = 0;
  private pos: Float32Array;
  private uv: Float32Array;
  private readonly glyphs: number;
  /** `box`: how wide the box of a digit is in its picture, if not as ever */
  constructor(art: ArtName, private readonly most: number, private readonly box: number = D.w) {
    const idx = new Uint32Array(most * SIDES.length);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(i / SIDES.length) * 4 + SIDES[i % SIDES.length];
    const geometry = new MeshGeometry({ positions: new Float32Array(most * CORNERS), uvs: new Float32Array(most * CORNERS), indices: idx });
    geometry.batchMode = "batch";
    const texture = part(art);
    super({ geometry, texture, label: "digits" });
    this.glyphs = Math.round(texture.orig.width / box);
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  begin(): void {
    this.n = 0;
  }
  /** One digit (or a sign after 9) with its middle at (x, y); only what lies between `from` and `to` is seen. */
  put(glyph: number, x: number, y: number, kx: number, ky: number, from: number, to: number): void {
    const h = D.h * ky, top = y - h / 2, a = Math.max(top, from), b = Math.min(top + h, to);
    if (b <= a || this.n >= this.most) return;
    const w = (this.box * kx) / 2, p = this.pos, t = this.uv, o = this.n++ * CORNERS;
    const u0 = glyph / this.glyphs, u1 = (glyph + 1) / this.glyphs, v0 = (a - top) / h, v1 = (b - top) / h;
    p[o] = x - w; p[o + 1] = a; p[o + 2] = x + w; p[o + 3] = a;
    p[o + 4] = x + w; p[o + 4 + 1] = b; p[o + 4 + 2] = x - w; p[o + 4 + 3] = b;
    t[o] = u0; t[o + 1] = v0; t[o + 2] = u1; t[o + 3] = v0;
    t[o + 4] = u1; t[o + 4 + 1] = v1; t[o + 4 + 2] = u0; t[o + 4 + 3] = v1;
  }
  end(): void {
    this.pos.fill(0, this.n * CORNERS);
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** The places of a number that is painted digit by digit, from its last digit to its first: each is as wide as its digit. A number that runs
 * changes them many times a second, so they follow softly and it does not shake. */
export class Places {
  /** the middle of each place, so far left of the number's right edge */
  readonly x: number[] = [];
  private readonly w: number[] = [];
  constructor(private readonly k: number, private readonly gap: number) {}
  clear(): void {
    this.w.fill(0);
  }
  /** `shown`: the digits from the right, under 0: none; `near`: how much of the way to their widths they go now. How wide it all is, with a gap at its end. */
  step(shown: readonly number[], near: number): number {
    let all = 0;
    for (let i = 0; i < shown.length; i++) {
      if (shown[i] < 0) {
        this.w[i] = 0;
        continue;
      }
      const to = D.wide[shown[i]] * this.k, was = this.w[i], w = was > 0 ? was + (to - was) * near : to;
      this.w[i] = w;
      this.x[i] = all + w / 2;
      all += w + this.gap;
    }
    return all;
  }
}

/** A number on its way to another: `v` is what the drums show now (12.4: the 2 is 0.4 of its way to the 3). */
export class Roll {
  v = 0;
  private from = 0;
  private to = 0;
  private t = 0;
  private s = 0;
  private ease: (u: number) => number = (u) => u;
  private done: (() => void) | null = null;
  get goal(): number {
    return this.to;
  }
  /** how much of its time has gone, 0..1 */
  get share(): number {
    return this.s > 0 ? Math.min(1, this.t / this.s) : 1;
  }
  get moving(): boolean {
    return this.s > 0;
  }
  set(v: number): void {
    this.v = this.from = this.to = v;
    this.s = 0;
  }
  go(v: number, s: number, ease: (u: number) => number): Promise<void> {
    this.from = this.v;
    this.to = v;
    this.t = 0;
    this.s = s;
    this.ease = ease;
    return new Promise((done) => (this.done = done));
  }
  /** at its end now */
  hurry(): void {
    this.t = this.s;
  }
  step(dt: number): void {
    this.t += dt;
    const over = this.t >= this.s;
    this.v = over ? this.to : this.from + (this.to - this.from) * this.ease(this.t / this.s);
    if (!over) return;
    this.s = 0;
    const done = this.done;
    this.done = null;
    done?.();
  }
}

/** The digit on place `i` from the right and how far it has turned to the next one; written into `out` (nothing made per frame). */
export function digitAt(v: number, i: number, out: { d: number; f: number; whole: number }): void {
  const eps = 1e-6; // not-look: floating point
  let whole = Math.floor(v + eps), f = Math.max(0, v - whole), d = whole % DIGITS;
  for (let k = 0; k < i; k++) {
    f = d === DIGITS - 1 ? f : 0;
    whole = Math.floor(whole / DIGITS);
    d = whole % DIGITS;
  }
  out.d = d;
  out.f = f;
  out.whole = whole;
}
/** How many digits a sum has. */
export function long(v: number): number {
  let n = 1;
  for (let x = Math.floor(v); x >= DIGITS; x = Math.floor(x / DIGITS)) n++;
  return n;
}
