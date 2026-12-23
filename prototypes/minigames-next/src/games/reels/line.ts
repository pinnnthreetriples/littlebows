// A winning line: a beam of gold energy that leaps from one winning symbol to the next, quicker and quicker, behind a blazing head; when it
// stands, two thin strands wind about it and lights run along it. One mesh of a fixed number of points: a frame only moves its vertices, and
// what is not yet drawn lies folded under the head.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { winLook } from "../../design/parts/reelsWin";
import { approach, clamp01, lerp, smooth } from "../../fx/curves";
import { bake, spr } from "./parts";

const R = reelsLook, L = winLook.line, N = L.points, FINE = 24; // not-look: steps a bend and a straight are cut into before the even points are laid
/** the beam and its two strands lie in one mesh */
const RIBBONS = 3, STEP = N * 4;
/** the ray across: its light falls off from the white-hot heart */
export function ray(i: number): Texture {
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
  /** how thick it is at each point: thin where it goes into a symbol */
  private thick = new Float32Array(N);
  private mesh: Mesh<MeshGeometry>;
  private pos: Float32Array;
  private readonly runners: Sprite[] = [];
  /** they run over the symbols: the light passes through them */
  readonly pulse = new Container({ label: "linePulse" });
  /** the blazing head, for the layer over the symbols */
  readonly head = new Container({ label: "lineHead" });
  private readonly core: Sprite;
  private readonly star = spr("rl_vd_burst");
  private readonly tail = spr("rl_fm_streak");
  /** when it strikes each symbol (s from its start) and at which of its points that is; the last one: its end */
  private readonly times: number[] = [];
  private readonly knots: number[] = [];
  private t = 0;
  private going = false;
  /** how bright it is to be, how bright it is */
  private want = 1;
  private level = 1;
  private gone = 1;
  /** s since the last swell */
  private beat = Infinity;
  constructor(color: number) {
    super({ label: "winLine" });
    const idx = new Uint32Array(RIBBONS * (N - 1) * 6), uvs = new Float32Array(RIBBONS * STEP); // not-look: two triangles a piece
    for (let r = 0, k = 0; r < RIBBONS; r++) for (let i = 0; i < N - 1; i++) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = 2 * (r * N + i) + v;
    for (let i = 0; i < RIBBONS * N; i++) uvs.set([0.5, 0, 0.5, 1], i * 4);
    const geometry = new MeshGeometry({ positions: new Float32Array(RIBBONS * STEP), uvs, indices: idx }), tint = L.tints[color % L.tints.length];
    geometry.batchMode = "batch";
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.mesh = new Mesh({ geometry, texture: ray(color) });
    this.mesh.blendMode = "add";
    this.addChild(this.mesh);
    for (let i = 0; i < 2 * L.runners.n; i++) {
      const s = spr("rl_glow");
      s.blendMode = "add";
      if (i < L.runners.n) s.tint = tint;
      this.runners.push(s);
      this.pulse.addChild(s);
    }
    this.core = spr("rl_glow", 0, 0, L.head.k);
    this.core.tint = tint;
    this.star.scale.set(L.head.burst);
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.scale.set(L.head.tail, L.head.tailH);
    for (const s of [this.core, this.tail, this.star]) {
      s.blendMode = "add";
      this.head.addChild(s);
    }
    this.pulse.visible = this.head.visible = this.visible = false;
    this.eventMode = "none";
  }
  /** `px`, `py`: where the four symbols of the line stand; `won`: how many of them are alike; `hits`: when each is struck; the light starts after `wait` s. */
  lay(px: readonly number[], py: readonly number[], won: number, hits: readonly number[], wait: number): void {
    this.trace(px, py, won);
    for (const r of this.runners) r.visible = false;
    this.times.length = this.knots.length = 0;
    for (let c = 0; c < won; c++) {
      this.times.push(hits[c]);
      this.knots.push(this.point(px[c]));
    }
    this.times.push(hits[won - 1] + L.runOff);
    this.knots.push(N - 1);
    for (let i = 0; i < N; i++) {
      let near = Infinity;
      for (let c = 0; c < won; c++) near = Math.min(near, Math.hypot(this.xs[i] - px[c], this.ys[i] - py[c]));
      this.thick[i] = lerp(L.neck.k, 1, smooth(L.neck.from, L.neck.to, near));
    }
    this.t = -wait;
    this.level = this.want = this.gone = 1;
    this.beat = Infinity;
    this.going = this.pulse.visible = true;
    this.visible = false;
  }
  private point(x: number): number {
    let i = 0;
    while (i < N - 1 && this.xs[i] < x) i++;
    return i;
  }
  /** full light, or the half-light while another line runs */
  dim(on: boolean): void {
    this.want = on ? L.calm : 1;
  }
  /** it is not seen while another line is shown alone */
  hide(on: boolean): void {
    this.want = on ? 0 : 1;
  }
  /** the light is at its end at once */
  hurry(): void {
    if (this.going) this.t = Math.max(this.t, this.times[this.times.length - 1]);
  }
  /** it is there already, and only its light comes up */
  stand(): void {
    this.hurry();
    this.t += L.head.offS + L.swell.s;
    this.level = 0;
  }
  /** it swells once */
  swell(): void {
    this.beat = 0;
  }
  /** it goes out */
  fade(): void {
    if (this.going) this.gone = Math.min(this.gone, 1 - 1e-6); // not-look: it has begun to
  }
  /** gone at once */
  stop(): void {
    this.going = this.visible = this.head.visible = this.pulse.visible = false;
  }
  /** at which of its points the head is now: from strike to strike it leaps, slower just at them */
  private reach(): number {
    const { times, knots, t } = this;
    let i = 0;
    while (i < times.length - 1 && t > times[i]) i++;
    const t0 = i ? times[i - 1] : 0, k0 = i ? knots[i - 1] : 0, u = clamp01((t - t0) / (times[i] - t0));
    return lerp(k0, knots[i], lerp(u, smooth(0, 1, u), 0.6)); // not-look: how much it lingers
  }
  step(dt: number): void {
    if (!this.going) return;
    this.t += dt;
    if (this.t < 0) return;
    if (this.gone < 1) this.gone -= dt / R.flow.offS;
    if (this.gone <= 0) return this.stop();
    this.visible = true;
    this.beat += dt;
    this.level = approach(this.level, this.want, 1 / L.calmS, dt);
    const T = L.beat, S = L.swell, H = L.head, at = this.reach(), after = this.t - this.times[this.times.length - 1], m = Math.min(N - 1, Math.floor(at)), wide = 1 + S.k * (after < 0 ? 0 : Math.max(Math.sin(Math.PI * clamp01(after / S.s)), Math.sin(Math.PI * clamp01(this.beat / S.s))));
    this.mesh.visible = this.level > 0.01; // not-look: under this it is not seen
    if (this.mesh.visible) this.unroll(at, wide * this.gone);
    this.mesh.alpha = (T.low + T.amp * Math.sin(this.t * T.w)) * this.level * this.gone;
    const h = this.head;
    h.alpha = (1 - clamp01(after / H.offS)) * this.gone;
    h.visible = h.alpha > 0;
    if (h.visible) {
      h.position.set(lerp(this.xs[m], this.xs[Math.min(N - 1, m + 1)], at - m), lerp(this.ys[m], this.ys[Math.min(N - 1, m + 1)], at - m));
      this.tail.rotation = Math.atan2(this.nx[m], -this.ny[m]);
      this.star.rotation = this.t * H.spin;
    }
    if (after >= 0) this.chase(after);
  }
  /** the line drawn, lights run along it one after another, each with a white heart */
  private chase(t: number): void {
    const Q = L.runners;
    for (let i = 0; i < Q.n; i++) {
      const u = (t / Q.s - i / Q.n) % 1, on = u > 0, k = Math.floor(clamp01(u) * (N - 1)), a = Math.atan2(this.nx[k], -this.ny[k]) + Math.PI, fade = Math.sin(Math.PI * clamp01(u)) * this.level * this.gone;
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
    const m = Math.floor(u), f = u - m, S = L.strand, k = Math.min(N - 1, m + 1);
    const hx = lerp(this.xs[m], this.xs[k], f), hy = lerp(this.ys[m], this.ys[k], f), h = (L.w / 2) * wide, thin = (S.w / 2) * lerp(1, wide, S.swell), amp = S.amp * lerp(1, wide, S.swell);
    for (let i = 0; i < N; i++) {
      const past = i > m, x = past ? hx : this.xs[i], y = past ? hy : this.ys[i], j = past ? m : i, q = this.thick[j], nx = this.nx[j] * q, ny = this.ny[j] * q, at = past ? u : i, turn = Math.sin(at * S.k - this.t * S.hz) * amp, other = Math.sin(at * S.k2 - this.t * S.hz2) * amp;
      this.lace(i * 4, x, y, nx * h, ny * h);
      this.lace(STEP + i * 4, x + nx * turn, y + ny * turn, nx * thin, ny * thin);
      this.lace(2 * STEP + i * 4, x - nx * other, y - ny * other, nx * thin, ny * thin);
    }
    this.mesh.geometry.getBuffer("aPosition").update();
  }
  private lace(o: number, x: number, y: number, dx: number, dy: number): void {
    const p = this.pos;
    p[o] = x + dx;
    p[o + 1] = y + dy;
    p[o + 2] = x - dx;
    p[o + 3] = y - dy;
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
