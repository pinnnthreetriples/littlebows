// How the parts of the console move (the numbers: design/parts/reelsDeskMoves.ts; the pictures that follow them: deskRig.ts): only numbers, no pictures, so that it can be tried without a screen.
// What goes on is one `Moment`; the clockwork, the petals, the rope, the scrolls, the tassels and the small stones each answer it in their own way, and each answers a blow, a beat, a tap, a win on its own.
import { movesLook, type Moment } from "../../design/parts/reelsDeskMoves";
import { reelsLook } from "../../design/parts/reels";
import { approach, clamp01, lerp, mod, TAU } from "../../fx/curves";

const M = movesLook, REELS = reelsLook.cols.length, LONG = 0.033; // not-look: a long frame does not throw a spring
type Pair = readonly [number, number];
const by = (p: Pair, u: number): number => lerp(p[0], p[1], clamp01(u));

/** Many springs of one kind: where each is, how fast, where it wants to be; a throw may come a little later (a wave that is on its way to it). */
export class Springs {
  readonly x: Float32Array;
  readonly to: Float32Array;
  private readonly v: Float32Array;
  private readonly due: Float32Array;
  private readonly late: Float32Array;
  constructor(readonly n: number, private readonly k: { readonly stiff: number; readonly damp: number }) {
    this.x = new Float32Array(n);
    this.to = new Float32Array(n);
    this.v = new Float32Array(n);
    this.due = new Float32Array(n);
    this.late = new Float32Array(n).fill(Infinity);
  }
  throw(i: number, v: number, after = 0): void {
    if (after <= 0) this.v[i] += v;
    else {
      // two on their way at once: the one that comes first is felt now
      if (this.late[i] < Infinity) this.v[i] += this.due[i];
      this.due[i] = v;
      this.late[i] = after;
    }
  }
  step(dt: number): void {
    const { x, v, to, late, k } = this, h = Math.min(dt, LONG);
    for (let i = 0; i < this.n; i++) {
      if (late[i] < Infinity && (late[i] -= dt) <= 0) {
        v[i] += this.due[i];
        late[i] = Infinity;
      }
      v[i] += ((to[i] - x[i]) * k.stiff - v[i] * k.damp) * h;
      x[i] += v[i] * h;
    }
  }
}

/** Where the parts stand, units of the console's drawing: what is near a reel that strikes answers it, a wave from the ruby comes to each in its own time. */
export interface Places { /** the ruby's middle */ readonly x: number; /** of each reel */ readonly reels: readonly number[]; readonly petals: number; /** of each scroll: its x, the side it winds to */ readonly curls: readonly (readonly [number, 1 | -1])[]; readonly tassels: readonly number[]; readonly gems: readonly number[] }

export class DeskMoves {
  now: Moment = "rest";
  /** teeth each train has gone */
  readonly trains = new Springs(REELS, M.train.spring);
  /** how far each petal is open: below 0 it is shut, above it stands out (by turns one of the outer ring, one of the inner); how far the two rings have gone round */
  readonly petals: Springs;
  readonly rings = new Float32Array(2);
  /** units the rope has run to the ruby; how far the string is out of its line now */
  readonly rope = new Springs(1, M.rope.spring);
  hum = 0;
  readonly curls: Springs;
  /** the tassels: their turn, how far their cords are drawn out */
  readonly tassels: Springs;
  readonly cords: Springs;
  /** how brightly each stone burns, 0..1 */
  readonly gems: Float32Array;
  private readonly lit: Float32Array;
  private readonly litIn: Float32Array;
  /** how fast each train runs, the rope, the ring of petals */
  private readonly speed = new Float32Array(REELS);
  private ropeV = 0;
  private ringV = 0;
  private clock = 0;
  /** s since the last tick; whose turn it was */
  private ticked = 0;
  private odd = 0;
  /** what goes round and round never jumps as its pace changes */
  private readonly turned = { petals: 0, curls: 0, tassels: 0, gems: 0 };
  private lossT = Infinity;
  private waves = 0;
  private waveIn = 0;
  private share = 0;
  held = false;
  constructor(private readonly at: Places) {
    this.petals = new Springs(at.petals, M.petals.spring);
    this.curls = new Springs(at.curls.length, M.curls.spring);
    this.tassels = new Springs(at.tassels.length, M.swing.spring);
    this.cords = new Springs(at.tassels.length, M.swing.cord);
    this.gems = new Float32Array(at.gems.length);
    this.lit = new Float32Array(at.gems.length);
    this.litIn = new Float32Array(at.gems.length).fill(Infinity);
  }

