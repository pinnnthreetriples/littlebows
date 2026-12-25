// What the lamps of the theatre play at rest: one figure after another, each melts into the next. A number a lamp, a function of its own clock (it runs faster while the reels do):
// the arch's lamps from its left end to its right one, then the console's.
import { reelsLook } from "../../design/parts/reels";
import { bell, clamp01, flash, lerp, mod, TAU } from "../../fx/curves";

const M = reelsLook.bulbs.marquee;

export class Marquee {
  private t = 0;
  private figure = 0;
  private before = 0;
  private since = 0;
  /** s since the light began its way over the arch */
  private run = Infinity;
  /** of each lamp: from left to right, 0..1; from the arch's crown down to its ends (1) and along the console to the emerald (2); one of its own */
  private readonly along: Float32Array;
  private readonly far: Float32Array;
  private readonly own: Float32Array;
  constructor(private readonly arch: number, n: number) {
    const desk = n - arch;
    this.along = Float32Array.from({ length: n }, (_, i) => (i < arch ? i / (arch - 1) : (i - arch) / (desk - 1)));
    this.far = Float32Array.from({ length: n }, (_, i) => (i < arch ? Math.abs((2 * i + 1) / arch - 1) : 2 - Math.abs((2 * (i - arch) + 1) / desk - 1)));
    this.own = Float32Array.from({ length: n }, (_, i) => mod(i * M.own, 1));
  }
  step(dt: number): void {
    this.t += dt;
    this.since += dt;
    if (this.run < Infinity) this.run += dt;
    if (this.since < M.every) return;
    this.since = 0;
    this.before = this.figure;
    this.figure = (this.figure + 1) % M.figures;
  }
  /** the light runs over the arch: each of its lamps flares as it comes to it */
  sweep(): void {
    this.run = 0;
  }
  /** how bright the lamp `i` burns, 0..1 */
  at(i: number): number {
    const u = clamp01(this.since / M.melt), on = u < 1 ? lerp(this.play(this.before, i), this.play(this.figure, i), u) : this.play(this.figure, i);
    return i < this.arch ? Math.max(on, bell((this.run - this.along[i] * M.sweep.s) / M.sweep.one)) : on;
  }
  private play(figure: number, i: number): number {
    const t = this.t;
    switch (figure) {
      // light falls from the crown down both sides and runs on to the emerald
      case 0: return flash(t * M.fall.w - this.far[i] * M.fall.step, 2); // not-look: softened
      // the even ones and the odd ones change places
      case 1: return 0.5 + 0.5 * Math.tanh(M.pairs.hard * Math.sin(t * M.pairs.w + i * Math.PI)); // not-look: from 0 to 1
      // one wave from left to right and back
      case 2: return bell(clamp01(0.5 + (this.along[i] - 0.5 - 0.5 * Math.sin(t * M.wave.w)) / M.wave.wide)); // not-look: its middle
      // each twinkles in a time of its own
      case 3: return M.twinkle.low + (1 - M.twinkle.low) * flash(t * M.twinkle.w * (1 + this.own[i]) + this.own[i] * TAU, 2); // not-look: softened
      // they are lit one after another up to the crown, stand, and go out all at once
      default: {
        const u = mod(t * M.fill.hz, 1), on = this.far[i] > 2 * (1 - u / M.fill.up) ? 1 : 0; // not-look: from the emerald (2) to the crown (0)
        return on * (1 - clamp01((u - M.fill.stand) / M.fill.out));
      }
    }
  }
}
