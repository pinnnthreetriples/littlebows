// The withdrawal of stars: the sheet «ВЫВОД ЗВЁЗД» (screens/sheets/withdraw.ts) — its state on top (the stars won so far
// with a bar, the tries left to play, or the stars that can be taken out), the terms under it, the buttons — and its result.
// Every value of their look lives here; the least withdrawal is the owner's setting (the server's).
import { cta, legible, space, time } from "../tokens";
import { typeSet } from "../type-set";

export const withdrawLook = {
  sheet: {
    /** the state: a gold heading over one big line (the stars or tries left); `gap` between them.
     *  The heading stands `top` lower than the sheet's first line, clear of the ribbon's tails and stars */
    head: { h: 20, top: space[3] },
    big: { h: 34, gap: space[1] },
    /** the stars won so far: a heading and «340 / 500 ★» as the state's, the sheets' bar `bar` under them, what is
     *  missing `line` under it */
    goal: { bar: space[2], line: space[2] },
    /** the stars that can be taken out: the soft gold light behind the number breathes */
    glow: { w: 260, h: 90, tint: "gold5", lo: 0.35, hi: 0.6, period: time.loop7 },
    /** the terms: a dark plate (as a row of the history), numbered lines; the number in gold in a column `num` wide */
    terms: {
      top: space[4], pad: space[3], gap: space[2], num: 18,
      /** on the second page: from the plate to «НАЗАД» */
      back: space[2],
      /** a page too tall for the screen: the plate `top` lower, clear of the ribbon's tails, and set smaller by `step`, its letters
       *  never under `legible.px` */
      low: { top: space[3], pad: space[2], gap: space[1], step: 0.05, min: legible.px / typeSet.text.size },
      plate: { r: 16, fill: "violet13", alpha: 0.6, rim: "gold5", rimAlpha: 0.55, rimW: 1.5 },
    },
    /** a low screen (the lines taller than the screen allows): the button `btnH` tall, the result's star `hero` its size; `refusal`: a refusal of one line, with its gap */
    fold: { btnH: 60, hero: 0.5, refusal: 50 },
    cta: { ...cta.main, top: -4, bottom: -8 },
    /** the link to the terms under the button; `low`: under a smaller button (a low or a narrow screen), whose art ends nearer
     *  to its tap zone (the two zones stay apart) */
    link: { top: space[2], low: space[4], bottom: space[1] },
    /** the result: the star in its light, rising in; `lock` s while its button does not take a tap (the second tap of a double tap on «ВЫВЕСТИ») */
    done: { lock: 0.6, h: 120, star: 96, halo: 240, lo: 0.9, hi: 1.06, period: time.loop7, glints: [{ size: 30, x: 0.24, y: 0.18, lag: 0 }, { size: 26, x: 0.78, y: 0.7, lag: -1.1 }] },
  },
} as const;
