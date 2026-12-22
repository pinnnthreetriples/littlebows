// A winning line: a velvet carpet with a gold rim laid behind the symbols by a running light, its bulbs alight as far as the line has won.
// One mesh of a fixed number of points; a frame only moves its vertices, and the carpet not yet laid lies folded under the light.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { clamp01, flash } from "../../fx/curves";
import { bake, down, middle, round, spr } from "./parts";

const R = reelsLook, L = R.line, N = L.points, FINE = 24; // not-look: steps a bend and a straight are cut into before the even points are laid
const LIVE = 0.25, DIM = 0.75; // not-look: the middles of the two halves of the carpet's picture

/** the carpet's cut: lit on the left half of the picture, unlit on the right one */
function cloth(i: number): Texture {
  const S = L.strip, [dark, light] = L.cloths[i % L.cloths.length];
  return bake(`rl:cloth:${i % L.cloths.length}`, S.w * 2, S.h, (c) => {
    const flat = (y: number, fill: string | CanvasGradient): void => {
      c.fillStyle = fill;
      c.fillRect(0, y, S.w * 2, S.h - 2 * y);
    };
    flat(0, S.shade);
    flat(S.rimY, down(c, S.rimY, S.h - S.rimY, S.rim.map((color, k) => [S.rimAt[k], color] as const)));
    flat(S.grooveY, S.groove);
    flat(S.clothY, down(c, S.clothY, S.h - S.clothY, [[0, dark], [0.5, light], [1, dark]]));
    c.globalCompositeOperation = "source-atop";
    c.globalAlpha = L.dim;
    c.fillStyle = "black";
    c.fillRect(S.w, 0, S.w, S.h);
  }, 1); // not-look: units left off the picture's clear edge
}
const lampTex = (): Texture => bake("rl:lineLamp", L.lamp, L.lamp, (c) => {
  round(c, L.lamp / 2, L.lamp / 2, L.lamp / 2, L.strip.groove);
  round(c, L.lamp / 2, L.lamp / 2, L.lamp / 3, "white");
});
/** The line's pictures, made ahead. */
export const lineAhead = (): (() => void)[] => [...L.cloths.map((_, i) => () => void cloth(i)), () => void lampTex()];

export class WinLine extends Container {
  private xs = new Float32Array(N);
  private ys = new Float32Array(N);
  private nx = new Float32Array(N);
  private ny = new Float32Array(N);
  private mesh: Mesh<MeshGeometry>;
  private pos: Float32Array;
  private uv: Float32Array;
  private lamps: { core: Sprite; glow: Sprite; i: number; won: boolean }[] = [];
  /** the running light, for the layer over the symbols */
  readonly head: Sprite;
  private t = 0;
  private stop = 0;
  private laid = false;
  private going = false;
  constructor(color: number) {
    super({ label: "winLine" });
    const idx = new Uint32Array((N - 1) * 6); // not-look: two triangles a piece
    for (let i = 0, k = 0; i < N - 1; i++) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = 2 * i + v;
    const geometry = new MeshGeometry({ positions: new Float32Array(N * 4), uvs: new Float32Array(N * 4), indices: idx });
    geometry.batchMode = "batch";
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.mesh = new Mesh({ geometry, texture: cloth(color) });
    this.addChild(this.mesh);
    const lamp = lampTex();
    for (let i = 2; i < N; i += L.lampEvery) {
      const core = middle(lamp), glow = spr("rl_glow", 0, 0, L.lampGlow);
      glow.tint = L.lampTint;
      this.lamps.push({ core, glow, i, won: false });
      this.addChild(core, glow);
    }
    this.head = spr("rl_glow", 0, 0, L.head);
    this.head.blendMode = "add";
    this.head.visible = this.visible = false;
    this.eventMode = "none";
  }
  get at(): { x: number; y: number } | null {
    return this.head.visible ? this.head : null;
  }
  /** `px`, `py`: where the four symbols of the line stand; `won`: how many of them are alike. The light starts after `wait` s. */
  lay(px: readonly number[], py: readonly number[], won: number, wait: number): void {
    this.trace(px, py);
    this.stop = won > 3 ? R.stage.w + L.past : (px[won - 1] + px[won]) / 2;
    for (let i = 0; i < N; i++) {
      const u = this.xs[i] > this.stop ? DIM : LIVE, o = i * 4;
      this.uv[o] = this.uv[o + 2] = u;
      this.uv[o + 1] = 0;
      this.uv[o + 3] = 1;
    }
    this.mesh.geometry.getBuffer("aUV").update();
    for (const l of this.lamps) {
      l.won = this.xs[l.i] < this.stop;
      l.core.position.set(this.xs[l.i], this.ys[l.i]);
      l.glow.position.copyFrom(l.core.position);
      l.core.tint = l.won ? 0xffffff : L.lampOff; // not-look: no tint
      l.core.visible = l.glow.visible = false;
    }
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
    const u = clamp01(this.t / L.run) * (N - 1), m = Math.floor(u);
    if (!this.laid) {
      this.unroll(u);
      this.laid = u >= N - 1;
    }
    for (const l of this.lamps) {
      l.core.visible = l.i <= m;
      l.glow.visible = l.won && l.i <= m;
      if (l.glow.visible) l.glow.alpha = L.lampLow + L.lampHigh * flash(this.t * L.lampSpeed - (l.i / L.lampEvery) * L.lampStep, 2);
    }
    this.head.position.set(this.xs[m], this.ys[m]);
    this.head.visible = !this.laid && this.xs[m] < this.stop;
  }
  private unroll(u: number): void {
    const m = Math.floor(u), f = u - m, p = this.pos, h = L.w / 2, k = Math.min(N - 1, m + 1);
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
  private trace(px: readonly number[], py: readonly number[]): void {
    const kx = [-L.past, ...px, R.stage.w + L.past], ky = [py[0], ...py, py[py.length - 1]], fx: number[] = [], fy: number[] = [];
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
