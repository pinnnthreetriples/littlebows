// Lightning that jumps out of a strike: a few crooked branches of the ribbon's own light, thinner to their ends, that shiver and go out; or the bolt that
// leaps from one place to another (`over`: for the layer of light over the winners). One mesh for all strikes; a frame moves its vertices.
import { Mesh, MeshGeometry } from "pixi.js";
import { winLook } from "../../../design/parts/reelsWin";
import { lerp, TAU } from "../../../fx/curves";
import { light } from "./lights";

const F = winLook.line.fork, O = F.bolt, SIX = 6; // not-look: two triangles
/** a number 0..1 that belongs to `n`: no list of them is kept */
const chance = (n: number): number => {
  const v = Math.sin(n * 127.1) * 43758.5453; // not-look: a hash
  return v - Math.floor(v);
};

export class Forks extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly hits: { x: number; y: number; dx: number; dy: number; t: number; seed: number; k: number }[];
  private readonly n: number;
  private readonly s: number;
  /** the points of a branch */
  private readonly k: number;
  /** a bolt on its way into the mesh */
  private readonly xs = new Float32Array(O.points);
  private readonly ys = new Float32Array(O.points);
  private next = 0;
  private seed = 0;
  constructor(private readonly far = false) {
    const most = far ? O.most : F.most, n = far ? O.n : F.n, K = far ? O.points : F.points, ALL = most * n;
    const idx = new Uint32Array(ALL * (K - 1) * SIX), uvs = new Float32Array(ALL * K * 4);
    for (let b = 0, k = 0; b < ALL; b++)
      for (let i = 0; i < K; i++) {
        const o = 2 * (b * K + i);
        uvs.set([0.5, 0, 0.5, 1], 2 * o);
        if (i < K - 1) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = o + v;
      }
    const g = new MeshGeometry({ positions: new Float32Array(ALL * K * 4), uvs, indices: idx });
    g.batchMode = "batch";
    super({ geometry: g, texture: light(far ? "body" : "core"), label: "forks" });
    this.n = n;
    this.s = far ? O.s : F.s;
    this.k = K;
    this.hits = Array.from({ length: most }, () => ({ x: 0, y: 0, dx: 0, dy: 0, t: Infinity, seed: 0, k: 1 }));
    if (far) this.blendMode = "add";
    this.pos = g.getBuffer("aPosition").data as Float32Array;
    this.visible = false;
  }
  /** from (x, y) to (toX, toY) */
  leap(x: number, y: number, toX: number, toY: number, hue: number): void {
    const h = this.hits[this.next % this.hits.length];
    this.strike(x, y, 1, hue);
    h.dx = toX - x;
    h.dy = toY - y;
  }
  strike(x: number, y: number, k: number, hue: number): void {
    const h = this.hits[this.next++ % this.hits.length];
    this.tint = hue;
    h.x = x;
    h.y = y;
    h.k = k;
    h.t = 0;
    h.seed = ++this.seed * 31; // not-look: far from the last one's
  }
  still(): void {
    for (const h of this.hits) h.t = Infinity;
    this.visible = false;
  }
  step(dt: number): void {
    let any = false;
    for (let i = 0; i < this.hits.length; i++) {
      const h = this.hits[i];
      h.t += dt;
      if (h.t < this.s) any = true;
    }
    if (!any && !this.visible) return;
    this.visible = any;
    for (let i = 0; i < this.hits.length * this.n; i++) {
      if (this.far) this.bolt(i);
      else this.branch(i);
    }
    this.geometry.getBuffer("aPosition").update();
  }
  /** a thread of a bolt: held at both its ends, it writhes between them */
  private bolt(b: number): void {
    const h = this.hits[Math.floor(b / O.n)], n = b % O.n, u = h.t / O.s, p = this.pos, K = this.k, o = b * K * 4;
    if (!(u < 1)) return void p.fill(0, o, o + K * 4);
    const { xs, ys } = this, len = Math.hypot(h.dx, h.dy) || 1, nx = -h.dy / len, ny = h.dx / len, beat = Math.floor(h.t * F.hz), s = h.seed + n * 7, w = (O.w / 2) * (n ? 0.5 : 1) * (1 - u) ** 0.7; // not-look: the side threads are thin; it dies late
    for (let i = 0; i < K; i++) {
      // great bends, small ones on them
      const v = i / (K - 1), c = i >> 2, wide = lerp(chance(s + c * 3 + beat * 11), chance(s + c * 3 + 3 + beat * 11), i / 4 - c), jag = ((wide - 0.5) * 1.7 + (chance(s + i * 5 + beat * 13) - 0.5) * 0.7) * O.jag * Math.sin(Math.PI * v) * (n ? 1.5 : 1); // not-look: far from the last beat's; to both sides
      xs[i] = h.x + h.dx * v + nx * jag;
      ys[i] = h.y + h.dy * v + ny * jag;
    }
    for (let i = 0; i < K; i++) {
      // as wide in a bend as between two of them
      const a = Math.max(0, i - 1), e = Math.min(K - 1, i + 1), dx = xs[e] - xs[a], dy = ys[e] - ys[a], l = Math.hypot(dx, dy) || 1, wx = (-dy / l) * w, wy = (dx / l) * w, k = o + i * 4;
      p[k] = xs[i] + wx;
      p[k + 1] = ys[i] + wy;
      p[k + 2] = xs[i] - wx;
      p[k + 3] = ys[i] - wy;
    }
  }
  private branch(b: number): void {
    const h = this.hits[Math.floor(b / F.n)], n = b % F.n, u = h.t / F.s, p = this.pos, K = this.k, o = b * K * 4;
    if (!(u < 1)) return void p.fill(0, o, o + K * 4);
    const s = h.seed + n * 7, a = ((n + chance(s)) / F.n) * TAU, len = lerp(F.len[0], F.len[1], chance(s + 1)) * h.k * (0.35 + 0.65 * Math.sqrt(u)), cx = Math.cos(a), sx = Math.sin(a), beat = Math.floor(h.t * F.hz); // not-look: how it grows
    for (let i = 0; i < K; i++) {
      const v = i / (K - 1), jag = (chance(s + i * 3 + beat * 11) - 0.5) * 2 * F.jag * Math.min(1, 3 * v), w = (F.w / 2) * h.k * (1 - v) * (1 - u) ** 1.2, x = h.x + cx * len * v - sx * jag, y = h.y + sx * len * v + cx * jag, k = o + i * 4; // not-look: the taper
      p[k] = x - sx * w;
      p[k + 1] = y + cx * w;
      p[k + 2] = x + sx * w;
      p[k + 3] = y - cx * w;
    }
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
