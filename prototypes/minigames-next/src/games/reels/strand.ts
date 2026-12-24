// A strand that runs along a curve, the same on both sides of the ruby: the twisted rope and the row of beads on the console's arch. Its picture is one tile that goes on into itself; the tiles are laid along the
// curve end to end and slide along it, the ones at its ends are cut by moving their own corners (no mask). One small mesh, its corners written in place, drawn in one batch with the pictures round it.
import { Mesh, MeshGeometry } from "pixi.js";
import type { ArtName } from "../../design/art";
import { mod } from "../../fx/curves";
import { part } from "./parts";

const CORNERS = 8, SIDES = [0, 1, 2, 0, 2, 3], FINE = 256; // not-look: numbers of one quad's four corners; its two triangles; into so many steps the curve is measured

/** the curve by its length: at equal steps where it is and which way is up from it */
export class Curve {
  readonly long: number;
  private readonly at = new Float32Array((FINE + 1) * 4);
  /** through these points, softly */
  constructor(points: readonly (readonly [number, number])[]) {
    const n = points.length - 1, many = FINE * 4, xs = new Float32Array(many + 1), ys = new Float32Array(many + 1), ds = new Float32Array(many + 1);
    const p = (i: number): readonly [number, number] => points[Math.max(0, Math.min(n, i))];
    for (let j = 0; j <= many; j++) {
      const t = (j / many) * n, i = Math.min(n - 1, Math.floor(t)), u = t - i, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      // Catmull and Rom
      const f = (k: 0 | 1): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u); // not-look: the weights of that curve
      xs[j] = f(0);
      ys[j] = f(1);
      ds[j] = j ? ds[j - 1] + Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]) : 0;
    }
    this.long = ds[many];
    for (let i = 0, j = 0; i <= FINE; i++) {
      const d = (i / FINE) * this.long;
      while (j < many - 1 && ds[j + 1] < d) j++;
      const u = Math.min(1, (d - ds[j]) / (ds[j + 1] - ds[j] || 1)), dx = xs[j + 1] - xs[j], dy = ys[j + 1] - ys[j], l = Math.hypot(dx, dy) || 1;
      this.at.set([xs[j] + dx * u, ys[j] + dy * u, dy / l, -dx / l], i * 4);
    }
  }
  /** the point `d` along it, `h` over it, written into `out` at `o` */
  point(d: number, h: number, out: Float32Array, o: number): void {
    const { at } = this, t = Math.max(0, Math.min(FINE, (d / this.long) * FINE)), i = Math.min(FINE - 1, Math.floor(t)), u = t - i, a = i * 4, b = a + 4;
    out[o] = at[a] + (at[b] - at[a]) * u + h * (at[a + 2] + (at[b + 2] - at[a + 2]) * u);
    out[o + 1] = at[a + 1] + (at[b + 1] - at[a + 1]) * u + h * (at[a + 3] + (at[b + 3] - at[a + 3]) * u);
  }
}

export class Strand extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly most: number;
  private was = NaN;
  /** `h`: how thick it lies; `mid`: the x both sides mirror at */
  constructor(art: ArtName, private readonly curve: Curve, private readonly h: number, private readonly mid: number) {
    const texture = part(art), tile = (h * texture.orig.width) / texture.orig.height, most = Math.ceil(curve.long / tile) + 1, all = 2 * most, idx = new Uint32Array(all * SIDES.length);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(i / SIDES.length) * 4 + SIDES[i % SIDES.length];
    const geometry = new MeshGeometry({ positions: new Float32Array(all * CORNERS), uvs: new Float32Array(all * CORNERS), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture, label: "strand" });
    this.eventMode = "none";
    this.pitch = tile;
    this.most = most;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.run(0);
  }
  private readonly pitch: number;
  /** so much of the curve it lies on, from its end: what is farther in is covered by something else */
  reach = Infinity;
  /** it has slid `s` along the curve; `bow(u)`: how far it is out of its line at the share `u` of its way (a string that trembles) */
  run(s: number, bow: ((u: number) => number) | null = null): void {
    if (s === this.was && !bow) return;
    this.was = bow ? NaN : s;
    const { curve, pitch: tile, most, pos, uv, h, mid } = this, from = mod(s, tile) - tile, half = most * CORNERS, long = Math.min(curve.long, this.reach);
    for (let i = 0; i < most; i++) {
      const a = from + i * tile, d0 = Math.max(0, Math.min(long, a)), d1 = Math.max(0, Math.min(long, a + tile)), o = i * CORNERS, u0 = (d0 - a) / tile, u1 = (d1 - a) / tile;
      const b0 = bow ? bow(d0 / curve.long) : 0, b1 = bow ? bow(d1 / curve.long) : 0;
      curve.point(d0, b0 + h / 2, pos, o);
      curve.point(d1, b1 + h / 2, pos, o + 2);
      curve.point(d1, b1 - h / 2, pos, o + 4);
      curve.point(d0, b0 - h / 2, pos, o + 4 + 2);
      uv[o] = uv[o + 4 + 2] = u0;
      uv[o + 2] = uv[o + 4] = u1;
      uv[o + 1] = uv[o + 3] = 0;
      uv[o + 4 + 1] = uv[o + 4 + 3] = 1;
      // the other side is the same in a mirror
      for (let c = 0; c < CORNERS; c += 2) {
        pos[half + o + c] = 2 * mid - pos[o + c];
        pos[half + o + c + 1] = pos[o + c + 1];
        uv[half + o + c] = uv[o + c];
        uv[half + o + c + 1] = uv[o + c + 1];
      }
    }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
