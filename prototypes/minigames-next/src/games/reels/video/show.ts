// The frame of every show of a won video: its way in, the hold while the choice stands, three ways out. Each is a function of its time;
// `step` calls the one that goes now. The four shows (mosaic, carousel, cards, egg) fill these in.
import { Container } from "pixi.js";
import type { Cell, Reel } from "../reel";
import type { Fate, Kit } from "./kit";
import { Clip } from "./plane";

/** what the finger and the clock say while the choice stands */
export interface Choice {
  /** units the finger has led it (left < 0); the same as a share of what counts, -1..1 */
  dx: number; near: number;
  /** s since the choice came up; s left of the six */
  since: number; left: number;
  /** 1, more on every second; 1 falling to 0 since it has been led far enough */
  beat: number; ding: number;
}
type Act = "none" | "show" | "hold" | Fate;

export abstract class Show extends Container {
  protected act: Act = "none";
  protected t = 0;
  protected dt = 0;
  private was = 0;
  /** the time of what never stops */
  protected clock = 0;
  private hurried = false;
  protected readonly clip: Clip;
  protected readonly last: Choice = { dx: 0, near: 0, since: 0, left: 0, beat: 1, ding: 0 };
  constructor(protected readonly kit: Kit, label: string, w: number, h: number) {
    super({ label });
    this.clip = new Clip(w, h);
    this.visible = false;
  }
  /** what is still to be made, a piece a step */
  steps(): (() => void)[] {
    return [];
  }
  /** how much quicker the way in goes after a tap */
  protected abstract readonly quick: number;
  protected abstract open(cells: readonly Cell[], reels: readonly Reel[]): void;
  /** true: it stands, the choice may come up */
  protected abstract come(t: number): boolean;
  abstract hold(c: Choice): void;
  /** true: it is over */
  protected abstract keep(t: number): boolean;
  protected abstract sell(t: number): boolean;
  protected abstract vanish(t: number): boolean;

  begin(cells: readonly Cell[], reels: readonly Reel[]): void {
    this.visible = true;
    this.t = this.was = this.clock = 0;
    this.hurried = false;
    this.act = "show";
    this.open(cells, reels);
  }
  hurry(): void {
    if (this.act === "show") this.hurried = true;
  }
  leave(f: Fate, c: Choice): void {
    Object.assign(this.last, c);
    this.t = this.was = 0;
    this.act = f;
  }
  /** the moment `at` has just come */
  protected at(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  /** What has come to its end in this frame: the way in ("show"), a way out, or nothing. */
  tick(dt: number): Act {
    const act = this.act, first = this.t === 0;
    this.dt = act === "show" && this.hurried ? dt * this.quick : dt;
    this.clock += dt;
    this.was = first ? -1 : this.t;
    this.t += this.dt;
    this.clip.step(dt);
    if (act === "show" && this.come(this.t)) this.act = "hold";
    else if ((act === "keep" && this.keep(this.t)) || (act === "sell" && this.sell(this.t)) || (act === "gone" && this.vanish(this.t))) this.act = "none";
    else return "none";
    if (this.act === "none") {
      this.visible = false;
      this.clip.stop();
    }
    return act;
  }
}
