// The hall of the great gifts (gala/) is rehearsed as well (see rehearsal.ts): its first frames came together with the blow of the win itself. A second one, which nobody sees, plays the great watch, five videos out of
// the ball and a great sum once each, without the names: their letters are cut from a picture that may not be here yet.
import type { Step } from "../../core/ahead";
import { silently } from "../../core/telegram";
import { galaLook } from "../../design/parts/reelsGala";
import type { Emitter } from "../../fx/particles";
import { Gala } from "./gala/gala";
import type { Cell } from "./reel";

/** s of each act that are played, how many videos, how far the tickets are */
const P = { tries: 1.6, videos: 5, pour: 4.4, stars: 1.4, n: 5, wound: 0.5 }; // not-look: a rehearsal is not seen
const nothing = (): void => undefined;
/** once in the life of the page: the code stays read */
let played = false;

/** Puts it at the head of `queue`, a small step at a time: it is made, its acts play by twice `dt` s a step (what comes after it in the queue does not wait long), and it is taken down. */
export function galaAhead(queue: Step[], h: { sparks: Emitter; coins: Emitter; cells: readonly Cell[]; top: number; low: number; dt: number }): void {
  if (played) return;
  played = true;
  let gala!: Gala;
  const dt = 2 * h.dt, steps: Step[] = [], quiet = (s: Step): void => void steps.push(() => silently(s)), plays = (s: number): void => {
    for (let t = 0; t < s; t += dt) quiet(() => gala.step(dt));
  };
  steps.push(() => void (gala = new Gala({ sparks: h.sparks, coins: h.coins, quake: nothing, lamps: nothing, wound: () => P.wound, come: nothing, home: nothing, run: nothing })), () => gala.place(h.top, h.low));
  quiet(() => void gala.tries(1));
  plays(P.tries / 2);
  quiet(() => gala.strike(1));
  quiet(() => gala.sum());
  plays(P.tries / 2);
  quiet(() => gala.close());
  quiet(() => void gala.pour(h.cells, P.n, false));
  plays(P.pour);
  quiet(() => gala.stars(0, h.low, 1));
  quiet(() => gala.paid(galaLook.stars.rockets, 1));
  plays(P.stars);
  steps.push(...(["back", "body", "lights"] as const).map((c) => () => gala[c].destroy({ children: true })), () => gala.hall.dark.destroy());
  queue.unshift(...steps);
}
