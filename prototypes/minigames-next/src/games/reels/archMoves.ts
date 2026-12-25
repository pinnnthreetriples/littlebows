// How the parts of the arch with «WIN» move (the numbers: design/parts/reelsArchMoves.ts; the pictures that follow them: archRig.ts): only numbers, no pictures, so that it can be tried without a screen.
// It hears of everything through the console (`Feels` in deskMoves.ts) and answers with parts of its own: wings, palmettes, scrolls, the carving of the board, the crown, swags, drops, rope, beads, stars, stones,
// the great ruby's heart, the word.
import { archMoves as M, type LimbLook } from "../../design/parts/reelsArchMoves";
import type { Moment } from "../../design/parts/reelsDeskMoves";
import { reelsLook } from "../../design/parts/reels";
import { approach, clamp01, lerp, mod, TAU } from "../../fx/curves";
import { type Feels, Hanging, Springs } from "./deskMoves";

const REELS = reelsLook.cols.length, HALF = Math.PI;
const by = (p: readonly [number, number], u: number): number => lerp(p[0], p[1], clamp01(u));
/** how much of a blow at `from` is felt at `x`, 0..1 */
const near = (x: number, from: number, wide: number): number => 1 / (1 + ((x - from) / wide) ** 2);

/** the two parts of a kind, or the crown alone: how far each is open */
export class Limbs {
  readonly open: Springs;
  private round = 0;
  constructor(readonly look: LimbLook, private readonly xs: readonly number[]) {
    this.open = new Springs(xs.length, look.spring);
  }
  throw(v: number, after = 0): void {
    for (let i = 0; i < this.xs.length; i++) this.open.throw(i, v, after);
  }
  blow(x: number, k: number): void {
    for (let i = 0; i < this.xs.length; i++) this.open.throw(i, this.look.blow * k * near(this.xs[i], x, M.swags.near));
  }
  /** where they are at once */
  set(v: number): void {
    this.open.x.fill(v);
  }
  step(dt: number, now: Moment, folded: boolean): void {
    const { look: L, open } = this, n = open.n;
    this.round = (this.round + L.hz[now] * dt) % 1;
    // the two never breathe quite as one
    for (let i = 0; i < n; i++) open.to[i] = folded ? M.folded : L.at[now] + L.breath[now] * Math.sin(TAU * (this.round + (i / n) * 0.3)); // not-look: a third of a round apart
    open.step(dt);
  }
  at(i: number): number {
    return Math.max(this.look.most[0], Math.min(this.look.most[1], this.open.x[i]));
  }
}

/** Where the parts stand, units of the stage: a blow is felt by what is near it, a wave comes to each in its own time. `gems`: whatever shines, the great ruby apart */
export interface ArchPlaces { readonly x: number; readonly reels: readonly number[]; readonly wings: readonly number[]; readonly palms: readonly number[]; readonly scrolls: readonly number[]; readonly sides: readonly number[]; readonly swags: readonly number[]; readonly drops: readonly number[]; readonly stars: readonly number[]; readonly gems: readonly number[] }

export class ArchMoves implements Feels {
  now: Moment = "rest";
  readonly wings: Limbs;
  readonly palms: Limbs;
  readonly scrolls: Limbs;
  readonly sides: Limbs;
  readonly crown: Limbs;
  private readonly limbs: readonly Limbs[];
  /** how the crown leans to the side a blow came from */
  readonly tilt = new Springs(1, M.crown.spring);
  readonly swags: Hanging;
  readonly drops: Hanging;
  readonly rope = new Springs(1, M.rope.spring);
  hum = 0;
  /** how far each star has turned over, rad */
  readonly coins: Springs;
  private readonly flipIn: Float32Array;
  private flipT = 0;
  private flip = 0;
  /** how far the lights over the beads have run, units; how bright they are */
  glint = 0;
  bright = 0;
  readonly gems: Float32Array;
  private readonly lit: Float32Array;
  private readonly litIn: Float32Array;
  /** how brightly the great ruby burns, how much it swells, how dark it is */
  heart = 0;
  dull = 0;
  private hot = 0;
  private beatT = 0;
  private low = 0;
  /** how far the middle of the arch has given, units; how much bigger the word is than it stands */
  readonly body = new Springs(1, M.body.spring);
  readonly word = new Springs(1, M.word.spring);
  /** s since the word was slammed on its board */
  slammed = Infinity;
  private folded = false;
  private ropeV = 0;
  private glintV = 0;
  private clock = 0;
  private gemT = 0;
  private waves = 0;
  private waveIn = 0;
  private share = 0;
  constructor(private readonly at: ArchPlaces) {
    this.wings = new Limbs(M.wings, at.wings);
    this.palms = new Limbs(M.palms, at.palms);
    this.scrolls = new Limbs(M.scrolls, at.scrolls);
    this.sides = new Limbs(M.sides, at.sides);
    this.crown = new Limbs(M.crown, [at.x]);
    this.limbs = [this.wings, this.palms, this.scrolls, this.sides, this.crown];
    this.swags = new Hanging(M.swags, at.swags, at.x);
    this.drops = new Hanging(M.drops, at.drops, at.x);
    this.coins = new Springs(at.stars.length, M.flips.spring);
    this.flipIn = new Float32Array(at.stars.length).fill(Infinity);
    this.gems = new Float32Array(at.gems.length);
    this.lit = new Float32Array(at.gems.length);
    this.litIn = new Float32Array(at.gems.length).fill(Infinity);
  }

