// Lightning that jumps out of a strike: a few crooked branches of the ribbon's own light, thinner to their ends, that shiver and go out. One mesh
// for all strikes; a frame moves its vertices.
import { Mesh, MeshGeometry } from "pixi.js";
import { winLook } from "../../../design/parts/reelsWin";
import { lerp, TAU } from "../../../fx/curves";
import { light } from "./lights";

const F = winLook.line.fork, K = F.points, ALL = F.most * F.n, SIX = 6; // not-look: two triangles
/** a number 0..1 that belongs to `n`: no list of them is kept */
const chance = (n: number): number => {
  const v = Math.sin(n * 127.1) * 43758.5453; // not-look: a hash
  return v - Math.floor(v);
};

export class Forks extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly hits = Array.from({ length: F.most }, () => ({ x: 0, y: 0, t: Infinity, seed: 0, k: 1 }));
  private next = 0;
  private seed = 0;
  constructor() {
    const idx = new Uint32Array(ALL * (K - 1) * SIX), uvs = new Float32Array(ALL * K * 4);
    for (let b = 0, k = 0; b < ALL; b++)
      for (let i = 0; i < K; i++) {
        const o = 2 * (b * K + i);
        uvs.set([0.5, 0, 0.5, 1], 2 * o);
        if (i < K - 1) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = o + v;
      }
    const g = new MeshGeometry({ positions: new Float32Array(ALL * K * 4), uvs, indices: idx });
    g.batchMode = "batch";
    super({ geometry: g, texture: light("core"), label: "forks" });
    this.pos = g.getBuffer("aPosition").data as Float32Array;
    this.visible = false;
  }
  strike(x: number, y: number, k: number, hue: number): void {
    const h = this.hits[this.next++ % F.most];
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
    for (let i = 0; i < F.most; i++) {
      const h = this.hits[i];
      h.t += dt;
      if (h.t < F.s) any = true;
    }
    if (!any && !this.visible) return;
    this.visible = any;
    for (let i = 0; i < ALL; i++) this.branch(i);
    this.geometry.getBuffer("aPosition").update();
  }
  private branch(b: number): void {
    const h = this.hits[Math.floor(b / F.n)], n = b % F.n, u = h.t / F.s, p = this.pos, o = b * K * 4;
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
