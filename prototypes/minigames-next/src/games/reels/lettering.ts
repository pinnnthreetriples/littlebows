// Words and numbers in the gold lettering of the scene (art/rl_abc.png, design/parts/reelsAbc.ts): all the letters of a line are one small mesh over one
// picture, written in place, so a sum that runs is no new picture and no new object. The word and the number beside it are the same letters.
import { Container, Mesh, MeshGeometry } from "pixi.js";
import { abcLook } from "../../design/parts/reelsAbc";
import { winLook } from "../../design/parts/reelsWin";
import { long } from "./digits";
import { part } from "./parts";
import { star } from "./price";

const A = abcLook, G = A.glyphs, CORNERS = 8, SIDES = [0, 1, 2, 0, 2, 3], TEN = 10; // not-look: numbers of one quad's four corners; its two triangles
const DIGITS = Array.from({ length: TEN }, (_, i) => G[String(i)]);
/** every digit has the place of the widest: a sum that runs does not shake its line */
const EDGE = A.edge;
const PLACE = Math.max(...DIGITS.map((g) => g[3]));

export class Lettering extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private n = 0;
  /** how wide the line is, units; how wide it is up to its number */
  wide = 0;
  private words = 0;
  private after = 0;
  /** `most`: letters; `bold`: its dark edge is wider, for a light ground */
  constructor(private readonly most: number, private readonly bold = false) {
    const all = most * (bold ? EDGE.length + 1 : 1), idx = new Uint32Array(all * SIDES.length);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(i / SIDES.length) * 4 + SIDES[i % SIDES.length];
    const geometry = new MeshGeometry({ positions: new Float32Array(all * CORNERS), uvs: new Float32Array(all * CORNERS), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_abc"), label: "lettering" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  /** a letter with its left edge at `x`; where the next one begins */
  private put(g: (typeof G)[string], x: number): number {
    if (this.n >= this.most) return x;
    const left = x - (g[2] - g[3]) / 2, i = this.n++;
    // the same letter pushed a little to every side lies under all the others: only its dark enamel looks out
    if (this.bold) for (let e = 0; e < EDGE.length; e++) this.quad(g, i + e * this.most, left + EDGE[e][0], EDGE[e][1]);
    this.quad(g, i + (this.bold ? EDGE.length * this.most : 0), left, 0);
    return x + g[3] + A.gap;
  }
  private quad(g: (typeof G)[string], at: number, left: number, down: number): void {
    const [gx, gy, box] = g, { width: w, height: h } = this.texture.orig, { pos: p, uv: t } = this, o = at * CORNERS;
    p[o] = p[o + 4 + 2] = left;
    p[o + 2] = p[o + 4] = left + box;
    p[o + 1] = p[o + 3] = down - A.mid;
    p[o + 4 + 1] = p[o + 4 + 3] = down + A.h - A.mid;
    t[o] = t[o + 4 + 2] = gx / w;
    t[o + 2] = t[o + 4] = (gx + box) / w;
    t[o + 1] = t[o + 3] = gy / h;
    t[o + 4 + 1] = t[o + 4 + 3] = (gy + A.h) / h;
  }
  /** The words, or a number's sign; a number may be written after them. */
  text(s: string): void {
    let x = 0;
    this.n = 0;
    for (const c of s) x = c === " " ? x + A.space : this.put(G[c] ?? this.lack(c), x);
    this.words = this.n;
    this.after = x;
    this.end(x);
  }
  private lack(c: string): never {
    throw new Error(`no letter «${c}» in rl_abc (design/parts/reelsAbc.ts)`);
  }
  /** `v` after the words */
  number(v: number): void {
    let x = this.after + (this.words ? A.space : 0);
    this.n = this.words;
    for (let i = long(v) - 1; i >= 0; i--) {
      const g = DIGITS[Math.floor(v / TEN ** i) % TEN];
      this.put(g, x + (PLACE - g[3]) / 2);
      x += PLACE + A.gap;
    }
    this.end(x);
  }
  /** the line's middle stands at 0 */
  private end(x: number): void {
    this.wide = Math.max(0, x - A.gap);
    this.pivot.x = this.wide / 2;
    for (let from = 0; from < this.pos.length; from += this.most * CORNERS) this.pos.fill(0, from + this.n * CORNERS, from + this.most * CORNERS);
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

/** words, a sum in stars after them, a star: their middle at 0 */
export class Money extends Container {
  /** it is what leaps: the line itself has the size that fits its room */
  readonly body = new Container();
  private readonly letters: Lettering;
  private readonly star = star(winLook.pour.star, 0, A.star.k);
  constructor(words: string, private readonly k: number, private readonly room: number) {
    super({ label: "money" });
    this.letters = new Lettering(words.length + A.star.digits);
    this.letters.text(words);
    this.body.addChild(this.letters, this.star);
    this.addChild(this.body);
  }
  set(v: number): void {
    this.letters.number(v);
    const w = this.letters.wide, star = A.star.gap + this.star.width, all = w + star;
    this.letters.x = -star / 2;
    this.star.x = (all - this.star.width) / 2;
    this.scale.set(Math.min(this.k, this.room / all));
  }
}
