// «Лови шестерёнки»: how many were caught, and for which round. They are for one spin; the count is kept on the device until the server has
// taken it, so neither a reload nor a lost answer takes the chance away.
import { reelsLook } from "../../design/parts/reels";

/** `round`: the spin the gears came after */
export interface Caught { round: number; caught: number }
const KEY = "lbReelsGears", { n: ALL, percent: STEP } = reelsLook.catch, SURE = 100;

let mine: Caught | null | undefined;
function read(): Caught | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as Caught | null;
    return Number.isInteger(c?.round) && Number.isInteger(c?.caught) ? c : null;
  } catch {
    return null; // storage off, or something else in it
  }
}
/** What goes with the next spin (null: nothing). */
export const caughtNow = (): Caught | null => (mine === undefined ? (mine = read()) : mine);
export function keepCaught(c: Caught | null): void {
  mine = c;
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage off: they last as long as the page */
  }
}
/** the chance that `n` of them add to a spin, per cent, as the arch says it */
export const chanceOf = (n: number): number => (n < ALL ? n * STEP : SURE);
