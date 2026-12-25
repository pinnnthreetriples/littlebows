// Words and numbers in the gold lettering of the scene (art/rl_abc.png, design/parts/reelsAbc.ts): all the letters of a line are one small mesh over one
// picture, written in place, so a sum that runs is no new picture and no new object. The word and the number beside it are the same letters.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { abcLook } from "../../design/parts/reelsAbc";
import { ease } from "../../design/tokens";
import type { Acts } from "./acts";
import { long } from "./digits";
import { part } from "./parts";
import { type Held, ticket } from "./till";

const A = abcLook, G = A.glyphs, CORNERS = 8, SIDES = [0, 1, 2, 0, 2, 3], TEN = 10; // not-look: numbers of one quad's four corners; its two triangles
const DIGITS = Array.from({ length: TEN }, (_, i) => G[String(i)]);

export class Lettering extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private n = 0;
  /** how wide the line is, units; how wide it is up to its number */
  wide = 0;
  private words = 0;
  private after = 0;
  /** `most`: letters */
  constructor(private readonly most: number) {
    const idx = new Uint32Array(most * SIDES.length);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(i / SIDES.length) * 4 + SIDES[i % SIDES.length];
    const geometry = new MeshGeometry({ positions: new Float32Array(most * CORNERS), uvs: new Float32Array(most * CORNERS), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_abc"), label: "lettering" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  /** a letter whose room begins at `x`; where the next one's does */
  private put(g: (typeof G)[string], x: number): number {
    if (this.n >= this.most) return x;
    const [gx, gy, box, room] = g, left = x - (box - room) / 2, { width: w, height: h } = this.texture.orig, { pos: p, uv: t } = this, o = this.n++ * CORNERS;
    p[o] = p[o + 4 + 2] = left;
    p[o + 2] = p[o + 4] = left + box;
    p[o + 1] = p[o + 3] = -A.mid;
    p[o + 4 + 1] = p[o + 4 + 3] = A.h - A.mid;
    t[o] = t[o + 4 + 2] = gx / w;
    t[o + 2] = t[o + 4] = (gx + box) / w;
    t[o + 1] = t[o + 3] = gy / h;
    t[o + 4 + 1] = t[o + 4 + 3] = (gy + A.h) / h;
    return x + room;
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
  /** `v` after the words, and what is said after it */
  number(v: number, tail = ""): void {
    let x = this.after + (this.words ? A.space : 0);
    this.n = this.words;
    for (let i = long(v) - 1; i >= 0; i--) {
      x = this.put(DIGITS[Math.floor(v / TEN ** i) % TEN], x);
    }
    if (tail) x += A.after;
    for (const c of tail) x = this.put(G[c] ?? this.lack(c), x);
    this.end(x);
  }
  /** the line's middle stands at 0 */
  private end(x: number): void {
    this.wide = x;
    this.pivot.x = this.wide / 2;
    this.pos.fill(0, this.n * CORNERS);
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

/** words, a number of attempts after them, and the app's ticket or what is said after the number: their middle at 0 */
export class Tries extends Container implements Held {
  /** it is what leaps: the line itself has the size that fits its room */
  readonly body = new Container();
  private readonly letters: Lettering;
  /** its ticket, if it has one */
  readonly mark: Sprite | null;
  /** units */
  wide = 0;
  /** `tails`: what may be said after the number, in place of the ticket */
  constructor(words: string, private readonly k: number, private readonly room: number, tails: readonly string[] = []) {
    super({ label: "tries" });
    this.letters = new Lettering(words.length + A.ticket.digits + Math.max(0, ...tails.map((t) => t.length)));
    this.letters.text(words);
    this.mark = tails.length ? null : ticket(A.ticket.px, 0, A.ticket.k / k);
    this.body.addChild(this.letters);
    if (this.mark) this.body.addChild(this.mark);
    this.addChild(this.body);
  }
  /** its ticket leaps: from so much bigger back to its size */
  leap(acts: Acts, k: number, duration: number): void {
    const own = A.ticket.k / this.k;
    if (this.mark) acts.fromTo(this.mark.scale, { x: own * k, y: own * k }, { x: own, y: own, duration, ease: ease.popStrong, overwrite: true });
  }
  set(v: number, tail = ""): void {
    const T = A.ticket;
    this.letters.number(v, tail);
    // the clear air round the ticket in its picture is not its width
    const ticket = this.mark ? T.gap + (T.wide * T.k) / this.k : 0, all = this.letters.wide + ticket, k = Math.min(this.k, this.room / all);
    this.letters.x = -ticket / 2;
    this.mark?.position.set((all - ticket + T.gap) / 2, T.y);
    this.scale.set(k);
    this.wide = all * k;
  }
}