  // ---- what happens ----
  /** on its way in and out everything is folded; `at`: at once */
  fold(at: boolean): void {
    this.folded = true;
    if (at) for (const l of this.limbs) l.set(M.folded);
  }
  /** the arch and the console clap shut: all that was folded bursts open, all that hangs is thrown */
  clap(): void {
    const C = M.clap;
    this.folded = false;
    for (const l of this.limbs) l.throw(l === this.scrolls ? -C.limb : C.limb);
    this.swags.throw(C.swag, C.cord);
    this.drops.throw(C.drop, C.cord);
    this.rope.throw(0, M.rope.clap * M.rope.spring.damp);
    this.body.throw(0, M.body.clap);
    this.word.throw(0, M.word.clap);
    this.hot = M.heart.win;
    this.flipAll();
    this.flare(M.wave.gems);
  }
  /** the reels start */
  go(): void {
    this.folded = false;
    this.waves = 0;
    for (const l of this.limbs) l.throw(l.look.tap[1]);
    this.swags.throw(M.swags.tap[1], M.swags.cord.tap[1]);
    this.drops.throw(M.drops.tap[1], M.drops.cord.tap[1]);
    this.body.throw(0, -M.body.tap[0]);
    this.hot = Math.max(this.hot, M.heart.tap[1]);
  }
  /** the reel `i` has struck: what is over it feels the blow, the last one is felt by all; `k`: how hard */
  struck(i: number, k: number): void {
    const { at } = this, x = at.reels[i], hard = k * (i === REELS - 1 ? M.body.last : 1);
    for (const l of this.limbs) l.blow(x, hard);
    this.swags.blow(x, hard);
    this.drops.blow(x, hard);
    this.tilt.throw(0, (x < at.x ? 1 : -1) * M.crown.blow * k * 0.5); // not-look: half of what lifts it
    this.rope.throw(0, -M.rope.jam * M.rope.spring.damp * hard * 0.5); // not-look: the last blow stops it
    this.body.throw(0, M.body.blow * hard);
    this.word.throw(0, M.word.blow * hard);
    this.hot = Math.max(this.hot, M.heart.blow * hard);
    for (let c = 0; c < at.stars.length; c++) if (Math.abs(at.stars[c] - x) < M.flips.near) this.turnOver(c, 0);
    for (let g = 0; g < at.gems.length; g++) this.light(g, M.gems.blow * k * near(at.gems[g], x, M.gems.near), 0);
  }
  /** the heart of the wait: all of it flinches, the ruby flashes */
  beat(): void {
    for (const l of this.limbs) l.throw(l.look.beat);
    this.body.throw(0, M.body.beat);
    this.hot = Math.max(this.hot, M.heart.wait);
    this.flare(M.gems.beat);
  }
  /** a tap that winds the watch, `u` wound: it shakes the whole arch, the harder the more it is wound */
  tap(u: number): void {
    const { at } = this;
    for (const l of this.limbs) l.throw(by(l.look.tap, u));
    this.swags.throw(by(M.swags.tap, u), by(M.swags.cord.tap, u));
    this.drops.throw(by(M.drops.tap, u), by(M.drops.cord.tap, u));
    this.rope.to[0] += by(M.rope.tap, u);
    this.body.throw(0, by(M.body.tap, u));
    this.word.throw(0, by(M.word.tap, u));
    this.hot = Math.max(this.hot, by(M.heart.tap, u));
    this.flipAll();
    for (let g = 0; g < at.gems.length; g++) this.light(g, lerp(0.5, 1, u), this.far(at.gems[g])); // not-look: half of it at the first tap
  }
  /** a win, `share` of the greatest, 0..1: waves go out from the ruby */
  win(share: number): void {
    this.share = share;
    this.waves = 1 + Math.round(share * (M.wave.n - 1));
    this.waveIn = 0;
  }
  /** nothing has come: it folds */
  lose(): void {
    this.waves = 0;
    this.rope.to[0] += M.rope.loss;
    for (const l of this.limbs) l.throw(-l.look.tap[0]);
  }
  /** the word is slammed on its board: all of the arch feels it */
  slam(): void {
    this.slammed = 0;
    this.word.x[0] = M.word.from;
    this.word.throw(0, -M.word.from / 0.03); // not-look: it is on the board within two frames
    this.body.throw(0, M.body.slam, 0.03); // not-look: as it strikes
    this.crown.throw(M.crown.win, 0.03); // not-look: as above
  }

