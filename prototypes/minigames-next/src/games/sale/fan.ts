// The great fan of cards of a won discount (reveal.ts): it leaps out of the blow shut, opens from the middle outwards card by card (a blade), each clicks into its
// place. The blades are springs tied to their neighbours, so a sign that strikes before it sends a wave through them; a light runs from edge to edge: at
// rest a blade is dimmed, the light only lifts it to its own colours, so it stays under what lies over it. Then it shuts behind the sum. Built once.
import { Container, type Sprite } from "pixi.js";
import { clamp01, lerp, mixTint, outBack, outQuad, smooth } from "../../fx/curves";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { spr } from "../reels/parts";

const CARDS = prizeLook.cards;
type Pull = readonly [number, number, number];
/** The numbers of a fan: the one behind the sum (prizeLook.born.fan), the great one of the hall (prizeLook.hall.fan). */
export interface FanLook {
  n: number; pivot: number; spread: number; most: number; click: number; turn: Pull; long: Pull;
  open: { at: number; lag: number; s: number; over: number; thin: number; short: number };
  breath: { a: number; hz: number; lag: number; all: number };
  /** a blade's colour at rest and in the light; how often the light runs, how long, how far past the edges, how narrow; a blade's flash as it opens */
  tints: readonly [number, number]; gleam: { every: number; s: number; a: number; wide: number; thin: number; open: number; fadeS: number };
  shut: { s: number; lag: number };
  /** it fires: how far its blades leap outwards (in the picture of one), s out, s back, how far past their place, how much later each pair */
  fire?: { far: number; upS: number; s: number; over: number; lag: number };
}
/** a spring's longest step, s */
const STEP = 0.011; // not-look: fine enough for the stiffest of them
/** a smaller change of a blade's light is not seen */
const LEAST = 0.012; // not-look: three steps of 255

