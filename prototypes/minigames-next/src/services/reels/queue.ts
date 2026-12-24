// What was won in «Барабаны» and waits for the player: a video without his choice, a discount with chests left, a round of gears, a spin whose
// answer had been lost. The oldest comes first; none comes twice, and none after its time.
import type { Play } from "../api";
import { asks, type ReelsPlay } from "./map";

/** `id`: the server's number of the spin; `play`: its answer (null: only the gears are left of it); `until`: when it is over (the device's clock);
 *  `ours`: the page itself has got it, the server's list may not name it */
export interface Wait { id: number; show: ReelsPlay; play: Play | null; until: number; ours: boolean }

const MINUTE = 60_000;
/** The server's times to choose (services/games/hold.py, sale.py), from when the page got the prize: the real end may be sooner, and then
 *  the server says so. */
export const TIME = { video: 15 * MINUTE, sale: 30 * MINUTE };
export const until = (show: ReelsPlay): number => (!asks(show) ? Infinity : Date.now() + (show.sale ? TIME.sale : TIME.video));

const waits: Wait[] = [];
/** the spins he has answered: an older list of the server does not bring them back */
const answered = new Set<number>();

export function put(w: Wait): void {
  if (answered.has(w.id) || waits.some((x) => x.id === w.id)) return;
  const at = waits.findIndex((x) => x.id > w.id);
  waits.splice(at < 0 ? waits.length : at, 0, w);
}
/** The first of them (asked every frame while the reels rest: nothing is made here). */
export function first(): Wait | null {
  if (!waits.length) return null;
  if (waits[0].until < Date.now()) waits[0] = lapsed(waits[0]);
  return waits[0];
}
/** Its time is over: the reels only say so. */
const lapsed = (w: Wait): Wait => ({ ...w, until: Infinity, show: { ...w.show, lines: [], stars: 0, video: false, videos: 0, sale: 0, tries: 0, coupon: 0, late: true, lapsed: true } });
export function drop(id: number): void {
  const at = waits.findIndex((x) => x.id === id);
  if (at >= 0) waits.splice(at, 1);
}
/** It is answered, or on its way to the server: it waits no more. */
export function answer(id: number): void {
  answered.add(id);
  drop(id);
}
/** The server's list takes the place of the one before it. `old`: it is older than what the page knows, it only adds. */
export function fill(list: readonly Wait[], old = false): void {
  const now = Date.now();
  for (let i = waits.length - 1; i >= 0 && !old; i--) {
    const w = waits[i], over = w.show.lapsed || (asks(w.show) && w.until < now);
    if (w.ours) continue;
    // he has not heard yet that its time is over
    const same = list.find((x) => x.id === w.id);
    if (over && !same) waits[i] = w.show.lapsed ? w : lapsed(w);
    else waits.splice(i, 1);
    // its time runs from when the page first got it, not from this list
    if (same && !over) same.until = Math.min(same.until, w.until);
  }
  list.forEach(put);
}
