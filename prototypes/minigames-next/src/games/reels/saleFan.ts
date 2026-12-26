// The great fan of cards of a won discount (saleReveal.ts): it leaps out of the blow shut, opens from the middle outwards card by card (a blade), each clicks into its
// place. The blades are springs tied to their neighbours, so a sign that strikes before it sends a wave through them; a light runs from edge to edge: at
// rest a blade is dimmed, the light only lifts it to its own colours, so it stays under what lies over it. Built once.
import { Container, type Sprite } from "pixi.js";
import { clamp01, lerp, mixTint, outBack, smooth } from "../../fx/curves";
import { prizeLook } from "../../design/parts/reelsPrize";
import { spr } from "./parts";

const CARDS = prizeLook.cards;
type Pull = readonly [number, number, number];
/** The numbers of the fan (prizeLook.born.fan). */
export interface FanLook {
  n: number; pivot: number; spread: number; most: number; click: number; turn: Pull; long: Pull;
  open: { at: number; lag: number; s: number; over: number; thin: number; short: number };
  breath: { a: number; hz: number; lag: number; all: number };
  /** a blade's colour at rest and in the light; how often the light runs, how long, how far past the edges, how narrow; a blade's flash as it opens */
  tints: readonly [number, number]; gleam: { every: number; s: number; a: number; wide: number; thin: number; open: number; fadeS: number };
}
/** a spring's longest step, s */
const STEP = 0.011; // not-look: fine enough for the stiffest of them
/** a smaller change of a blade's light is not seen */
const LEAST = 0.012; // not-look: three steps of 255

export class Fan {
  readonly body = new Container({ label: "fan" });
  private readonly blades: Sprite[] = [];
  /** how much light each blade has now, 0..1 */
  private readonly lit: Float32Array;
  /** the springs of each blade: aside (rad), outwards (a share of its length), and their speeds */
  private readonly turn: Float32Array;
  private readonly turnV: Float32Array;
  private readonly long: Float32Array;
  private readonly longV: Float32Array;
  private readonly open: Float32Array;
  private readonly mid: number;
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
  start(): void {
    for (const a of [this.turn, this.turnV, this.long, this.longV, this.open]) a.fill(0);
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
  /** `b`: s since the blow */
  step(b: number, dt: number): void {
    for (let left = Math.min(dt, 0.066); left > 0; left -= STEP) this.spring(Math.min(left, STEP)); // not-look: a slow frame's longest
    const { F, mid: MID } = this, O = F.open, G = F.gleam, B = F.breath, calm = smooth(0, 0.5, b - O.at - MID * O.lag - O.s); // not-look: it begins to breathe softly
    const run = ((b / G.every) % 1) * G.every / G.s, light = lerp(-G.wide, G.wide, run), all = 1 + B.all * Math.sin(b * B.hz) * calm;
    for (let i = 0; i < F.n; i++) {
      const d = Math.abs(i - MID), v = b - O.at - d * O.lag, u = clamp01(v / O.s), was = this.open[i];
      this.open[i] = u;
      if (was < CLICK && u >= CLICK) this.snap(i);
      const o = outBack(u, O.over), wide = lerp(O.thin, 1, Math.min(1, u * 2)); // not-look: shut they are seen edge on
      const s = this.blades[i];
      s.rotation = this.at(i) * o * all + this.turn[i] * o + calm * B.a * Math.sin(b * B.hz - i * B.lag);
      s.scale.set(wide, lerp(O.short, 1, Math.min(1, o)) * (1 + this.long[i]));
      const x = (this.at(i) / F.spread - light) / G.thin, flash = u >= CLICK ? 1 - clamp01((v - CLICK * O.s) / G.fadeS) : 0;
      this.shine(i, Math.min(1, G.a * Math.exp(-x * x) * calm + G.open * flash * flash));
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
