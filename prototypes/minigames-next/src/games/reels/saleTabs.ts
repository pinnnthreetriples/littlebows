// The wine curtain of the way to the red page (saleWay.ts): two halves, each one net of points with its gold rope and fringe. It hangs by four springs from the rail to the hem,
// each with a way of its own: closed, the rail leads and the hem comes after; drawn up, the waist goes first and lifts the corner of the hem. A frame only moves the points.
// Look: design/parts/reelsWay.ts `cloth`, `ways`.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { wayLook } from "../../design/parts/reelsWay";
import { clamp01, lerp, smooth } from "../../fx/curves";
import { part, spr } from "./parts";

const V = wayLook.cloth, B = wayLook.beat, LINKS = V.links.length, CELLS = V.columns, NX = V.most * (CELLS + 1) + 3 + 2, NY = V.rows + 2; // not-look: the tiles', the tail's and the rope's columns
export type Drawn = keyof typeof wayLook.ways;

/** `side` 1 hangs from the left, -1 from the right. Origin: the screen's top left corner, units. */
class Half extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  /** where each column stands in the cloth, 0 (the side) .. 1 (the rope) */
  private readonly at = new Float32Array(NX);
  constructor(private readonly side: 1 | -1) {
    const uvs = new Float32Array(NX * NY * 2), idx: number[] = [], [from, to] = V.tile, wide = to - from;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const o = j * NX + i, tile = Math.floor(i / (CELLS + 1)), late = i - V.most * (CELLS + 1), last = j === NY - 1;
        uvs[o * 2] = tile < V.most ? from + (wide * (i % (CELLS + 1))) / CELLS : late < 3 ? lerp(to, V.tail, late / 2) : late === 3 ? V.tail : 1; // not-look: the tail's three columns, then the rope's
        uvs[o * 2 + 1] = last ? 1 : (V.hem * Math.min(j, V.rows)) / V.rows;
        // two pieces that lie side by side share no column
        const seam = tile < V.most ? i % (CELLS + 1) === CELLS : late === 2 || late === 4; // not-look: as above
        if (!last && !seam) idx.push(o, o + 1, o + NX, o + NX, o + 1, o + NX + 1);
      }
    const geometry = new MeshGeometry({ positions: new Float32Array(NX * NY * 2), uvs, indices: new Uint32Array(idx) });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_wine") });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** `tiles` of it are enough for this screen: the others lie folded at its side */
  tiles(n: number): void {
    const [from, to] = V.tile, wide = to - from, tail = V.tail - to, all = n * wide + tail;
    for (let i = 0; i < NX; i++) {
      const tile = Math.floor(i / (CELLS + 1)), late = i - V.most * (CELLS + 1);
      const left = tile < V.most ? tail + wide * (V.most - tile - (i % (CELLS + 1)) / CELLS) : late < 3 ? tail * (1 - late / 2) : 0; // not-look: the tail's three columns
      this.at[i] = Math.max(0, 1 - left / all);
    }
  }
  /** `reach`: how far the leading edge is drawn at each row, units; `lift`: how far up its corner is */
  hang(reach: Float32Array, screen: number, tall: number, t: number, wave: number, lift: number): void {
    const { pos, at, side } = this, body = tall - V.fringe;
    for (let j = 0, o = 0; j < NY; j++) {
      const v = Math.min(j, V.rows) / V.rows, far = reach[Math.min(j, V.rows)], rope = Math.min(Math.max(far, 0), V.rope), cloth = far - rope, up = lift * Math.max(0, v - V.from), y = v * body + (j === NY - 1 ? V.fringe : 0) - V.over, stir = wave * clamp01(far / V.shade.w); // not-look: pressed to its side it is still
      for (let i = 0; i < NX; i++, o += 2) {
        const s = at[i], end = i === NX - 1 ? rope : 0, ripple = Math.sin(s * V.folds + v * V.slant - t * V.hz) * stir * v * Math.sin(Math.PI * s), x = s * cloth + end + ripple;
        pos[o] = side > 0 ? x : screen - x;
        pos[o + 1] = y - up * s * s + V.scallop * v * Math.sin(s * V.folds + t * V.hz) * (stir / V.waveMost);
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

export class Tabs extends Container {
  private readonly halves = [new Half(1), new Half(-1)];
  private readonly shades: Sprite[] = [spr("rl_shade"), spr("rl_shade")];
  private readonly dusk: Sprite[] = [spr("rl_shade"), spr("rl_shade")];
  private readonly pool = spr("rl_glow");
  private w = 0;
  private h = 0;
  private readonly at = new Float32Array(LINKS);
  private readonly speed = new Float32Array(LINKS);
  private readonly from = new Float32Array(LINKS);
  private readonly reach = new Float32Array(V.rows + 1);
  private way: Drawn = "part";
  private s = 0;
  private t = 0;
  /** the blow of a beat before it, 1 → 0: its light flares, its folds shiver */
  blow = 0;
  /** the two halves have met since they were last sent (once) */
  met = false;
  constructor() {
    super({ label: "tabs" });
    for (const s of this.shades) s.alpha = V.shade.a;
    for (const s of this.dusk) s.tint = V.dusk.tint;
    this.pool.tint = V.pool.tint;
    this.pool.blendMode = "add";
    this.addChild(...this.shades, ...this.halves, ...this.dusk, this.pool);
    this.eventMode = "none";
    this.visible = false;
  }
  /** the whole screen, `w` × `h` units */
  fit(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const n = Math.max(1, Math.min(V.most, Math.round(w / 2 / V.wide))); // not-look: half of the screen
    for (const half of this.halves) half.tiles(n);
    for (const s of this.shades) {
      s.y = h / 2;
      s.setSize(V.shade.w, h * V.shade.h);
    }
    this.dusk.forEach((s, i) => {
      s.position.set(w / 2, i ? h : 0);
      s.setSize(w * V.dusk.w, V.dusk.h[i]);
    });
    this.pool.position.set(w / 2, h * V.pool.y);
    this.pool.setSize(V.pool.w, V.pool.h);
    this.drape();
  }
  send(way: Drawn): void {
    this.way = way;
    this.s = 0;
    this.from.set(this.at);
    this.met = false;
    this.visible = true;
  }
  /** it is out of sight, at rest */
  gone(): void {
    this.at.fill(0);
    this.speed.fill(0);
    this.way = "part";
    this.from.fill(0);
    this.visible = false;
  }
  private get closing(): boolean {
    return this.way === "close" || this.way === "cover";
  }
  /** how far it is drawn over the screen, 0..1 */
  get shut(): number {
    return Math.min(this.at[0], this.at[1], this.at[2], this.at[3]); // not-look: its links
  }
  step(dt: number): void {
    if (!this.visible) return;
    const { at, speed, from } = this, W = wayLook.ways[this.way], to = this.closing ? 1 : -0.1; // not-look: over the middle, past the side
    this.t += dt;
    this.blow = Math.max(0, this.blow - dt * B.off * this.blow);
    for (let left = Math.min(dt, V.longest); left > 0; left -= V.tick) {
      const d = Math.min(left, V.tick);
      this.s += d;
      for (let i = 0; i < LINKS; i++) {
        const u = clamp01((this.s - W.at[i]) / W.s), goal = lerp(from[i], to, u * u * (3 - 2 * u)), L = V.links[i];
        speed[i] += ((goal - at[i]) * L[0] - speed[i] * L[1]) * d;
        at[i] += speed[i] * d;
        if (at[i] <= 1) continue;
        at[i] = 1;
        if (speed[i] > 0) speed[i] *= -V.bounce;
        if (!i) this.met = true;
      }
    }
    if (!this.closing && this.at.every(out)) return this.gone();
    this.drape();
  }
  private drape(): void {
    const { at, speed, reach, w, h } = this, half = w / 2 + V.past, low = Math.abs(speed[LINKS - 1]), wave = Math.min(V.waveMost, V.idle + low * V.wave + this.blow * B.shiver), up = this.way === "rise" ? clamp01(1 - at[1]) : 0;
    for (let j = 0; j <= V.rows; j++) {
      const q = (j / V.rows) * (LINKS - 1), k = Math.min(LINKS - 2, Math.floor(q)), u = q - k, a = at[k], b = at[k + 1], m0 = k ? (b - at[k - 1]) / 2 : b - a, m1 = k < LINKS - 2 ? (at[k + 2] - a) / 2 : b - a, u2 = u * u, u3 = u2 * u;
      reach[j] = half * Math.min(1, (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * m1); // not-look: Hermite's numbers
    }
    const lift = V.swag * h * up;
    this.halves[0].hang(reach, w, h + V.over, this.t, wave, lift);
    this.halves[1].hang(reach, w, h + V.over, this.t, wave, lift);
    const edge = reach[V.rows >> 1], dark = smooth(0.6, 1, this.shut); // not-look: it comes as the cloth is nearly shut
    this.shades[0].x = edge;
    this.shades[1].x = w - edge;
    for (const s of this.shades) s.alpha = V.shade.a * smooth(0, V.shade.w, edge) * (1 - smooth(0.85, 1, edge / half)); // not-look: gone at both ends
    for (const s of this.dusk) s.alpha = dark * V.dusk.a;
    this.pool.alpha = dark * V.pool.a * (1 + V.pool.sway * Math.sin(this.t * V.pool.hz) + this.blow * B.flare);
    this.pool.visible = dark > 0;
  }
}
const out = (v: number): boolean => v < -0.02; // not-look: past the side
