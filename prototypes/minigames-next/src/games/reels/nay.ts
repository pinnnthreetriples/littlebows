// «No»: what the console answers to a tap that can do nothing now. A button shakes its head (knobs.ts); the number of the row, at its end, strikes the stop of its drum.
import { deskLook } from "../../design/parts/reelsDesk";
import { clamp01, outCubic, TAU } from "../../fx/curves";

const N = deskLook.nay, S = N.stop;

/** how far a head that shakes is from its middle, -1..1; `left`: what is left of it, 1..0 */
export const shake = (left: number): number => left * left * Math.sin((1 - left) * TAU * N.waves);

/** The stop at either end of a drum: the number runs against it and is thrown back. */
export class DrumStop {
  private t = Infinity;
  private way = 1;
  /** `way`: 1 its upper end, -1 its lower one */
  hit(way: 1 | -1): void {
    this.t = 0;
    this.way = way;
  }
  get on(): boolean {
    return this.t < S.up + S.s;
  }
  /** how far from its number the drum stands, digits: never past where the next digit would be read */
  get off(): number {
    if (!this.on) return 0;
    const back = clamp01((this.t - S.up) / S.s), u = this.t < S.up ? outCubic(this.t / S.up) : (1 - back) ** 2 * Math.abs(Math.cos(back * Math.PI * (S.hops - 0.5))); // not-look: it ends on its number
    return this.way * (deskLook.drum.stay * Math.min(1, u * 9) + S.by * u); // not-look: a digit stays in the middle for so much of its way
  }
  step(dt: number): void {
    this.t += dt;
  }
}
