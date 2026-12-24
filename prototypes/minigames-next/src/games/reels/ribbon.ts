// A real ribbon of light: a band with a white-hot thread, soft at its sides, that turns over and over as it flies along a way, broad near its head and torn at its
// tail (its picture: lights.ts). One mesh made once: a frame moves its corners in place, and it is drawn in one call with the pictures round it.
import { Mesh, MeshGeometry } from "pixi.js";
import { TAU } from "../../fx/curves";
import { lightTex } from "./lights";

/** The way it flies: a smooth line through a few points, cut into pieces of one length. */
export class Way {
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  /** which way it goes at each of its points: smooth, so that no edge of a ribbon breaks */
  private readonly dx: Float32Array;
  private readonly dy: Float32Array;
  /** its length, units */
  long = 1;
  /** what `at` has found: the place, and which way is across there */
  x = 0;
  y = 0;
  nx = 0;
  ny = 0;
  /** `n`: how many pieces */
  constructor(private readonly n: number) {
    this.px = new Float32Array(n + 1);
    this.py = new Float32Array(n + 1);
    this.dx = new Float32Array(n + 1);
    this.dy = new Float32Array(n + 1);
  }
  /** through these points ([x, y, x, y, …]); once a layout */
  lay(points: readonly number[]): void {
    const count = points.length / 2, fine = 24, xs: number[] = [], ys: number[] = [], far: number[] = [0]; // not-look: how finely it is measured
    const p = (i: number, k: number): number => points[2 * Math.max(0, Math.min(count - 1, i)) + k];
    // Catmull and Rom's spline: through every point, no corner at any
    const curve = (i: number, k: number, u: number): number => {
      const a = p(i - 1, k), b = p(i, k), c = p(i + 1, k), d = p(i + 2, k);
      return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); // not-look: the spline's own numbers
    };
    for (let i = 0; i < count - 1; i++) for (let j = 0; j < fine; j++) {
      xs.push(curve(i, 0, j / fine));
      ys.push(curve(i, 1, j / fine));
    }
    xs.push(p(count - 1, 0));
    ys.push(p(count - 1, 1));
    for (let i = 1; i < xs.length; i++) far.push(far[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    this.long = far[far.length - 1];
    for (let i = 0, j = 0; i <= this.n; i++) {
      const d = (this.long * i) / this.n;
      while (j < far.length - 2 && far[j + 1] < d) j++;
      const u = Math.min(1, (d - far[j]) / Math.max(1e-6, far[j + 1] - far[j])); // not-look: no way of no length
      this.px[i] = xs[j] + (xs[j + 1] - xs[j]) * u;
      this.py[i] = ys[j] + (ys[j + 1] - ys[j]) * u;
    }
    for (let i = 0; i <= this.n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(this.n, i + 2), x = this.px[b] - this.px[a], y = this.py[b] - this.py[a], d = Math.hypot(x, y) || 1;
      this.dx[i] = x / d;
      this.dy[i] = y / d;
    }
  }
  /** the place `s` (0..1) of the way along it */
  at(s: number): this {
    const { px, py, dx, dy, n } = this, f = Math.max(0, Math.min(1, s)) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    this.x = px[i] + (px[i + 1] - px[i]) * u;
    this.y = py[i] + (py[i + 1] - py[i]) * u;
    this.nx = -dy[i] - (dy[i + 1] - dy[i]) * u;
    this.ny = dx[i] + (dx[i + 1] - dx[i]) * u;
    return this;
  }
}

/** how a ribbon is worn: its width at its broadest, how often it turns over along the whole way, how thin it is seen from its edge, how far it swings from the way, how often */
export interface Wear { readonly wide: number; readonly turns: number; readonly edge: number; readonly swing: number; readonly waves: number }

/** corners across it: a picture on two triangles alone breaks where the band narrows */
const ACROSS = 5; // not-look: how finely it is cut

function band(n: number): MeshGeometry {
  const uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) for (let c = 0; c < ACROSS; c++) {
    uvs.push(c / (ACROSS - 1), i / (n - 1));
    const o = i * ACROSS + c;
    if (i < n - 1 && c < ACROSS - 1) idx.push(o, o + 1, o + ACROSS, o + ACROSS, o + 1, o + ACROSS + 1);
  }
  const g = new MeshGeometry({ positions: new Float32Array(2 * ACROSS * n), uvs: new Float32Array(uvs), indices: new Uint32Array(idx) });
  g.batchMode = "batch";
  return g;
}

export class Ribbon extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  /** `n`: how many places along it; `texture`: another picture than the light's */
  constructor(private readonly n: number, texture = lightTex("ribbon")) {
    super({ geometry: band(n), texture, label: "ribbon" });
    this.pos = this.geometry.getBuffer("aPosition").data as Float32Array;
    this.eventMode = "none";
    this.visible = false;
  }
  /** It lies on the way from `tail` to `head` (0..1); `turn`: how far it has turned over, rad; `k`: how broad it is now, a share */
  lay(way: Way, tail: number, head: number, W: Wear, turn: number, k: number): void {
    const { n, pos } = this;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), s = tail + (head - tail) * u, w = way.at(s), a = s * W.turns * TAU + turn, c = Math.cos(a);
      // broad soon after its torn end, a point at its head; where it turns its edge to the eye it is still seen
      const shape = Math.min(1, 2.4 * u + 0.12) * Math.sqrt(1 - Math.max(0, (u - 0.8) / 0.2) ** 2 * 0.9), half = 0.5 * W.wide * k * shape * (W.edge + (1 - W.edge) * c * c); // not-look: where it is broadest, a share of it
      const off = W.swing * k * Math.sin(s * W.waves * TAU + turn), x = w.x + w.nx * off, y = w.y + w.ny * off, o = 2 * ACROSS * i;
      for (let c = 0; c < ACROSS; c++) {
        const d = half * ((2 * c) / (ACROSS - 1) - 1);
        pos[o + 2 * c] = x + w.nx * d;
        pos[o + 2 * c + 1] = y + w.ny * d;
      }
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
