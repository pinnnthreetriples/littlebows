// The title of a big win: a painted word thrown in from the player's side. It strikes, rings, floats with a light running over its letters,
// and breaks into pieces when a bigger one comes. The light and the pieces are meshes of the same picture: no mask, nothing made in a frame.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, lerp, smooth } from "../../../fx/curves";
import { part, spr } from "../parts";

const T = bigLook.title, S = T.sheen, X = T.shards;

/** a slanted window through which a brighter copy of the picture is seen */
export class Sheen extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(t: Texture, private readonly w: number) {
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
    const { orig } = this.texture, { width: w, height: h } = orig, x = lerp(-this.w - S.lean, w, u), { pos, uv } = this;
    for (let i = 0; i < 4; i++) {
      const low = i > 1, right = i === 1 || i === 2, px = Math.max(0, Math.min(w, x + (low ? 0 : S.lean) + (right ? this.w : 0)));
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
  private readonly n = X.nx * X.ny * 2;
  constructor(t: Texture) {
    const n = X.nx * X.ny * 2, pos = new Float32Array(n * 3 * 2), idx = new Uint32Array(n * 3); // not-look: three corners a piece
    for (let i = 0; i < idx.length; i++) idx[i] = i;
    const geometry = new MeshGeometry({ positions: pos, uvs: new Float32Array(pos.length), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "shards" });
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
    const { width: w, height: h } = this.texture.orig, grid: number[][] = [];
    for (let j = 0; j <= X.ny; j++)
      for (let i = 0; i <= X.nx; i++) {
        const inX = i > 0 && i < X.nx, inY = j > 0 && j < X.ny, off = (on: boolean): number => (on ? (Math.random() - 0.5) * 2 * X.jitter : 0);
        grid.push([((i + off(inX)) / X.nx - 0.5) * w, ((j + off(inY)) / X.ny - 0.5) * h]);
      }
    let p = 0;
    for (let j = 0; j < X.ny; j++)
      for (let i = 0; i < X.nx; i++) {
        const a = j * (X.nx + 1) + i, b = a + 1, c = a + X.nx + 1, d = c + 1;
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
export class Title {
  readonly body = new Container({ label: "bigTitle" });
  readonly shine = new Container({ label: "bigTitleShine" });
  private readonly word: Sprite;
  private readonly hot: Sprite;
  private readonly ghosts: Sprite[];
  private readonly bands: Sheen[];
  private readonly shards: Shards;
  /** s since it was thrown, since it broke */
  private t = -1;
  private broken = -1;
  constructor(private readonly i: number) {
    const name = bigLook.titles[i], t = part(name);
    this.word = spr(name);
    this.hot = spr(name);
    this.ghosts = Array.from({ length: T.ghosts.n }, () => spr(name));
    this.bands = [new Sheen(t, S.w), new Sheen(t, S.w * S.soft)];
    this.shards = new Shards(t);
    for (const s of [this.hot, ...this.ghosts]) s.blendMode = "add";
    this.body.addChild(this.word, this.shards);
    this.shine.addChild(...this.ghosts, this.hot, ...this.bands);
    this.body.visible = this.shine.visible = false;
  }
  throwIn(): void {
    this.t = 0;
    this.broken = -1;
    this.body.visible = this.shine.visible = true;
    this.word.visible = true;
    this.shards.visible = false;
  }
  break(): void {
    if (this.t < 0 || this.broken >= 0) return;
    this.broken = 0;
    this.word.visible = this.shine.visible = false;
    this.shards.position.copyFrom(this.word.position);
    this.shards.scale.copyFrom(this.word.scale);
    this.shards.break();
  }
  hide(): void {
    this.t = this.broken = -1;
    this.body.visible = this.shine.visible = false;
  }
  /** its size `t` s after it was thrown, before the show's own */
  private size(t: number): number {
    const hit = bigLook.course.hit;
    if (t < hit) return lerp(T.from, 1, Math.pow(clamp01(t / hit), T.pow));
    const u = t - hit;
    return 1 - T.ring * Math.sin(u * T.ringHz) * Math.exp(-u * T.ringDamp);
  }
  /** `out`: how far it has gone into the point where the sum stands, 0..1; `toY`: that point */
  step(dt: number, out: number, toY: number): void {
    if (this.t < 0) return;
    if (this.broken >= 0) {
      this.broken += dt;
      this.shards.fly(this.broken);
      if (!this.shards.visible) this.hide();
      return;
    }
    this.t += dt;
    const { t, word } = this, since = Math.max(0, t - bigLook.course.hit), still = smooth(0, 1, since), k = T.k * T.step[this.i] * (1 - out);
    const lean = T.lean * (this.i % 2 ? -1 : 1) * (1 - clamp01(t / bigLook.course.hit));
    word.position.set(0, lerp(T.y + T.float * still * Math.sin(since * T.floatHz), toY, out));
    word.rotation = lean + T.sway * still * Math.sin(since * T.swayHz) + out * bigLook.gather.turn;
    word.scale.set(k * this.size(t) * (1 + T.breath * still * Math.sin(since * T.breathHz)));
    word.alpha = clamp01(t / T.fadeS);
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i], late = t - (i + 1) * T.ghosts.lag;
      g.visible = late > 0 && since < T.ghosts.lag * (i + 2);
      if (!g.visible) continue;
      g.position.copyFrom(word.position);
      g.rotation = word.rotation;
      g.scale.set(k * this.size(late));
      g.alpha = T.ghosts.a / (i + 1);
    }
    const heat = since > 0 ? clamp01(1 - since / T.hotS) : 0;
    this.follow(this.hot, T.hot * heat * heat);
    const u = ((since % S.every) - (S.every - S.s)) / S.s;
    for (let i = 0; i < this.bands.length; i++) {
      const b = this.bands[i];
      this.follow(b, u > 0 && out <= 0 ? S.a * bell(u) : 0);
      if (b.visible) b.lay(smooth(0, 1, u));
    }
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
