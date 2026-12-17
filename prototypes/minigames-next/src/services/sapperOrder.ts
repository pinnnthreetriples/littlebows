// What the hats of «Сапёр» show and in which order, out of the server's answer. Nothing here asks or keeps anything
// (tests/unit/sapper.test.ts).
import { samePrize, type Prize } from "../design/catalog";

/** this many of one prize win it */
export const SAME = 3;

/** The hats' order from the server's sectors. The last hat always shows the play's own prize: an order that does not add up (the
 *  owner edited the prizes since the page opened, an answer without an order) becomes the shortest true one. */
export function ordered(said: (Prize | undefined)[], won: Prize): { reveal: Prize[]; bomb: boolean } {
  const bomb = won.kind === "empty", all = said.filter((p): p is Prize => !!p);
  const times = (p: Prize) => all.filter((q) => samePrize(p, q)).length;
  const whole = all.length === said.length && all.length > 0 && samePrize(all[all.length - 1], won)
    && (bomb ? all.every((p, i) => (p.kind === "empty") === (i === all.length - 1) && times(p) < SAME) : times(won) === SAME && all.every((p) => p.kind !== "empty" && (samePrize(p, won) || times(p) < SAME)));
  if (whole) return { reveal: [...all.slice(0, -1), won], bomb };
  return { reveal: bomb ? [won] : Array<Prize>(SAME).fill(won), bomb };
}
