// A title of a big win: painted words, each thrown in from the player's side. A word strikes, rings, floats before a light of its own shape
// with a gleam running over its letters, swells and trembles as the next step comes near, and breaks into pieces under it. The light and the pieces are meshes of the same picture: no mask, nothing made in a frame.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { type BigWord, bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, lerp, smooth } from "../../../fx/curves";
import { part, spr } from "../parts";

const T = bigLook.title, S = T.sheen, X = T.shards, H = T.halo, HIT = bigLook.course.hit;

/** a slanted window through which a brighter copy of the picture is seen */
export class Sheen extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(t: Texture, private readonly w: number, private readonly lean: number = S.lean) {
    const geometry = new MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }); // not-look: a quad's corners
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "sheen" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.blendMode = "add";
    this.eventMode = "none";
  }
  /** `u`: how far it has crossed the picture, 0..1 */
  lay(u: number): void {
    const { orig } = this.texture, { width: w, height: h } = orig, x = lerp(-this.w - this.lean, w, u), { pos, uv } = this;
    for (let i = 0; i < 4; i++) {
      const low = i > 1, right = i === 1 || i === 2, px = Math.max(0, Math.min(w, x + (low ? 0 : this.lean) + (right ? this.w : 0)));
      pos[2 * i] = px - w / 2;
      pos[2 * i + 1] = low ? h / 2 : -h / 2;
      uv[2 * i] = px / w;
      uv[2 * i + 1] = low ? 1 : 0;
    }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

/** the picture in pieces: triangles that fly apart, each turning about its own middle */
class Shards extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly rest: Float32Array;
  /** of each piece: its middle, its speed, its turn, how near it comes */
  private readonly way: Float32Array;
  private readonly n: number;
  constructor(t: Texture, private readonly nx: number, private readonly ny: number) {
    const n = nx * ny * 2, pos = new Float32Array(n * 3 * 2), idx = new Uint32Array(n * 3); // not-look: three corners a piece
    for (let i = 0; i < idx.length; i++) idx[i] = i;
    const geometry = new MeshGeometry({ positions: pos, uvs: new Float32Array(pos.length), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "shards" });
    this.n = n;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.rest = new Float32Array(pos.length);
    this.way = new Float32Array(n * 6); // not-look: six numbers a piece
    this.eventMode = "none";
    this.visible = false;
    this.cut();
  }
  /** where the pieces are cut: a crooked grid */
  private cut(): void {
    const { nx, ny } = this, { width: w, height: h } = this.texture.orig, grid: number[][] = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const inX = i > 0 && i < nx, inY = j > 0 && j < ny, off = (on: boolean): number => (on ? (Math.random() - 0.5) * 2 * X.jitter : 0);
        grid.push([((i + off(inX)) / nx - 0.5) * w, ((j + off(inY)) / ny - 0.5) * h]);
      }
    let p = 0;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        for (const [q, r, s] of (i + j) % 2 ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]]) {
          const mx = (grid[q][0] + grid[r][0] + grid[s][0]) / 3, my = (grid[q][1] + grid[r][1] + grid[s][1]) / 3;
          this.way[(p / 3) * 6] = mx; // not-look: six numbers a piece
          this.way[(p / 3) * 6 + 1] = my; // not-look: as above
          for (const v of [q, r, s]) {
            this.rest[2 * p] = grid[v][0] - mx;
            this.rest[2 * p + 1] = grid[v][1] - my;
            this.uv[2 * p] = grid[v][0] / w + 0.5;
            this.uv[2 * p + 1] = grid[v][1] / h + 0.5;
            p++;
          }
        }
      }
    this.geometry.getBuffer("aUV").update();
  }
  /** they are thrown away from the middle */
  break(): void {
    const { way } = this, { width: w } = this.texture.orig;
    for (let i = 0; i < this.n; i++) {
      const o = i * 6, x = way[o], y = way[o + 1], d = Math.hypot(x, y * 2) || 1, v = X.v * lerp(0.3, 1, Math.random()); // not-look: a share of the look's speed
      way[o + 2] = (x / d) * v * lerp(0.5, 1, Math.min(1, (Math.abs(x) / w) * 4));
      way[o + 3] = ((y * 2) / d) * v - X.up * Math.random();
      way[o + 4] = (Math.random() - 0.5) * 2 * X.turn;
      way[o + 5] = Math.random() * X.near; // not-look: the sixth number
    }
    this.visible = true;
    this.fly(0);
  }
  fly(t: number): void {
    const { pos, rest, way } = this;
    for (let i = 0; i < this.n; i++) {
      const o = i * 6, a = way[o + 4] * t, s = Math.sin(a), c = Math.cos(a), near = 1 + (way[o + 5] * t) / X.s; // not-look: six numbers a piece
      const mx = way[o] + way[o + 2] * t, my = way[o + 1] + way[o + 3] * t + (X.g * t * t) / 2;
      for (let v = 3 * i; v < 3 * i + 3; v++) {
        const rx = rest[2 * v] * near, ry = rest[2 * v + 1] * near;
        pos[2 * v] = mx + rx * c - ry * s;
        pos[2 * v + 1] = my + rx * s + ry * c;
      }
    }
    this.geometry.getBuffer("aPosition").update();
    const u = clamp01(t / X.s);
    this.alpha = clamp01((1 - u) * 4);
    this.visible = u < 1;
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

/** One word. `body` lies with the plate, `shine` with the lights over it. */
export class Word {
  readonly body = new Container({ label: "bigTitle" });
  readonly shine = new Container({ label: "bigTitleShine" });
  /** what lies behind the plate, so that the sum is read: the light of its shape, the trail of its flight, its pieces */
  readonly under = new Container({ label: "bigTitleUnder" });
  private readonly shards: Shards;
  readonly word: Sprite;
  private readonly halo: Sprite;
  private readonly hot: Sprite;
  private readonly ghosts: Sprite[];
  private readonly bands: Sheen[];
  /** how much farther from the plate it stands, units */
  lift = 0;
  /** s since it was thrown (below 0: it waits), since it broke */
  private t = 0;
  private on = false;
  private broken = -1;
  constructor(readonly look: BigWord) {
    const name = look.art, t = part(name);
    this.word = spr(name);
    this.halo = spr(look.halo);
    this.hot = spr(name);
    this.ghosts = Array.from({ length: T.ghosts.n }, () => spr(name));
    this.bands = [new Sheen(t, S.w), new Sheen(t, S.w * S.soft)];
    this.shards = new Shards(t, look.cut[0], look.cut[1]);
    this.hot.blendMode = "add";
    for (const b of this.bands) b.tint = S.tint;
    this.under.addChild(this.halo, ...this.ghosts, this.shards);
    this.body.addChild(this.word);
    this.shine.addChild(this.hot, ...this.bands);
    this.hide();
  }
  /** it will be thrown in `wait` s */
  throwIn(wait: number): void {
    this.t = -wait;
    this.on = true;
    this.broken = -1;
    this.body.visible = this.shine.visible = false;
    for (const s of this.under.children) s.visible = false;
    this.word.visible = true;
  }
  break(): void {
    if (!this.on || this.broken >= 0) return;
    if (this.t <= 0) return this.hide();
    this.broken = 0;
    this.word.visible = this.halo.visible = this.shine.visible = false;
    for (const g of this.ghosts) g.visible = false;
    this.shards.position.copyFrom(this.word.position);
    this.shards.scale.copyFrom(this.word.scale);
    this.shards.break();
  }
  hide(): void {
    this.on = false;
    this.broken = -1;
    this.body.visible = this.shine.visible = false;
    for (const s of this.under.children) s.visible = false;
  }
  /** its size `t` s after it was thrown, before the show's own */
  private size(t: number): number {
    if (t < HIT) return lerp(T.from, 1, Math.pow(clamp01(t / HIT), T.pow));
    const u = t - HIT;
    return 1 - T.ring * this.look.k * Math.sin(u * T.ringHz) * Math.exp(-u * T.ringDamp);
  }
  /** `heat`: how near the next step is; `thump`: what is left of a beat; `out`: how far it has gone into the point where the sum stands, 0..1; `toY`: that point */
  step(dt: number, heat: number, thump: number, out: number, toY: number): void {
    if (!this.on) return;
    if (this.broken >= 0) {
      this.broken += dt;
      this.shards.fly(this.broken);
      if (!this.shards.visible) this.hide();
      return;
    }
    this.t += dt;
    const { t, word, look } = this;
    if (t <= 0) return;
    this.body.visible = this.shine.visible = true;
    this.body.alpha = clamp01(t / T.inS);
    const since = Math.max(0, t - HIT), still = smooth(0, 1, since), way = clamp01(t / HIT), Q = T.tremble, shiver = smooth(Q.from, 1, heat);
    const swell = 1 + still * (T.breath * Math.sin(since * T.breathHz) + T.near * heat + T.thump * thump), k = T.k * (1 - out) * swell;
    // the words of one title move apart as they swell: the space between them stays
    word.position.set(lerp(look.x * swell, 0, Math.max(0, out)), lerp(look.y + this.lift + T.float * still * Math.sin(since * T.floatHz) + Q.y * shiver * Math.sin(since * Q.hzY), toY, out));
    word.rotation = look.lean * (1 - way) + T.sway * still * Math.sin(since * T.swayHz) + Q.turn * shiver * Math.sin(since * Q.hz) - out * bigLook.gather.turn;
    const { grow } = look, big = k * this.size(t);
    word.scale.set(big * grow[0], big * grow[1]);
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i], late = t - (i + 1) * T.ghosts.lag;
      g.visible = late > 0 && since < T.ghosts.lag * (i + 1);
      if (!g.visible) continue;
      g.position.copyFrom(word.position);
      g.rotation = word.rotation;
      const near = k * this.size(late);
      g.scale.set(near * grow[0], near * grow[1]);
      g.alpha = T.ghosts.a / (i + 1);
    }
    this.glow(since, thump, out);
    const hot = since > 0 ? clamp01(1 - since / T.hotS) : 0;
    this.follow(this.hot, T.hot * hot * hot);
    const u = ((since % S.every) - (S.every - S.s)) / S.s;
    for (let i = 0; i < this.bands.length; i++) {
      const b = this.bands[i];
      this.follow(b, u > 0 && out <= 0 ? S.a * bell(u) : 0);
      if (b.visible) b.lay(smooth(0, 1, u));
    }
  }
  /** the light of its own shape behind it */
  private glow(since: number, thump: number, out: number): void {
    const { halo, word } = this, hot = since > 0 ? clamp01(1 - since / H.hotS) : 0;
    halo.visible = since > 0 && out < 1;
    if (!halo.visible) return;
    halo.position.copyFrom(word.position);
    halo.rotation = word.rotation;
    const wide = 1 + H.swell * (hot + thump / 2);
    halo.scale.set(word.scale.x * wide, word.scale.y * wide);
    halo.tint = hot > 0 ? H.hot : H.tint;
    halo.alpha = (hot > 0 ? hot : smooth(0, H.nightS, since - H.hotS) * (H.a + H.breath * Math.sin(since * H.hz))) * (1 - Math.max(0, out));
  }
  private follow(s: Container, a: number): void {
    s.visible = a > bigLook.few;
    if (!s.visible) return;
    s.alpha = a;
    s.position.copyFrom(this.word.position);
    s.rotation = this.word.rotation;
    s.scale.copyFrom(this.word.scale);
  }
}