  // ---- what happens ----
  /** the finger is on the ruby, or has left it */
  press(down: boolean): void {
    if (down === this.held) return;
    this.held = down;
    if (!down) return;
    for (let i = 0; i < REELS; i++) this.trains.throw(i, M.train.press * M.train.spring.damp);
    this.rope.throw(0, M.rope.press * M.rope.spring.damp);
  }
  /** the reels start: the petals burst open one after another from the foot up, the scrolls let go, the tassels jump */
  go(): void {
    const { petals, curls, tassels, cords } = this, n = petals.n;
    this.held = false;
    this.lossT = Infinity;
    this.waves = 0;
    for (let i = 0; i < n; i++) petals.throw(i, M.petals.burst, Math.min(i, n - i) * M.petals.lag);
    for (let i = 0; i < curls.n; i++) curls.throw(i, -M.curls.press);
    for (let i = 0; i < tassels.n; i++) cords.throw(i, M.swing.cord.blow, this.far(this.at.tassels[i]));
  }
  /** The reel `i` has struck: its train jams, the petals on its side, the scrolls, tassels and stones near it feel the blow; `k`: how hard. */
  struck(i: number, k = 1): void {
    const { trains, petals, curls, tassels, cords, at } = this, x = at.reels[i], n = petals.n, a = Math.atan2(-1, (x - at.x) / M.swing.near);
    this.speed[i] = 0;
    // it stops on a whole tooth, a little farther than it can go
    trains.to[i] = Math.ceil(trains.x[i]);
    trains.throw(i, M.train.jam * M.train.spring.damp * k);
    for (let p = 0; p < n; p++) {
      const off = Math.abs(mod((p / n) * TAU - TAU / 4 - a + Math.PI, TAU) - Math.PI);
      if (off < M.petals.reach) petals.throw(p, M.petals.blow * k * (1 - off / M.petals.reach));
    }
    for (let c = 0; c < curls.n; c++) curls.throw(c, M.curls.blow * k * this.near(at.curls[c][0], x));
    for (let t = 0; t < tassels.n; t++) {
      const near = this.near(at.tassels[t], x), side = at.tassels[t] < x ? -1 : 1;
      tassels.throw(t, side * M.swing.blow * k * near);
      cords.throw(t, M.swing.cord.blow * k * near);
    }
    this.rope.throw(0, -M.rope.jam * M.rope.spring.damp * k * (i === REELS - 1 ? 1 : 0.4)); // not-look: the last blow stops it
    for (let g = 0; g < at.gems.length; g++) this.light(g, M.gems.blow * k * this.near(at.gems[g], x), 0);
  }
  /** the heart beats while the last reel is waited for: a tooth of its train, the petals and the scrolls quiver, the stones flash */
  beat(): void {
    const { petals, curls } = this;
    this.trains.to[REELS - 1] += M.train.beat;
    for (let i = 0; i < petals.n; i++) petals.throw(i, i % 2 ? M.petals.beat : -M.petals.beat);
    for (let i = 0; i < curls.n; i++) curls.throw(i, M.curls.beat);
    for (let g = 0; g < this.lit.length; g++) this.light(g, M.gems.beat, 0);
  }
  /** a tap winds the watch: it is `u` wound, 0..1; everything is thrown on by it, the clockwork by whole teeth */
  tap(u: number): void {
    const { trains, petals, curls, tassels, cords } = this, n = petals.n;
    for (let i = 0; i < REELS; i++) trains.to[i] += Math.round(by(M.train.tap, u));
    for (let i = 0; i < n; i++) petals.throw(i, by(M.petals.tap, u), Math.min(i, n - i) * M.petals.lag);
    this.rope.to[0] += by(M.rope.tap, u);
    for (let i = 0; i < curls.n; i++) curls.throw(i, -by(M.curls.tap, u));
    for (let i = 0; i < tassels.n; i++) {
      tassels.throw(i, (this.at.tassels[i] < this.at.x ? 1 : -1) * by(M.swing.tap, u));
      cords.throw(i, by(M.swing.cord.tap, u), this.far(this.at.tassels[i]));
    }
    for (let g = 0; g < this.lit.length; g++) this.light(g, lerp(0.5, 1, u), this.far(this.at.gems[g])); // not-look: half of it at the first tap
  }
  /** a button has been pressed: the trains behind it go on by so many teeth */
  nudge(from: number, to: number, teeth: number): void {
    for (let i = from; i <= to; i++) this.trains.to[i] += teeth;
  }
  /** a win, `share` of the greatest, 0..1: waves go out from the ruby */
  win(share: number): void {
    this.lossT = Infinity;
    this.share = share;
    this.waves = 1 + Math.round(share * (M.wave.n - 1));
    this.waveIn = 0;
  }
  /** nothing has come: the console hangs its head */
  lose(): void {
    this.lossT = 0;
    for (let i = 0; i < REELS; i++) this.trains.to[i] += M.train.loss;
    this.rope.to[0] += M.rope.loss;
  }
  get sad(): boolean {
    return this.lossT < M.loss.s;
  }

