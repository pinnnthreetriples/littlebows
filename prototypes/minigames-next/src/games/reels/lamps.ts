// What the lamps of «Барабаны» play: the arch's eight and the console's sixteen are one garland that runs from the arch's crown down both its sides and on along the
// console to the ruby. Calm at rest and round a win (machine.ts), lights that chase each other down it while the reels run; in the wait for the last reel the console's die
// one after another while the arch's, out at once, light one by one; a blaze at a blow, one run of light as the theatre has closed. Everything is a function of time; a program goes over into the next softly.
import type { Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { rushLook } from "../../design/parts/reelsRush";
import { spinLook } from "../../design/parts/reelsSpin";
import { approach, bell, clamp01, lerp, mod } from "../../fx/curves";

const L = spinLook.lamps, ARCH = reelsLook.arch.bulbs.length, HALF = reelsLook.console.bulbs.length;
/** how far down the garland the lamp `i` is: 0 beside the crown, the last one beside the ruby */
const rank = (i: number): number => (i < ARCH ? Math.abs(i - (ARCH - 1) / 2) - 0.5 : ARCH / 2 + (i - ARCH < HALF ? i - ARCH : 2 * HALF - 1 - (i - ARCH)));
const LAST = ARCH / 2 + HALF - 1;

export class Lamps {
  /** the reels run */
  chasing = false;
  /** how fast, lamps a s; how hard they swell as they are driven, 0..1 */
  v = 0;
  drive = 0;
  /** how much of the time runs: they go out as it stands still */
  flow = 1;
  private chase = 0;
  /** the wait for the last reel: how much of it has gone (0..1), below 0 there is none; how hard its heart beats now */
  wait = -1;
  beat = 0;
  /** all of them are out for a moment: how far, 0..1 */
  gloom = 0;
  private dark = 0;
  private runT = Infinity;
  private riseT = Infinity;
  private flareT = Infinity;
  private flareK = 0;
  /** how far the chase has run, lamps */
  private way = 0;
  private readonly ranks: Float32Array;
  /** how big each lamp is by itself; one of them is bigger now */
  private readonly size: Float32Array;
  private grown = false;
  constructor(private readonly bulbs: readonly Sprite[]) {
    // the console's lamps are told from left to right (desk.ts): the farthest from the ruby on either side is the first under the arch
    this.ranks = Float32Array.from(bulbs, (_, i) => rank(i));
    this.size = Float32Array.from(bulbs, (b) => b.scale.x);
  }
  /** one run of light from the crown to the ruby, `wait` s from now */
  run(wait: number): void {
    this.runT = -wait;
  }
  /** one run of light the other way, from the ruby up both sides to the crown, `wait` s from now */
  rise(wait: number): void {
    this.riseT = -wait;
  }
  /** s of that way */
  get climb(): number {
    return L.run.riseS;
  }
  /** all of them at once, `k` how bright; they go out one after another */
  flare(k: number): void {
    if (k * 1 < this.flareK * Math.exp(-this.flareT / L.flare.s)) return;
    this.flareT = 0;
    this.flareK = k;
  }
  /** every frame, after everything else that lights a lamp and before the glass over them is seen through */
  step(dt: number): void {
    const C = L.chase, W = L.wait, R = L.run, b = this.bulbs;
    this.way = mod(this.way + dt * this.v * this.flow, C.of);
    this.runT += dt;
    this.flareT += dt;
    this.riseT += dt;
    this.chase = approach(this.chase, this.chasing ? 1 : 0, this.chasing ? C.rate : C.off, dt);
    this.dark = this.wait < 0 ? approach(this.dark, 0, W.back, dt) : 1;
    const flare = this.flareK * Math.exp(-this.flareT / L.flare.s), left = (1 - this.wait) * (LAST + 1), at = this.runT * R.v;
    // while light climbs to the crown the other lamps step back, or nobody sees it go
    const climbs = this.riseT > 0 && this.riseT < R.riseS * 2, aside = climbs ? R.aside * bell(clamp01(this.riseT / (R.riseS + R.asideS))) : 0; // not-look: its tail is out
    for (let i = 0; i < b.length; i++) {
      const n = this.ranks[i];
      let a = b[i].alpha, big = 0;
      if (this.chase > 0.01) { // not-look: nobody sees less
        // so many lit in a row, a softer one before and after them
        const d = mod(n - this.way, C.of), lit = d < C.lit ? 1 : Math.max(0, 1 - Math.min(d - C.lit, C.of - d) / C.soft);
        a = Math.max(a, this.flow * this.chase * lerp(C.base, 1, lit));
        big = rushLook.lamps.grow * this.drive * lit * this.chase;
      }
      if (this.dark > 0.01) // not-look: as above
        // the console's go out from the ruby up; the arch's are out at once and light one by one from its left end: with the last one the reel falls
        a = lerp(a, this.wait < 0 ? a : i < ARCH ? Math.max(W.out, clamp01(this.wait * W.fuse - i)) * lerp(W.glow, 1, this.beat) : clamp01(left - n) * lerp(W.low, 1, this.beat), this.dark);
      if (this.runT > 0 && at < LAST + R.tail * 4) a = Math.max(a, n > at ? Math.max(0, 1 - (n - at)) : Math.exp(-(at - n) / R.tail));
      if (climbs) {
        const d = (this.riseT / R.riseS) * LAST - (LAST - n), k = d < 0 ? Math.max(0, 1 + d) : Math.exp(-d / R.tail);
        a = Math.max(a * (1 - aside), k);
        b[i].scale.set(this.size[i] * (1 + R.grow * k));
      } else if (this.grown || big > 0) b[i].scale.set(this.size[i] * (1 + big));
      b[i].alpha = Math.min(1, Math.max(a, flare)) * (1 - this.gloom);
    }
    this.grown = climbs || this.chase > 0.01; // not-look: as above
  }
}
