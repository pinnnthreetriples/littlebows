// A symbol that stirs: its picture on a net of points, each kind bending the net its own way (the horse rides, the fan folds and opens, the
// horn swells…). It takes the picture's place in the cell for the time it moves. The net is small enough to go in one batch with the symbols.
import { Mesh, MeshGeometry, type Sprite } from "pixi.js";
import type { Sym } from "../../design/parts/reels";
import { lifeLook } from "../../design/parts/reelsField";
import { bell, clamp01, lerp, outBack, smooth, TAU } from "../../fx/curves";

const S = lifeLook.stir, N = 9; // not-look: points a side: 81 of them, under the hundred a batch takes
export type Stirring = keyof typeof S;
export const stirs = (id: Sym): id is Stirring => id in S;

/** the net's points at rest, shares of the picture from its middle */
const RESTX = new Float32Array(N * N), RESTY = new Float32Array(N * N);
for (let i = 0; i < N * N; i++) {
  RESTX[i] = (i % N) / (N - 1) - 0.5;
  RESTY[i] = Math.floor(i / N) / (N - 1) - 0.5;
}
function net(): MeshGeometry {
  const idx = new Uint32Array((N - 1) * (N - 1) * 6), uvs = new Float32Array(2 * N * N); // not-look: two triangles a square
  for (let i = 0; i < N * N; i++) {
    uvs[2 * i] = RESTX[i] + 0.5;
    uvs[2 * i + 1] = RESTY[i] + 0.5;
  }
  let k = 0;
  for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) for (const v of [0, 1, N, N, 1, N + 1]) idx[k++] = r * N + c + v;
  const g = new MeshGeometry({ positions: new Float32Array(2 * N * N), uvs, indices: idx });
  g.batchMode = "batch";
  return g;
}