  // ---- every frame ----
  /** `pace`: how fast the reels run, 0..1; `hits`: how many of them stand */
  step(dt: number, pace: number, hits: number): void {
    const { now, folded } = this, R = M.rope;
    this.clock += dt;
    this.slammed += dt;
    if (this.waves && (this.waveIn -= dt) <= 0) this.wave();
    for (let i = 0; i < this.limbs.length; i++) this.limbs[i].step(dt, now, folded);
    this.tilt.step(dt);
    this.swags.step(dt, now, pace);
    this.drops.step(dt, now, pace);
    this.body.step(dt);
    this.word.step(dt);
    const run = now === "run" ? (hits < REELS ? Math.max(0.35, pace) : 0) : 1; // not-look: never slower than that while the reels run
    this.ropeV = approach(this.ropeV, R.v[now] * run, R.follow, dt);
    this.rope.to[0] += this.ropeV * dt;
    this.rope.step(dt);
    this.hum = approach(this.hum, now === "wait" ? R.taut.y : 0, R.taut.off, dt);
    this.glintV = approach(this.glintV, M.glints.v[now], M.glints.rate, dt);
    this.glint += this.glintV * dt;
    this.bright = approach(this.bright, folded ? 0 : M.glints.a[now], M.glints.rate, dt);
    this.over(dt, run);
    this.burn(dt);
    this.pulse(dt);
  }
  private wave(): void {
    const { at } = this, k = lerp(0.6, 1, this.share); // not-look: a small win: a softer one
    this.waves--;
    this.waveIn = M.wave.every;
    for (const l of this.limbs) l.throw(l.look.win * k);
    this.swags.throw(M.swags.tap[1] * k, M.swags.cord.win * k);
    this.drops.throw(M.drops.tap[1] * k, M.drops.cord.win * k);
    this.hot = M.heart.win * k;
    this.flipAll();
    for (let g = 0; g < at.gems.length; g++) this.light(g, M.wave.gems * k, this.far(at.gems[g]));
  }
  /** how far the rope is out of its line at the share `u` of its way to the crest */
  string(u: number): number {
    return this.hum * Math.sin(HALF * u) * Math.sin(this.clock * TAU * M.rope.taut.hz);
  }
  private over(dt: number, run: number): void {
    const { coins, flipIn, now } = this, n = coins.n;
    this.flipT += dt * run;
    if (this.flipT > M.flips.every[now]) {
      this.flipT = 0;
      this.flip = (this.flip + (now === "rest" || now === "none" ? 3 : 1)) % n; // not-look: at rest not one beside the last
      this.turnOver(this.flip, 0);
    }
    for (let i = 0; i < n; i++)
      if (flipIn[i] < Infinity && (flipIn[i] -= dt) <= 0) {
        flipIn[i] = Infinity;
        coins.to[i] += TAU;
      }
    coins.step(dt);
  }
  private turnOver(i: number, after: number): void {
    // one that is still turning finishes first
    if (this.coins.to[i] - this.coins.x[i] < HALF) this.flipIn[i] = Math.min(this.flipIn[i], after);
  }
  private flipAll(): void {
    for (let i = 0; i < this.coins.n; i++) this.turnOver(i, this.far(this.at.stars[i]));
  }
  private burn(dt: number): void {
    const { gems, lit, litIn, now } = this, G = M.gems, t = (this.gemT = (this.gemT + G.hz[now] * dt) % 1);
    for (let i = 0; i < gems.length; i++) {
      if (litIn[i] < Infinity && (litIn[i] -= dt) <= 0) {
        lit[i] = 1;
        litIn[i] = Infinity;
      }
      lit[i] = approach(lit[i], 0, G.fade, dt);
      const w = (0.5 + 0.5 * Math.sin(TAU * (t - i * G.apart))) ** G.sharp; // not-look: from nothing to all of it
      gems[i] = approach(gems[i], clamp01(G.base[now] + G.amp[now] * w), G.follow, dt);
    }
  }
  /** two beats and a rest */
  private pulse(dt: number): void {
    const { now } = this, H = M.heart, s = H.s[now];
    this.beatT = s < Infinity ? mod(this.beatT + dt / s, 1) : 0;
    const t = this.beatT * (s < Infinity ? s : 0), beat = Math.exp(-(((t - H.at[0]) / H.soft) ** 2)) + H.second * Math.exp(-(((t - H.at[1]) / H.soft) ** 2));
    this.hot = approach(this.hot, 0, H.fade, dt);
    this.low = approach(this.low, H.low[now], H.rate, dt);
    this.dull = approach(this.dull, now === "loss" || now === "none" ? 1 : now === "wait" ? 0.6 : 0, H.rate, dt); // not-look: a share of the darkest
    this.heart = this.low + this.hot + H.beat[now] * beat;
  }
  /** how brightly the stone `i` burns with what has struck it, 0..1 */
  glow(i: number): number {
    return Math.min(1, this.gems[i] + this.lit[i]);
  }
  private light(i: number, k: number, after: number): void {
    if (after <= 0) this.lit[i] = Math.max(this.lit[i], k);
    else this.litIn[i] = after;
  }
  private flare(k: number): void {
    for (let g = 0; g < this.lit.length; g++) this.light(g, k, 0);
  }
  private far(x: number): number {
    return Math.abs(x - this.at.x) / M.wave.v;
  }
}
