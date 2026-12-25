// Whose a touch of the page is in «Барабаны»: a finger that has wound the turning reels goes on for a moment after they stand, and what it taps then must not
// buy a spin nor choose a prize. Every other press is meant, at once (round 3: one tap late in a spin made the ruby dead for .8 s, and each new one prolonged it).
import { reelsLook } from "../../design/parts/reels";

const G = reelsLook.wind.guard;

export class Drumming {
  /** the last tap of the row of them; when the reels came to rest; the last touch of all */
  private last = -Infinity;
  private rested = -Infinity;
  touched = -Infinity;
  /** the touch now on the page is one of a row that has wound the reels; it belongs to the spin that ran */
  on = false;
  slip = false;
  /** any touch of the page at `now`; `taps`: how many have really wound this spin, `runs`: the reels turn */
  touch(now: number, taps: number, runs: boolean): void {
    this.on = taps >= G.least && now - this.last < G.again;
    this.slip = runs || (this.on && now - this.rested < G.over);
    if (this.on) this.last = now;
    this.touched = now;
  }
  /** this one has wound */
  wound(now: number): void {
    this.last = now;
  }
  rest(now: number): void {
    this.rested = now;
  }
  /** the finger went to a button on purpose */
  meant(): void {
    this.on = this.slip = false;
    this.last = -Infinity;
  }
}
