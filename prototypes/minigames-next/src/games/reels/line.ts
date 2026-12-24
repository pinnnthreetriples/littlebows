// The link of a winning line: one ribbon of light that leaps from one winning symbol to the next behind a blazing head and then hangs through the
// middles of their cells, gently bent, behind their frames: a wide glow in the winners' colour, a bright heart, two thin threads wound about it, waves of
// light that run along it. Two meshes of a fixed number of points: a frame only moves their vertices, and what is not yet drawn lies folded under the head.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { winLook } from "../../design/parts/reelsWin";
import { approach, clamp01, lerp, mixTint, outQuad, smooth } from "../../fx/curves";
import { spr } from "./parts";
import { light, type Light } from "./win/lights";

const R = reelsLook, L = winLook.line, N = L.points, FINE = 24, SIX = 6; // not-look: steps a bend is cut into before the even points are laid; two triangles
/** the heart and its two threads lie in one mesh */
const THREADS = 3, STEP = N * 4;

/** Ribbons of N points each, one picture laid along them end to end. */
class Ribbon extends Mesh<MeshGeometry> {
  readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(private readonly n: number, art: Light, tint: number) {
    const idx = new Uint32Array(n * (N - 1) * SIX), uvs = new Float32Array(n * STEP);
    for (let r = 0, k = 0; r < n; r++) for (let i = 0; i < N - 1; i++) for (const v of [0, 1, 2, 2, 1, 3]) idx[k++] = 2 * (r * N + i) + v;
    for (let i = 0; i < n * N; i++) uvs.set([0, 0, 0, 1], i * 4);
    const geometry = new MeshGeometry({ positions: new Float32Array(n * STEP), uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: light(art), label: "ribbon" });
    this.tint = tint;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
  }
  /** The waves on it have run so far, pictures. The picture ends where it begins, so it is laid to and fro: no point of it is stretched over a seam. */
  flow(at: number): void {
    const { uv } = this;
    for (let r = 0; r < this.n; r++)
      for (let i = 0; i < N; i++) {
        const u = (((i / (N - 1)) * L.tiles - at + r / THREADS) % 2 + 2) % 2, v = u < 1 ? u : 2 - u, o = r * STEP + i * 4;
        uv[o] = uv[o + 2] = v;
      }
    this.geometry.getBuffer("aUV").update();
  }
  lace(o: number, x: number, y: number, dx: number, dy: number): void {
    const p = this.pos;
    p[o] = x + dx;
    p[o + 1] = y + dy;
    p[o + 2] = x - dx;
    p[o + 3] = y - dy;
  }
  send(): void {
    this.geometry.getBuffer("aPosition").update();
  }
}

