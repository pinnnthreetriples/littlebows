// A winning line: a ray of light with a white-hot heart that whips through the winning symbols behind a running light, swells, and then
// lights run along it. One mesh of a fixed number of points; a frame only moves its vertices, and the ray not yet drawn lies folded under the light.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { clamp01 } from "../../fx/curves";
import { bake, spr } from "./parts";

const R = reelsLook, L = R.line, N = L.points, FINE = 24; // not-look: steps a bend and a straight are cut into before the even points are laid
/** the ray across: its light falls off from the white-hot heart */
function ray(i: number): Texture {
  const S = L.fall, [glow, tube, heart] = L.rays[i % L.rays.length];
  return bake(`rl:ray:${i % L.rays.length}`, S.w, S.h, (c) => {
    for (let y = 0; y < S.h; y++) {
      const d = Math.abs((2 * y + 1) / S.h - 1), of = (color: string, a: number): void => {
        c.fillStyle = `rgba(${color},${a})`;
        c.fillRect(0, y, S.w, 1);
      };
      of(glow, S.glow * (1 - d) ** S.power);
      if (d < 2 * S.tube) of(tube, Math.min(1, 2 - d / S.tube));
      if (d < 2 * S.heart) of(heart, Math.min(1, 2 - d / S.heart));
    }
  }, 1); // not-look: units left off the picture's clear edge
}
/** The line's pictures, made ahead. */
export const lineAhead = (): (() => void)[] => L.rays.map((_, i) => () => void ray(i));

