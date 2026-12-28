// When each of the four reels of «Барабаны» brakes: the beat of their stops, and how a tap throws down those that still run (wind.ts leads the spin and
// says when the first one brakes). Only times: nothing here knows what the reels will stand on.
import { reelsLook } from "../../design/parts/reels";

const W = reelsLook.wind, ALL = reelsLook.cols.length, LAST = ALL - 1;

/** A brisk spin skips both kinds of third-reel anticipation. The last reel has its own timing. */
export const pairDelay = (quick: boolean, pair: boolean, orbLine: boolean): number =>
  quick ? 0 : pair ? W.tense.pair : orbLine ? W.tense.pairHit : 0;

export class Stops {
  /** s after the first one; s of the spin at the latest, once a tap has thrown it down */
  private readonly after = new Float32Array(ALL);
  private readonly cut = new Float32Array(ALL);
  /** how much longer the last one runs: three alike stand on a line */
  tense = 0;
  /** how much longer the third reel runs: two gift symbols stand on reels 1–2 */
  midTense = 0;
  /** the last one comes later than its turn */
  lags = false;
  /** how many have struck */
  hits = 0;
  /** a tap has thrown them down, from this reel on */
  thrown = false;
  private from = 0;
  private wants = false;
  /** a new spin; `free`: its beat may vary */
  start(gap: number, free: boolean): void {
    this.cut.fill(Infinity);
    this.tense = this.midTense = this.hits = 0;
    this.wants = this.thrown = false;
    this.beat(gap, free);
  }
  /** `gap` s from one to the next, on the mean. Now and then (`free`) the first two strike as one, or the last one lets itself be waited for: it says nothing of the result. */
  beat(gap: number, free = false, x = Math.random()): void {
    const B = W.beats, pair = free && x < B.pair;
    this.lags = free && !pair && x < B.pair + B.late;
    for (let i = 0; i < ALL; i++) this.after[i] = (pair ? Math.max(0, B.at[i] - B.at[1]) : B.at[i]) * gap;
    if (this.lags) this.after[LAST] += B.lateS;
  }
  /** what the last one (and optionally the third reel) is waited for; without a wait it may lag */
  wait(s: number, mid = 0): void {
    this.tense = s;
    this.midTense = mid;
    if ((!s && !mid) || !this.lags) return;
    this.lags = false;
    this.after[LAST] -= W.beats.lateS;
  }
  /** when the reel `i` brakes, if the first one does at `brake` */
  at(i: number, brake: number): number {
    return Math.min(this.cut[i], brake + this.after[i] + (i >= LAST - 1 ? this.midTense : 0) + (i === LAST ? this.tense : 0));
  }
  /** It has struck its place at `t`. True if a tap that came before throws the rest down now. */
  struck(t: number): boolean {
    this.hits++;
    return this.wants && this.slam(t);
  }
  /** A tap: the reels are to stop. The first keeps its time; from its blow on the rest come down all but together, and a wait is a short one. True if they do now. */
  slam(t: number): boolean {
    this.wants = true;
    if (this.thrown || !this.hits || this.hits === ALL) return false;
    const S = W.slam;
    this.thrown = true;
    this.lags = false;
    this.midTense = 0;
    this.from = this.hits;
    for (let i = this.hits; i < ALL; i++) this.cut[i] = t + (i - this.hits) * S.gap;
    if (this.tense) this.cut[LAST] += this.hits === LAST ? S.wait : W.tense.quick;
    return true;
  }
  /** what the reel `i` strikes with when they are thrown down: the last of them for all, nothing before it; null: with its own blow */
  common(i: number): boolean | null {
    if (!this.thrown || i < this.from || (this.tense && i === LAST)) return null;
    return i === (this.tense ? LAST - 1 : LAST);
  }
  get all(): boolean {
    return this.hits === ALL;
  }
}