export class WinLine extends Container {
  private xs = new Float32Array(N);
  private ys = new Float32Array(N);
  private nx = new Float32Array(N);
  private ny = new Float32Array(N);
  /** how thick it is at each point: thinner behind a symbol */
  private thick = new Float32Array(N);
  private readonly glow = new Ribbon(1, "body", winLook.colors.white);
  private readonly core = new Ribbon(THREADS, "core", L.core.tint);
  /** the blazing head, for the layer over the symbols */
  readonly head = new Container({ label: "lineHead" });
  private readonly ball: Sprite;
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
  /** s since it began to go (below 0: it waits), how long that takes; whether it runs out along its way or only goes dark */
  private out = -Infinity;
  private outS = 1;
  private runs = false;
  /** s since the last swell */
  private beat = Infinity;
  /** `paler`: how much whiter than its symbols' light it is */
  constructor(private readonly paler: number) {
    super({ label: "winLine" });
    this.addChild(this.glow, this.core);
    this.ball = spr("rl_glow", 0, 0, L.head.k);
    this.star.scale.set(L.head.burst);
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.scale.set(L.head.tail, L.head.tailH);
    for (const s of [this.ball, this.tail, this.star]) {
      s.blendMode = "add";
      this.head.addChild(s);
    }
    this.head.visible = this.visible = false;
    this.eventMode = "none";
  }
  /** `px`, `py`: where the four symbols of the line stand; `won`: how many of them are alike; `hits`: when each is struck; the light starts after `wait` s; `hue`: its colour. */
  lay(px: readonly number[], py: readonly number[], won: number, hits: readonly number[], wait: number, hue: number): void {
    this.trace(px, py, won);
    this.glow.tint = mixTint(hue, winLook.colors.white, this.paler);
    this.ball.tint = this.glow.tint;
    this.core.tint = mixTint(L.core.tint, this.glow.tint, L.core.hue);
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
    this.level = this.want = 1;
    this.out = -Infinity;
    this.beat = Infinity;
    this.going = true;
    this.visible = false;
  }
  private point(x: number): number {
    let i = 0;
    while (i < N - 1 && this.xs[i] < x) i++;
    return i;
  }
  /** it nearly goes out for the breath before the blow, which brings it back at once */
  dim(on: boolean): void {
    this.want = on ? L.calm : 1;
    if (!on) this.level = 1;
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
  /** it goes out; `slow`: its light runs out along its way, so many s */
  fade(slow = 0): void {
    if (!this.going || (this.runs && this.out > -Infinity && slow)) return;
    this.runs = slow > 0;
    this.outS = slow || R.flow.offS;
    this.out = 0;
  }
  /** gone at once */
  stop(): void {
    this.going = this.visible = this.head.visible = false;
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
    const leaving = this.out > -Infinity;
    if (leaving) this.out += dt;
    const gone = leaving ? clamp01(this.out / this.outS) : 0, a = this.runs ? 1 : 1 - gone;
    if (gone >= 1) return this.stop();
    this.visible = true;
    this.beat += dt;
    this.level = approach(this.level, this.want, 1 / (this.want === L.calm ? L.calmS : L.hideS), dt);
    const T = L.beat, S = L.swell, H = L.head, at = this.reach(), after = this.t - this.times[this.times.length - 1], m = Math.min(N - 1, Math.floor(at)), blow = Math.max(after < 0 ? 0 : Math.sin(Math.PI * clamp01(after / S.s)), Math.sin(Math.PI * clamp01(this.beat / S.s)));
    this.glow.visible = this.core.visible = this.level > 0.01; // not-look: under this it is not seen
    if (this.glow.visible) {
      this.unroll(this.runs ? outQuad(gone) * (N - 1) : 0, at, 1 + S.k * blow);
      this.glow.flow(this.t * L.run);
      this.core.flow(this.t * L.run);
    }
    this.glow.alpha = L.glow.a * (T.low + T.amp * Math.sin(this.t * T.w)) * this.level * a;
    this.core.alpha = L.core.a * this.level * a;
    const h = this.head;
    h.alpha = (1 - clamp01(after / H.offS)) * a;
    h.visible = h.alpha > 0;
    if (!h.visible) return;
    h.position.set(lerp(this.xs[m], this.xs[Math.min(N - 1, m + 1)], at - m), lerp(this.ys[m], this.ys[Math.min(N - 1, m + 1)], at - m));
    this.tail.rotation = Math.atan2(this.nx[m], -this.ny[m]);
    this.star.rotation = this.t * H.spin;
  }
  /** what of it is seen: from the point `from` to the point `to`; the rest lies folded at its ends */
  private unroll(from: number, to: number, wide: number): void {
    const S = L.strand, Y = L.sway, { glow, core, xs, ys, t } = this, h = (L.glow.w / 2) * wide, heart = (L.core.w / 2) * lerp(1, wide, S.swell), thin = (S.w / 2) * wide, amp = S.amp * lerp(1, wide, S.swell);
    for (let i = 0; i < N; i++) {
      const u = Math.max(from, Math.min(to, i)), j = Math.floor(u), k = Math.min(N - 1, j + 1), f = u - j, off = Math.min(1, Math.min(u - from, to - u) / 4), hang = Y.y * Math.sin(u * Y.k - t * Y.hz); // not-look: it ends in a point
      const nx = this.nx[j], ny = this.ny[j], x = lerp(xs[j], xs[k], f) + nx * hang, y = lerp(ys[j], ys[k], f) + ny * hang, q = this.thick[j] * off, turn = Math.sin(u * S.k - t * S.hz) * amp * off, other = Math.sin(u * S.k2 + t * S.hz2) * amp * off;
      glow.lace(i * 4, x, y, nx * h * q, ny * h * q);
      core.lace(i * 4, x, y, nx * heart * q, ny * heart * q);
      core.lace(STEP + i * 4, x + nx * turn, y + ny * turn, nx * thin * q, ny * thin * q);
      core.lace(2 * STEP + i * 4, x + nx * other, y + ny * other, nx * thin * q, ny * thin * q);
    }
    glow.send();
    core.send();
  }
  /** N points at even steps along the way through the middles of the cells: it comes into each of them level and leaves it so. Once a line, not a frame. */
  private trace(px: readonly number[], py: readonly number[], won: number): void {
    const kx = [-L.past, ...px.slice(0, won)], ky = [py[0], ...py.slice(0, won)], fx: number[] = [], fy: number[] = [];
    if (won >= px.length) {
      kx.push(R.stage.w + L.past);
      ky.push(py[won - 1]);
    }
    for (let i = 0; i < kx.length - 1; i++) {
      const ax = kx[i], ay = ky[i], bx = kx[i + 1], by = ky[i + 1], d = (bx - ax) * L.bend;
      for (let s = i ? 1 : 0; s <= FINE; s++) {
        const t = s / FINE, q = 1 - t, a = q * q * q, b = 3 * q * q * t, c = 3 * q * t * t, e = t * t * t;
        fx.push(a * ax + b * (ax + d) + c * (bx - d) + e * bx);
        fy.push((a + b) * ay + (c + e) * by);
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