export class WinLine extends Container {
  private xs = new Float32Array(N);
  private ys = new Float32Array(N);
  private nx = new Float32Array(N);
  private ny = new Float32Array(N);
  private mesh: Mesh<MeshGeometry>;
  private pos: Float32Array;
  private readonly runners: Sprite[] = [];
  /** the running light, for the layer over the symbols */
  readonly head: Sprite;
  private t = 0;
  private laid = false;
  private going = false;
  constructor(color: number) {
    super({ label: "winLine" });
    const idx = new Uint32Array((N - 1) * 6), uvs = new Float32Array(N * 4); // not-look: two triangles a piece
    for (let i = 0, k = 0; i < N - 1; i++) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = 2 * i + v;
    for (let i = 0; i < N; i++) uvs.set([0.5, 0, 0.5, 1], i * 4);
    const geometry = new MeshGeometry({ positions: new Float32Array(N * 4), uvs, indices: idx });
    geometry.batchMode = "batch";
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.mesh = new Mesh({ geometry, texture: ray(color) });
    this.mesh.blendMode = "add";
    this.addChild(this.mesh);
    for (let i = 0; i < 2 * L.runners.n; i++) {
      const s = spr("rl_glow");
      s.blendMode = "add";
      if (i < L.runners.n) s.tint = L.tints[color % L.tints.length];
      this.runners.push(s);
      this.addChild(s);
    }
    this.head = spr("rl_glow", 0, 0, L.head);
    this.head.tint = L.tints[color % L.tints.length];
    this.head.blendMode = "add";
    this.head.visible = this.visible = false;
    this.eventMode = "none";
  }
  get at(): { x: number; y: number } | null {
    return this.head.visible ? this.head : null;
  }
  /** `px`, `py`: where the four symbols of the line stand; `won`: how many of them are alike. The light starts after `wait` s. */
  lay(px: readonly number[], py: readonly number[], won: number, wait: number): void {
    this.trace(px, py, won);
    for (const r of this.runners) r.visible = false;
    this.t = -wait;
    this.laid = false;
    this.going = true;
    this.visible = false;
  }
  /** seconds from the start until the light comes to `x` */
  when(x: number): number {
    let i = 0;
    while (i < N - 1 && this.xs[i] < x) i++;
    return (L.run * i) / (N - 1);
  }
  clear(): void {
    this.going = this.visible = this.head.visible = false;
  }
  step(dt: number): void {
    if (!this.going) return;
    this.t += dt;
    if (this.t < 0) return;
    this.visible = true;
    const T = L.beat, S = L.swell, m = Math.min(N - 1, Math.floor(clamp01(this.t / L.run) * (N - 1))), after = this.t - L.run;
    if (!this.laid || after < S.s) this.unroll(clamp01(this.t / L.run) * (N - 1), 1 + S.k * (after < 0 ? 0 : Math.sin(Math.PI * clamp01(after / S.s))));
    this.laid = after >= 0;
    this.mesh.alpha = T.low + T.amp * Math.sin(this.t * T.w);
    this.head.position.set(this.xs[m], this.ys[m]);
    this.head.alpha = 1 - clamp01(after / L.headS);
    this.head.visible = this.head.alpha > 0;
    if (this.laid) this.chase(after);
  }
  /** the line drawn, lights run along it one after another, each with a white heart */
  private chase(t: number): void {
    const Q = L.runners;
    for (let i = 0; i < Q.n; i++) {
      const u = (t / Q.s - i / Q.n) % 1, on = u > 0, k = Math.floor(clamp01(u) * (N - 1)), a = Math.atan2(this.nx[k], -this.ny[k]) + Math.PI, fade = Math.sin(Math.PI * clamp01(u));
      for (let j = 0; j < 2; j++) {
        const s = this.runners[i + j * Q.n], w = j ? Q.core : 1;
        s.visible = on;
        s.position.set(this.xs[k], this.ys[k]);
        s.rotation = a;
        s.scale.set(Q.sx * w, Q.sy * w);
        s.alpha = Q.a * fade;
      }
    }
  }
  private unroll(u: number, wide: number): void {
    const m = Math.floor(u), f = u - m, p = this.pos, h = (L.w / 2) * wide, k = Math.min(N - 1, m + 1);
    const hx = this.xs[m] + (this.xs[k] - this.xs[m]) * f, hy = this.ys[m] + (this.ys[k] - this.ys[m]) * f;
    for (let i = 0; i < N; i++) {
      const past = i > m, x = past ? hx : this.xs[i], y = past ? hy : this.ys[i], j = past ? m : i, o = i * 4;
      p[o] = x + this.nx[j] * h;
      p[o + 1] = y + this.ny[j] * h;
      p[o + 2] = x - this.nx[j] * h;
      p[o + 3] = y - this.ny[j] * h;
    }
    this.mesh.geometry.getBuffer("aPosition").update();
  }
  /** N points at even steps along the way through the four symbols, its corners rounded. Once a line, not a frame. */
  private trace(px: readonly number[], py: readonly number[], won: number): void {
    const all4 = won >= px.length, kx = [-L.past, ...px.slice(0, won)], ky = [py[0], ...py.slice(0, won)], fx: number[] = [], fy: number[] = [];
    if (all4) {
      kx.push(R.stage.w + L.past);
      ky.push(py[won - 1]);
    }
    for (let i = 0; i < kx.length - 1; i++) {
      const ax = kx[i], ay = ky[i], bx = kx[i + 1], by = ky[i + 1], len = Math.hypot(bx - ax, by - ay), last = i === kx.length - 2;
      const from = i ? L.bend / len : 0, to = last ? 1 : 1 - L.bend / len;
      for (let s = 0; s <= FINE; s++) {
        const t = from + ((to - from) * s) / FINE;
        fx.push(ax + (bx - ax) * t);
        fy.push(ay + (by - ay) * t);
      }
      if (last) continue;
      const cx = kx[i + 2], cy = ky[i + 2], l2 = Math.hypot(cx - bx, cy - by), ex = bx + ((cx - bx) * L.bend) / l2, ey = by + ((cy - by) * L.bend) / l2;
      const sx = fx[fx.length - 1], sy = fy[fy.length - 1];
      for (let s = 1; s < FINE; s++) {
        const t = s / FINE, q = 1 - t;
        fx.push(sx * q * q + 2 * bx * t * q + ex * t * t);
        fy.push(sy * q * q + 2 * by * t * q + ey * t * t);
      }
    }
    let all = 0;
    const way = fx.map((x, i) => (i ? (all += Math.hypot(x - fx[i - 1], fy[i] - fy[i - 1])) : 0));
    for (let i = 0, j = 0; i < N; i++) {
      const d = (all * i) / (N - 1);
      while (j < way.length - 2 && way[j + 1] < d) j++;
      const f = clamp01((d - way[j]) / Math.max(1, way[j + 1] - way[j]));
      this.xs[i] = fx[j] + (fx[j + 1] - fx[j]) * f;
      this.ys[i] = fy[j] + (fy[j + 1] - fy[j]) * f;
    }
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = this.xs[b] - this.xs[a], dy = this.ys[b] - this.ys[a], l = Math.hypot(dx, dy) || 1;
      this.nx[i] = dy / l;
      this.ny[i] = -dx / l;
    }
  }
}