export class Puppet extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private id: Stirring = "horse";
  private w = 1;
  private h = 1;
  private t = 0;
  /** where the point asked about stands now */
  private px = 0;
  private py = 0;
  /** how far the fan is open now */
  private fold = 1;
  /** how much of its own outline it still fills (a folded fan throws less) */
  cast = 1;
  constructor(s: Sprite) {
    super({ geometry: net(), texture: s.texture });
    this.pos = this.geometry.getBuffer("aPosition").data as Float32Array;
    this.label = "puppet";
    this.visible = false;
  }
  /** it stands in for `s` */
  play(id: Stirring, s: Sprite): void {
    this.id = id;
    this.texture = s.texture;
    this.w = s.texture.width;
    this.h = s.texture.height;
    this.scale.copyFrom(s.scale);
    this.t = 0;
    this.visible = true;
    this.pose();
  }
  /** s since it began */
  get age(): number {
    return this.t;
  }
  /** true when it has come to rest */
  step(dt: number): boolean {
    this.t += dt;
    if (this.t >= S[this.id].s) {
      this.visible = false;
      return true;
    }
    this.pose();
    return false;
  }
  private pose(): void {
    const p = this.pos, u = clamp01(this.t / S[this.id].s);
    this.fold = this.id === "fan" ? folded(u) : 1;
    this.cast = clamp01(1 - 2 * (1 - this.fold));
    for (let i = 0; i < N * N; i++) {
      this.px = RESTX[i] * this.w;
      this.py = RESTY[i] * this.h;
      this.bend(RESTX[i], RESTY[i], u);
      p[2 * i] = this.px;
      p[2 * i + 1] = this.py;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  private bend(x: number, y: number, u: number): void {
    switch (this.id) {
      case "horse": return this.horse(x, u);
      case "fan": return this.fan(y, u);
      case "key": return this.key(u);
      case "rose": return this.rose(x, y, u);
      case "gram": return this.gram(x, y, u);
      case "masks": return this.masks(x, u);
      case "seven": return this.seven(y, u);
    }
  }
  /** turns the point by `a` about a place on the picture (units from its middle) */
  private turn(a: number, cx: number, cy: number): void {
    const c = Math.cos(a), s = Math.sin(a), dx = this.px - cx, dy = this.py - cy;
    this.px = cx + dx * c - dy * s;
    this.py = cy + dx * s + dy * c;
  }
  private horse(x: number, u: number): void {
    const H = S.horse, calm = Math.sqrt(bell(u)), a = u * H.beats * TAU, head = smooth(H.nodX, H.nodX * 3, x), tail = smooth(H.tailX, H.tailX * 2, x);
    if (head > 0) this.turn(H.nod * head * calm * Math.sin(a - 1), H.nodX * this.w, -H.nodX * this.h);
    this.py += H.tail * tail * calm * Math.sin(a - 2);
    this.turn(H.rock * calm * Math.sin(a), 0, 0);
    this.py -= H.up * calm * Math.sin(a + 1);
  }
  private fan(y: number, u: number): void {
    const F = S.fan, cx = F.x * this.w, cy = F.y * this.h, above = 1 - smooth(F.y - F.blend, F.y + F.blend, y);
    if (above > 0) {
      const dx = this.px - cx, dy = this.py - cy, r = Math.hypot(dx, dy) * lerp(1, 1 + F.wide * bell((u - F.at) / F.open), above), a = Math.atan2(dx, -dy) * lerp(1, this.fold, above);
      this.px = cx + r * Math.sin(a);
      this.py = cy - r * Math.cos(a);
    }
    const t = (u - F.at) * F.s;
    if (above < 1) this.turn((1 - above) * F.swing * (t < 0 ? 0 : (1 - u) * Math.exp(-t * F.damp) * Math.sin(t * F.hz)), cx, cy);
  }
  private key(u: number): void {
    const K = S.key;
    this.turn(u < 0.5 ? K.turn * smooth(0, 0.5, u) : lerp(K.turn, -K.back, smooth(0.5, 0.8, u)) + K.back * smooth(0.8, 1, u), 0, 0); // not-look: there, back past its place, home
  }
  private rose(x: number, y: number, u: number): void {
    const F = S.rose, dx = x - F.x, dy = ((y - F.y) * this.h) / this.w, d = Math.hypot(dx, dy) / F.r, k = d < 1 ? F.grow * hump01(u) * (1 - d * d) ** 2 : 0;
    this.px += dx * this.w * k;
    this.py += dy * this.w * k;
    if (y > 0) this.px += F.leaf * this.w * Math.sin(TAU * u) * bell(u) * bell(2 * y) * bell(x + 0.5);
  }
  private gram(x: number, y: number, u: number): void {
    const G = S.gram, calm = Math.min(1, 4 * bell(u)), beat = Math.sin(u * G.beats * TAU) * calm, dx = x - G.x, dy = ((y - G.y) * this.h) / this.w, d = Math.hypot(dx, dy) / G.r;
    const k = d < 1 ? G.swell * beat * (1 - d * d) : 0;
    this.px += dx * this.w * k;
    this.py += dy * this.w * k;
    this.py = this.h / 2 - (this.h / 2 - this.py) * (1 - G.bounce * beat);
    this.px += G.sway * this.w * (0.5 - y) * calm * Math.sin((u * G.beats * TAU) / 2) * 0.5;
  }
  private masks(x: number, u: number): void {
    // the merry one leans over to the sad one, which answers a little later
    const M = S.masks, right = smooth(M.x - M.blend, M.x + M.blend, x), q = clamp01(u * (1 + M.late) - M.late * right), a = Math.sin(TAU * q) * Math.sqrt(bell(q));
    this.turn(M.turn * a * (2 * right - 1) * -1, lerp(-M.foot, M.foot, right) * this.w, M.foot * this.h);
    this.py += M.up * a * (2 * right - 1);
  }
  private seven(y: number, u: number): void {
    const V = S.seven, up = 0.5 - y, k = V.tall * Math.sin(TAU * u) * bell(u);
    this.py = this.h / 2 - up * this.h * (1 + k * 2);
    this.px *= 1 - k;
    this.px += V.lean * this.h * up * Math.sin(TAU * u - 0.5) * bell(u);
  }
}
/** the fan folds, then snaps open, a little past its width */
function folded(u: number): number {
  const F = S.fan;
  if (u < F.at) return lerp(1, F.fold, smooth(0, F.at, u));
  return u < F.at + F.open ? lerp(F.fold, 1, outBack((u - F.at) / F.open)) : 1;
}
const hump01 = (u: number): number => bell(u) * (1 - 0.25 * bell(3 * u)); // not-look: a breath with a catch in it
