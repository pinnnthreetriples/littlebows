// The climax of «Тапай, заводи»: the watch, wound to the top, has held its breath; now all the time wound into it is let go. It takes the watch from windWatch.ts, takes it apart and gives the reels
// their storm. Everything is made in the constructor.
import { Container } from "pixi.js";
import { finaleLook as L } from "../../design/parts/reelsFinale";
import type { Emitter } from "../../fx/particles";
import type { Blows } from "./gears/blow";
import type { Watch } from "./windWatch";
import type { WindWords } from "./windWords";

export interface FinaleHost {
  watch: Watch; words: WindWords; blows: Blows; sparks: Emitter; coins: Emitter;
  shake: (y: number, s: number) => void; quake: (a: number) => void;
  /** a flash of the whole field; light runs up the bars between the reels: 1 the storm, 2 the greatest */
  flash: () => void; race: (k: number) => void;
}

export class Finale {
  /** under the watch and its words, over the reels; what shines */
  readonly body = new Container({ label: "windFinale" });
  readonly lights = new Container({ label: "windFinaleLights" });
  private t = -1;
  /** the middle of the watch; its size */
  x = 0;
  y = 0;
  fit = 1;
  /** the field's top and the console's edge: what flies bounces off them and off the sides */
  top = 0;
  foot = 0;
  constructor(private readonly h: FinaleHost) {}
  get on(): boolean {
    return this.t >= 0;
  }
  place(x: number, y: number, fit: number, top: number, foot: number): void {
    this.x = x;
    this.y = y;
    this.fit = fit;
    this.top = top;
    this.foot = foot;
  }
  /** nothing of the last one is left */
  fresh(): void {
    this.t = -1;
  }
  start(): void {
    this.t = 0;
    this.h.flash();
    this.h.race(1);
  }
  /** a tap while it runs */
  tap(x: number, y: number): void {
    void x;
    void y;
  }
  /** true in the frame it is over */
  step(dt: number): boolean {
    if (this.t < 0) return false;
    const was = this.t;
    this.t += dt;
    if (was < L.sayAt && this.t >= L.sayAt) this.h.words.say("peak");
    if (this.t < L.s) return false;
    this.t = -1;
    this.h.watch.gone();
    return true;
  }
}
