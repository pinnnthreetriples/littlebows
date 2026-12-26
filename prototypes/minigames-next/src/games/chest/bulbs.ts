// Rows of bulbs in sockets whose light runs along them (the stage's arch and podium, the discount's sign): the dark glass, the lit one over it.
import { Container, type Sprite } from "pixi.js";
import { deckLook } from "../../design/parts/deck";
import { pic } from "../../ui/pixi/kit";

const B = deckLook.stage.bulbs;

export class Bulbs {
  readonly off = new Container();
  readonly on = new Container();
  private readonly list: { on: Sprite; phase: number }[] = [];
  /** one round of the light takes `period` s; `idle`: how bright a bulb rests */
  constructor(private readonly period: number, private readonly idle: number = B.idle) {}
  /** a bulb at (x, y), socket size d; `key` orders the chase (`order`) */
  add(x: number, y: number, d: number, key: number): void {
    const size = Math.max(B.min, d * B.k), o = pic("bt_off", size), l = pic("bt_on", size * B.onK);
    o.position.set(x, y);
    this.off.addChild(o);
    l.blendMode = "add";
    l.position.set(x, y);
    this.on.addChild(l);
    this.list.push({ on: l, phase: key });
  }
  /** each bulb's turn by its key, `step` s after the one before */
  order(step: number): void {
    [...this.list].sort((a, b) => a.phase - b.phase).forEach((b, i) => (b.phase = (i * step) % this.period));
  }
  update(t: number): void {
    for (const b of this.list) {
      const u = (((t - b.phase) % this.period) + this.period) % this.period;
      b.on.alpha = u < B.flare ? this.idle + (1 - this.idle) * Math.sin((Math.PI * u) / B.flare) : this.idle;
    }
  }
}
