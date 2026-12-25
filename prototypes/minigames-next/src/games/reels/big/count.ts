// The number of a big win on its way: legs one after another, each quicker towards its end (or slower: the last clicks before the blow). No sprites here.
import { clamp01 } from "../../../fx/curves";

export class Count {
  private from = 0;
  private to = 0;
  private t = 0;
  private s = 0;
  private pow = 1;
  private now = 0;
  /** what is shown: whole stars */
  get v(): number {
    return Math.floor(this.now);
  }
  /** a leg is run */
  get runs(): boolean {
    return this.t < this.s;
  }
  /** how far this leg is, 0..1 */
  get share(): number {
    return this.runs ? clamp01(this.t / this.s) : 1;
  }
  set(v: number): void {
    this.from = this.to = this.now = v;
    this.t = this.s = 0;
  }
  /** goes on to `to` in `s` s from where it is; `pow` over 1: quicker and quicker, under 1: slower and slower */
  go(to: number, s: number, pow: number): void {
    this.from = this.now;
    this.to = Math.max(to, this.now);
    this.t = 0;
    this.s = s;
    this.pow = pow;
  }
  step(dt: number): void {
    if (!this.runs) return;
    this.t += dt;
    this.now = this.runs ? this.from + (this.to - this.from) * Math.pow(this.t / this.s, this.pow) : this.to;
  }
}
