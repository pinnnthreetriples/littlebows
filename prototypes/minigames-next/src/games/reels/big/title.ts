// A title of a big win: painted words, each rushes in from an edge of the screen. A word strikes, rings, floats before a light of its own shape
// with a gleam running over its letters, swells and trembles as the next step comes near, and breaks into pieces under it. After the blow a wave runs
// through its letters and its ornaments open. The word, its light and its pieces are meshes of the same picture: no mask, nothing made in a frame.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { type BigWord, bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, keyed, lerp, mod, outBack, smooth, TAU } from "../../../fx/curves";
import { blink, part, spr } from "../parts";

const T = bigLook.title, S = T.sheen, X = T.shards, H = T.veil, Z = T.blaze, N = T.nudge, V = T.wave, R = T.rush, SWALLOW = bigLook.swallow;

/** A slanted window through which a brighter copy of the picture is seen. Its edges are soft: it is a few windows one in another, each a little narrower and a share of the light. */
export class Sheen extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  /** `rows`: which rows of the picture the light runs over, shares of its height: what lies between them stays dark */
  constructor(t: Texture, private readonly w: number, private readonly lean: number = S.lean, private readonly rows: readonly (readonly [number, number])[] = [[0, 1]]) {
    const n = rows.length * S.steps, geometry = new MeshGeometry({ positions: new Float32Array(8 * n), uvs: new Float32Array(8 * n), indices: new Uint32Array(Array.from({ length: n }, (_, i) => [0, 1, 2, 0, 2, 3].map((v) => v + 4 * i)).flat()) }); // not-look: a quad's corners
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "sheen" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.blendMode = "add";
    this.eventMode = "none";
  }
  /** how bright each of its windows is, for `a` where they all lie one over another */
  static share(a: number): number {
    return a / S.steps;
  }
  /** `u`: how far it has crossed the picture, 0..1 */
  lay(u: number): void {
    const { orig } = this.texture, { width: w, height: h } = orig, x = lerp(-this.w - this.lean, w, u), edge = Math.min(S.feather, this.w / 2), { pos, uv } = this;
    for (let i = 0; i < pos.length / 2; i++) {
      const c = i % 4, q = (i - c) / 4, m = this.rows.length, right = c === 1 || c === 2, v = this.rows[q % m][c > 1 ? 1 : 0], soft = (((q - (q % m)) / m) * edge) / S.steps, px = Math.max(0, Math.min(w, x + this.lean * (1 - v) + (right ? this.w - soft : soft)));
      pos[2 * i] = px - w / 2;
      pos[2 * i + 1] = (v - 0.5) * h;
      uv[2 * i] = px / w;
      uv[2 * i + 1] = v;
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

/** the picture in upright strips: a wave can run through it */
class Bend extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private still = true;
  constructor(t: Texture) {
    const n = V.strips, { width: w, height: h } = t.orig, pos = new Float32Array((n + 1) * 4), uvs = new Float32Array(pos.length), idx = new Uint32Array(n * 6); // not-look: two points a line, two triangles a strip
    for (let i = 0; i <= n; i++) {
      const o = i * 4, u = i / n;
      pos[o] = pos[o + 2] = (u - 0.5) * w;
      pos[o + 1] = -h / 2;
      pos[o + 3] = h / 2;
      uvs[o] = uvs[o + 2] = u;
      uvs[o + 3] = 1;
      if (i < n) idx.set([2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3], i * 6); // not-look: as above
    }
    const geometry = new MeshGeometry({ positions: pos, uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "bend" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.eventMode = "none";
  }
  /** `t` s after the wave set off at `from` (-1 the left end, 0 the middle, 1 the right end), `k`: how high */
  wave(t: number, from: number, k: number): void {
    const run = t >= 0 && t < V.s + V.run * 2, n = V.strips, h = this.texture.orig.height / 2; // not-look: from one end the way is twice as long
    if (!run && this.still) return;
    this.still = !run;
    for (let i = 0; i <= n; i++) {
      const late = Math.abs((i / n) * 2 - 1 - from) * V.run, u = clamp01((t - late) / V.s), y = run ? -V.y * k * Math.sin(u * TAU) * (1 - u) : 0;
      this.pos[i * 4 + 1] = y - h;
      this.pos[i * 4 + 3] = y + h;
    }
    this.geometry.getBuffer("aPosition").update();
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
  readonly word: Bend;
  private readonly halo: Sprite;
  /** the light of the blow in the same shape, for the lights behind everything: it is added to them and covers nothing */
  readonly blaze: Sprite;
  /** the white of the blow: the same strips */
  private readonly hot: Mesh<MeshGeometry>;
  private readonly trims: Sprite[];
  private readonly ghosts: Sprite[];
  private readonly bands: Sheen[];
  /** how much farther from the plate it stands, units */
  lift = 0;
  /** s since it was thrown (below 0: it waits), since it broke */
  private t = 0;
  private on = false;
  private broken = -1;
  /** s since the wave set off, how high it is; since it was thrown aside, which way */
  private waved = -1;
  private high = 1;
  private nudged = -1;
  private aside = 1;
  private shove = 0;
  private readonly comes: readonly [number, number];
  /** it runs along: how far aside, how it is drawn out */
  private aslide = 0;
  private drag = 0;
  /** s since a whole hundred threw it out; when the light last began to run over it */
  private popped = -1;
  private shone = 0;
  constructor(readonly look: BigWord) {
    const name = look.art, t = part(name);
    this.comes = look.rush ?? [0, 0];
    this.word = new Bend(t);
    this.halo = spr(look.halo);
    this.halo.tint = look.veil ?? H.tint;
    this.blaze = spr(look.halo);
    this.blaze.tint = look.hot ?? Z.tint;
    this.blaze.blendMode = "add";
    this.hot = new Mesh({ geometry: this.word.geometry, texture: t });
    this.hot.tint = T.hotTint;
    this.trims = look.trims.map((o) => {
      const s = spr(o.art);
      s.anchor.set(o.ax, o.ay);
      return s;
    });
    this.ghosts = Array.from({ length: T.ghosts.n }, () => blink(name));
    for (const g of this.ghosts) g.tint = T.ghosts.tint;
    this.bands = [new Sheen(t, S.w), new Sheen(t, S.w * S.soft)];
    this.shards = new Shards(t, look.cut[0], look.cut[1]);
    this.hot.blendMode = "add";
    for (const b of this.bands) b.tint = S.tint;
    this.under.addChild(this.halo, ...this.ghosts, this.shards);
    this.body.addChild(...this.trims, this.word);
    this.shine.addChild(this.hot, ...this.bands);
    this.hide();
  }
  /** it will be thrown in `wait` s */
  throwIn(wait: number): void {
    this.t = -wait;
    this.waved = this.nudged = this.popped = -1;
    this.slide(0, 0);
    this.shone = 0;
    this.word.wave(-1, 0, 0);
    for (const s of this.trims) s.visible = false;
    this.on = true;
    this.broken = -1;
    this.dark(0xffffff); // not-look: no tint
    this.body.visible = this.shine.visible = this.blaze.visible = false;
    for (const s of this.under.children) s.visible = false;
    this.word.visible = true;
  }
  /** a wave runs through its letters; `along`: from its left end, a light with it */
  wave(k: number, along = false): void {
    this.waved = 0;
    this.high = k;
    this.along = along;
    if (along) this.shone = this.t - this.look.hit - (S.every - S.s);
  }
  private along = false;
  /** a whole hundred: it swells for a moment */
  pop(): void {
    this.popped = 0;
  }
  /** another blow throws it aside: `d` 1 up, -1 down, more: farther; it leans away from the middle; `by`: the word that has rushed in, it is rammed the way that one came */
  nudge(d: number, by?: Word): void {
    this.nudged = 0;
    this.aside = d;
    this.shove = by ? -Math.sign(by.comes[0]) * R.shove : 0;
  }
  break(): void {
    if (!this.on || this.broken >= 0) return;
    if (this.t <= 0) return this.hide();
    this.broken = 0;
    this.word.visible = this.halo.visible = this.blaze.visible = this.shine.visible = false;
    this.t = Math.max(this.t, this.look.hit);
    for (const g of this.ghosts) g.visible = false;
    this.shards.position.copyFrom(this.word.position);
    this.shards.scale.copyFrom(this.word.scale);
    this.shards.rotation = this.word.rotation;
    this.shards.break();
  }
  hide(): void {
    this.on = false;
    this.broken = -1;
    this.body.visible = this.shine.visible = this.blaze.visible = false;
    for (const s of this.under.children) s.visible = false;
  }
  /** its size `t` s after it was thrown, before the show's own */
  private size(t: number): number {
    const { hit, from } = this.look;
    if (t < hit) return lerp(from, 1, Math.pow(clamp01(t / hit), T.pow));
    const u = t - hit;
    // one that was thrown is pressed by the blow, one that has grown goes past its size
    return 1 + (from < 1 ? T.over : -T.ring) * this.look.k * Math.sin(u * T.ringHz) * Math.exp(-u * T.ringDamp);
  }
  /** how much of its way in from the edge is left `t` s after it was thrown: it is quickest as it strikes */
  private left(t: number): number {
    return t < this.look.hit ? 1 - clamp01(t / this.look.hit) ** R.pow : 0;
  }
  /** how it is drawn out on its way in, pressed as it strikes: along the way */
  private drawn(t: number): number {
    const u = t - this.look.hit;
    if (!this.look.rush) return 0;
    return u < 0 ? R.long * clamp01(t / this.look.hit) : -R.press * Math.exp(-u * R.damp) * Math.cos(u * R.w);
  }
  /** it runs aside by `x` units, drawn out along its way by `long` (under 0: it crouches) */
  slide(x: number, long: number): void {
    this.aslide = x;
    this.drag = long;
  }
  /** the lamps are out: it stands there as a shadow */
  dark(tint: number, left = 1): void {
    this.body.tint = tint;
    this.shine.alpha = left;
  }
  /** `heat`: how near the next step is; `thump`: what is left of a beat; `out`: how far it has gone into a point, 0..1; `toY`: that point; `thin`, `tall`: how it is drawn out as it goes */
  step(dt: number, heat: number, thump: number, out: number, toY: number, thin = 1, tall = 1): void {
    if (!this.on) return;
    if (this.broken >= 0) {
      this.broken += dt * (this.look.haste ?? 1);
      this.shards.fly(this.broken);
      this.dress(this.t, 0, clamp01(this.broken / T.fold));
      if (!this.shards.visible) this.hide();
      return;
    }
    this.t += dt;
    const { t, word, look } = this;
    if (t <= 0) return;
    this.body.visible = this.shine.visible = true;
    const since = Math.max(0, t - look.hit), still = smooth(0, 1, since), way = clamp01(t / look.hit), Q = T.tremble, shiver = smooth(Q.from, 1, heat);
    const swell = 1 + still * (T.breath * Math.sin(since * T.breathHz) + T.near * heat + T.thump * Math.min(1, thump)), k = T.k * swell * (1 + T.pop.k * keyed(T.pop.at, this.popped));
    if (this.popped >= 0) this.popped += dt;
    let hop = 0, tilt = 0, push = 0;
    if (this.nudged >= 0) {
      this.nudged += dt;
      const swing = Math.sin(this.nudged * N.hz) * Math.exp(-this.nudged * N.damp);
      hop = -this.aside * N.y * swing;
      push = this.shove * swing;
      tilt = Math.sign(look.x) * N.turn * swing;
    }
    if (this.waved >= 0) this.waved += dt;
    word.wave(this.waved, this.along ? -1 : look.wave, this.high);
    // one that rises shoots up and slows down under its place
    const rise = (look.rise ?? 0) * (1 - way) * (1 - way);
    // the words of one title move apart as they swell: the space between them stays
    const [rx, ry] = this.comes, left = this.left(t), past = look.rush && since > 0 ? R.past * Math.sin(since * R.w) * Math.exp(-since * R.damp) : 0, pull = this.drawn(t) + this.drag, flat = ry ? -pull / 2 : pull, high = ry ? pull : -pull / 2; // not-look: what it gains one way it loses half of the other
    const goX = rx * left - Math.sign(rx) * past, goY = ry * left - Math.sign(ry) * past;
    word.position.set(lerp(look.x * swell + push + goX + this.aslide, 0, Math.max(0, out)), lerp(look.y + this.lift + hop + rise + goY + T.float * still * Math.sin(since * T.floatHz) + Q.y * shiver * Math.sin(since * Q.hzY), toY, out));
    word.rotation = look.lean * (1 - way) + tilt + T.sway * still * Math.sin(since * T.swayHz) + Q.turn * shiver * Math.sin(since * Q.hz) - out * SWALLOW.turn;
    const { grow } = look, big = k * this.size(t);
    word.scale.set(big * grow[0] * (1 + flat) * Math.pow(1 - out, thin), big * grow[1] * (1 + high) * Math.pow(1 - out, tall));
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i], late = t - (i + 1) * T.ghosts.lag;
      g.visible = late > 0 && t < look.hit;
      if (!g.visible) continue;
      const near = k * this.size(late), behind = this.left(late) - left;
      g.position.set(word.x + rx * behind, word.y + ry * behind);
      g.rotation = word.rotation;
      g.scale.set(near * grow[0] * (1 + flat), near * grow[1] * (1 + high));
      g.alpha = T.ghosts.a / (i + 1);
    }
    this.dress(t, thump, 0);
    this.glow(since, thump, out);
    const hot = since > 0 ? clamp01(1 - since / T.hotS) : 0;
    this.follow(this.hot, T.hot * hot * hot);
    const u = (mod(since - this.shone, S.every) - (S.every - S.s)) / S.s;
    for (let i = 0; i < this.bands.length; i++) {
      const b = this.bands[i];
      this.follow(b, u > 0 && out <= 0 ? Sheen.share(S.a * bell(u)) : 0);
      if (b.visible) b.lay(smooth(0, 1, u));
    }
  }
  /** its ornaments: they open after the blow, sway, and fold as the word breaks (`gone`: how far they have) */
  private dress(t: number, thump: number, gone: number): void {
    const { word, look, trims } = this, s = Math.sin(word.rotation), c = Math.cos(word.rotation);
    for (let i = 0; i < trims.length; i++) {
      const o = look.trims[i], p = trims[i], since = t - look.hit - o.at, u = clamp01(since / o.s);
      p.visible = u > 0 && gone < 1;
      if (!p.visible) continue;
      const open = lerp(o.from, 1, outBack(u, o.over)), kx = word.scale.x * (1 - gone), ky = word.scale.y * (1 - gone), x = o.x * word.scale.x, y = o.y * word.scale.y;
      p.position.set(word.x + x * c - y * s, word.y + x * s + y * c);
      p.rotation = word.rotation + o.flip * (o.turn * (1 - open) + o.sway * Math.sin(since * T.floatHz) + (o.turn ? T.trimThump * thump : 0));
      p.scale.set(o.flip * kx * open, o.turn ? ky * open : ky);
      p.alpha = clamp01(since / T.inS);
    }
  }
  /** the night behind it, and the light of its blow */
  private glow(since: number, thump: number, out: number): void {
    const { halo, blaze, word } = this, hot = since > 0 ? clamp01(1 - since / Z.s) : 0, wide = 1 + H.swell * (hot + thump / 2);
    halo.visible = since > 0 && out < 1;
    blaze.visible = halo.visible && hot > bigLook.few;
    if (!halo.visible) return;
    halo.position.copyFrom(word.position);
    halo.rotation = word.rotation;
    halo.scale.set(word.scale.x * wide, word.scale.y * wide);
    halo.alpha = smooth(0, H.s, since) * ((this.look.night ?? H.a) + H.breath * Math.sin(since * H.hz)) * (1 - Math.max(0, out));
    if (!blaze.visible) return;
    blaze.position.copyFrom(halo.position);
    blaze.rotation = halo.rotation;
    blaze.scale.set(halo.scale.x * wide, halo.scale.y * wide);
    blaze.alpha = Z.a * hot * this.look.k;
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