  // ---- every frame ----
  /** `pace`: how fast the reels run, 0..1; `hits`: how many of them stand; `gone`: how much of the wait for the last one is over */
  step(dt: number, pace: number, hits: number, gone: number): void {
    this.clock += dt;
    this.lossT += dt;
    if (this.waves && (this.waveIn -= dt) <= 0) this.wave();
    this.drive(dt, pace, hits);
    this.open(dt, gone);
    this.run(dt, pace, hits);
    this.wind(dt);
    this.hang(dt, pace);
    this.burn(dt);
  }
  private wave(): void {
    const { petals, tassels, cords, at } = this, k = lerp(0.6, 1, this.share), n = petals.n; // not-look: a small win: a softer one
    this.waves--;
    this.waveIn = M.wave.every;
    for (let i = 0; i < n; i++) petals.throw(i, M.wave.petals * k, Math.min(i, n - i) * M.petals.lag);
    for (let i = 0; i < tassels.n; i++) {
      const after = this.far(at.tassels[i]);
      cords.throw(i, M.wave.cords * k, after);
      tassels.throw(i, (at.tassels[i] < at.x ? 1 : -1) * M.swing.tap[1] * k, after);
    }
    for (let i = 0; i < this.curls.n; i++) this.curls.throw(i, -M.curls.tap[1] * k, this.far(at.curls[i][0]));
    for (let g = 0; g < this.lit.length; g++) this.light(g, M.wave.gems * k, this.far(at.gems[g]));
  }
  private drive(dt: number, pace: number, hits: number): void {
    const { trains, speed, now } = this, T = M.train, tick = now === "rest" ? T.tick.rest : now === "none" ? T.tick.none : 0;
    this.ticked += dt;
    const ticks = tick > 0 && this.ticked > tick;
    if (ticks) {
      this.ticked = 0;
      this.odd ^= 1;
    }
    for (let i = 0; i < REELS; i++) {
      const runs = now === "win" || now === "storm" || i >= hits;
      speed[i] = approach(speed[i], runs ? T.v[now] * (now === "run" || now === "wind" ? Math.max(0.35, pace) : 1) : 0, T.follow, dt); // not-look: they are never slower than that while the reels run
      trains.to[i] += speed[i] * dt;
      // the trains tick by turns: tick, tock
      if (ticks && i % 2 === this.odd) trains.to[i] = Math.round(trains.to[i]) + 1;
    }
    trains.step(dt);
  }
  private open(dt: number, gone: number): void {
    const { petals, now, held } = this, P = M.petals, n = petals.n, t = (this.turned.petals = (this.turned.petals + P.hz[now] * dt) % 1);
    this.ringV = approach(this.ringV, P.turn[now], P.follow, dt);
    for (let r = 0; r < this.rings.length; r++) {
      this.rings[r] += this.ringV * (r ? P.inner : 1) * dt;
      if (P.turn[now]) continue;
      // they come to rest where a petal stands upright again
      const step = (TAU * this.rings.length) / n, off = mod(this.rings[r] + step / 2, step) - step / 2;
      this.rings[r] -= off * Math.min(1, P.home * dt);
    }
    for (let i = 0; i < n; i++) {
      const u = i / n;
      let to: number = P.open[now] + P.breath[now] * Math.sin(TAU * (t - u * P.waves));
      // the wait shuts them one after another, from the foot up on both sides
      if (now === "wait") to = 1 - Math.abs(2 * u - 1) <= 1 - gone ? P.breath.wait * Math.sin(TAU * (t - u)) : P.open.wait;
      else if (now === "loss") to += P.droop * Math.cos(TAU * u) * -1; // not-look: the ones at the top fold most
      petals.to[i] = held ? P.held : to;
    }
    petals.step(dt);
  }
  private run(dt: number, pace: number, hits: number): void {
    const { rope, now } = this, R = M.rope, runs = now !== "run" || hits < REELS ? R.v[now] * (now === "run" ? Math.max(0.35, pace) : 1) : 0; // not-look: as the trains
    this.ropeV = approach(this.ropeV, runs, R.follow, dt);
    rope.to[0] += this.ropeV * dt;
    rope.step(dt);
    this.hum = approach(this.hum, now === "wait" ? R.taut.y : 0, R.taut.off, dt);
  }
  /** how far the rope is out of its line at `x` (0 at the end of the arch, 1 at the ruby) */
  string(x: number): number {
    return this.hum > 0.05 ? this.hum * Math.sin(Math.PI * x) * Math.sin(this.clock * TAU * M.rope.taut.hz) : 0; // not-look: nobody sees less
  }
  private wind(dt: number): void {
    const { curls, now } = this, C = M.curls, t = (this.turned.curls = (this.turned.curls + C.hz * dt) % 1);
    for (let i = 0; i < curls.n; i++) curls.to[i] = C.at[now] + C.breath * Math.sin(TAU * (t + i / curls.n));
    curls.step(dt);
  }
  private hang(dt: number, pace: number): void {
    const { tassels, cords, now, at } = this, S = M.swing, t = (this.turned.tassels = (this.turned.tassels + S.hz[now] * dt) % 100), blown = S.lean[now] * (now === "run" ? pace : 1); // not-look: a whole number of rounds
    for (let i = 0; i < tassels.n; i++) {
      const side = at.tassels[i] < at.x ? 1 : -1;
      tassels.to[i] = side * blown + S.gust[now] * Math.sin(TAU * t + i * 1.9) * (0.7 + 0.3 * Math.sin(t * 2 + i * 2.4)); // not-look: no two alike
    }
    tassels.step(dt);
    cords.step(dt);
  }
  private burn(dt: number): void {
    const { gems, lit, litIn, now } = this, G = M.gems, t = (this.turned.gems = (this.turned.gems + G.hz[now] * dt) % 1);
    for (let i = 0; i < gems.length; i++) {
      if (litIn[i] < Infinity && (litIn[i] -= dt) <= 0) {
        lit[i] = 1;
        litIn[i] = Infinity;
      }
      lit[i] = approach(lit[i], 0, G.fade, dt);
      const w = Math.pow(0.5 + 0.5 * Math.sin(TAU * (t - i * G.apart)), G.sharp); // not-look: from nothing to all of it
      gems[i] = approach(gems[i], clamp01(G.base[now] + G.amp[now] * w), G.follow, dt);
    }
  }
  /** how brightly the stone `i` burns with what has struck it, 0..1 */
  glow(i: number): number {
    return Math.min(1, this.gems[i] + this.lit[i]);
  }
  private light(i: number, k: number, after: number): void {
    if (after <= 0) this.lit[i] = Math.max(this.lit[i], k);
    else this.litIn[i] = after;
  }
  /** s until a wave from the ruby comes to `x`; how strongly a blow at `from` is felt there */
  private far(x: number): number {
    return Math.abs(x - this.at.x) / M.wave.v;
  }
  private near(x: number, from: number): number {
    return 1 / (1 + ((x - from) / M.swing.near) ** 2);
  }
}