export class Fan {
  readonly body = new Container({ label: "fan" });
  private readonly blades: Sprite[] = [];
  /** how much light each blade has now, 0..1; what all of them have at least */
  private readonly lit: Float32Array;
  glow = 0;
  /** the springs of each blade: aside (rad), outwards (a share of its length), and their speeds */
  private readonly turn: Float32Array;
  private readonly turnV: Float32Array;
  private readonly long: Float32Array;
  private readonly longV: Float32Array;
  private readonly open: Float32Array;
  private readonly mid: number;
  /** s since it fired */
  private fired = Infinity;
  /** `click`: the blade `i` has come to its place */
  constructor(private readonly F: FanLook, private readonly click: (i: number) => void) {
    const MID = (this.mid = (F.n - 1) / 2);
    this.turn = new Float32Array(F.n);
    this.turnV = new Float32Array(F.n);
    this.long = new Float32Array(F.n);
    this.longV = new Float32Array(F.n);
    this.open = new Float32Array(F.n);
    this.lit = new Float32Array(F.n);
    for (let i = 0; i < F.n; i++) {
      const s = spr(CARDS[Math.abs(Math.round(i - MID)) % CARDS.length]);
      s.anchor.set(0.5, F.pivot);
      s.tint = F.tints[0];
      this.blades.push(s);
    }
    // the middle one lies over the others
    for (let d = Math.ceil(MID); d >= 0; d--) for (const i of d ? [MID - d, MID + d] : [MID]) this.body.addChild(this.blades[i]);
  }
  /** how high its middle blade reaches */
  get tall(): number {
    return reelsLook.size[CARDS[0]]![1] * this.F.pivot;
  }
  start(): void {
    for (const a of [this.turn, this.turnV, this.long, this.longV, this.open]) a.fill(0);
    this.body.alpha = 1;
    this.fired = Infinity;
  }
  /** a great blow behind it: its blades leap outwards, from the middle on */
  fire(): void {
    this.fired = 0;
  }
  /** how far a blade `d` from the middle one stands out of its place */
  private leap(d: number): number {
    const { fire: H } = this.F;
    if (!H || this.fired === Infinity) return 0;
    const v = this.fired - d * H.lag;
    return v <= 0 ? 0 : v < H.upS ? H.far * outQuad(v / H.upS) : H.far * (1 - outBack((v - H.upS) / H.s, H.over));
  }
  set visible(on: boolean) {
    this.body.visible = on;
  }
  /** where a blade stands when the fan is open, rad from upright */
  at(i: number): number {
    return ((i - this.mid) / this.mid) * this.F.spread;
  }
  /** a blow before the blades round `a` (rad): aside from it and along them */
  strike(a: number, turn: number, long: number, wide: number): void {
    for (let i = 0; i < this.F.n; i++) {
      const d = (this.at(i) - a) / wide, k = Math.exp(-d * d);
      this.turnV[i] += turn * k * (d < 0 ? -1 : 1);
      this.longV[i] += long * k;
    }
  }
  /** `b`: s since the blow; `up`: s since it began to shut (below 0: it has not) */
  step(b: number, dt: number, up: number): void {
    for (let left = Math.min(dt, 0.066); left > 0; left -= STEP) this.spring(Math.min(left, STEP)); // not-look: a slow frame's longest
    this.fired += dt;
    const { F, mid: MID } = this, O = F.open, G = F.gleam, S = F.shut, B = F.breath, calm = smooth(0, 0.5, b - O.at - MID * O.lag - O.s) * (up < 0 ? 1 : 0); // not-look: it begins to breathe softly
    const run = ((b / G.every) % 1) * G.every / G.s, light = lerp(-G.wide, G.wide, run), all = 1 + B.all * Math.sin(b * B.hz) * calm;
    for (let i = 0; i < F.n; i++) {
      const d = Math.abs(i - MID), v = b - O.at - d * O.lag, u = clamp01(v / O.s), was = this.open[i];
      this.open[i] = u;
      if (was < CLICK && u >= CLICK) this.snap(i);
      const w = up < 0 ? 0 : smooth(0, S.s, up - (MID - d) * S.lag), o = outBack(u, O.over) * (1 - w), wide = lerp(O.thin, 1, Math.min(1, u * 2) * (1 - w * 0.6)); // not-look: shut they are seen edge on
      const s = this.blades[i];
      s.rotation = this.at(i) * o * all + this.turn[i] * o + calm * B.a * Math.sin(b * B.hz - i * B.lag);
      s.scale.set(wide, lerp(O.short, 1, Math.min(1, o)) * (1 + this.long[i]));
      const far = this.leap(d);
      s.position.set(far * Math.sin(s.rotation), -far * Math.cos(s.rotation));
      const x = (this.at(i) / F.spread - light) / G.thin, flash = u >= CLICK ? 1 - clamp01((v - CLICK * O.s) / G.fadeS) : 0;
      this.shine(i, Math.min(1, Math.max(this.glow, w) + G.a * Math.exp(-x * x) * calm + G.open * flash * flash));
    }
  }
  /** the blade `i` has so much light */
  private shine(i: number, k: number): void {
    if (Math.abs(k - this.lit[i]) < LEAST) return;
    this.lit[i] = k;
    this.blades[i].tint = mixTint(this.F.tints[0], this.F.tints[1], k);
  }
  /** a blade is in its place: it knocks its neighbours on */
  private snap(i: number): void {
    this.turnV[i] += this.F.click * Math.sign(i - this.mid);
    this.longV[i] += this.F.click;
    this.click(i);
  }
  private spring(dt: number): void {
    pull(this.turn, this.turnV, this.F.turn, this.F.most, dt);
    pull(this.long, this.longV, this.F.long, this.F.most, dt);
  }
}
/** the share of its way at which a blade first reaches its place */
const CLICK = 0.5;

/** One step of springs in a row, each tied to its neighbours. */
function pull(x: Float32Array, v: Float32Array, [k, drag, tie]: Pull, most: number, dt: number): void {
  const n = x.length;
  for (let i = 0; i < n; i++) v[i] += (-k * x[i] - drag * v[i] + tie * ((i ? x[i - 1] - x[i] : 0) + (i < n - 1 ? x[i + 1] - x[i] : 0))) * dt;
  for (let i = 0; i < n; i++) x[i] = Math.max(-most, Math.min(most, x[i] + v[i] * dt));
}
