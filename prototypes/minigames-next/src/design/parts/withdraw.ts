// The withdrawal of stars: the sheet «ВЫВОД ЗВЁЗД» (screens/sheets/withdraw.ts) — its state on top (the days left with a
// bar of the window's days, or the stars that can be taken out), the terms under it, the buttons — and its result. Every
// value of their look lives here; the window's days and the least withdrawal are the owner's settings (the server's).
import { cta, ease, legible, space, time } from "../tokens";
import { typeSet } from "../type-set";

export const withdrawLook = {
  /** the last day's sheet on the home: while the home is busy (the tutorial, a spin, a deck, the chests) it looks again every `retry` s */
  ask: { retry: time.xlong4 },
  /** «ОКНО ОТКРЫТО» (scenes/roomWindow.ts): the room's first moment of a new window, about 3 s. Places are px of a box
   *  `box` big round the screen's middle (smaller screens draw it smaller); `at` are seconds from its start:
   *  0–0.4 the room darkens; 0.4–1.2 the ribbon falls in from above and «21» is stamped together with «ДЕНЬ» under it;
   *  1.2–2.0 the ring of the window's days lights star by star, the first one green (today); 2.0–2.6 two lines rise in;
   *  2.4 «ПОДРОБНЕЕ» pops in and it waits (`more.hold` s at most, or a tap); then it all shrinks into the stars chip of the
   *  room's header, which flashes once, and «ПОДРОБНЕЕ» opens the sheet of the withdrawal with its terms. A tap before the
   *  wait ends it at once (after `skip` s). */
  open: {
    /** quality levels that show only the words coming and going: no particles, no ring, no rays */
    lite: ["low", "lite"],
    box: { w: 360, h: 540 },
    skip: 0.6,
    dim: { color: "ink6", alpha: 0.88, duration: time.long1 },
    ribbon: { y: -222, from: -520, at: 0.4, duration: time.xlong2, ease: ease.popStrong, turn: -9, scale: 0.92, sway: { deg: 1.4, period: time.loop10 } },
    /** the big number: the display letters `zoom` times their size (drawn at that size, on their own canvas) */
    num: { y: -16, zoom: 2.2, at: 0.5, each: 0.12, from: 2.4 },
    day: { y: 46, at: 0.95, duration: time.medium4, from: 0.4 },
    /** the light behind the number and the slow rays */
    halo: { size: 330, at: 0.4, duration: time.xlong2, lo: 0.85, hi: 1.05, period: time.loop7 },
    rays: { size: 420, alpha: 0.5, period: 24 },
    /** the ring of the window's days: radius, a star's size; each lights `span`/days after the one before, popping from `pop` */
    ring: { r: 112, star: 18, at: 1.2, span: 0.8, pop: 2.2, duration: time.medium3, ease: ease.popStrong, first: "green4", glow: { size: 54, tint: "green5", alpha: 0.95 } },
    sparks: { n: 22, power: 1.2 },
    lines: { y: 150, gap: 30, at: 2.0, duration: time.medium4, rise: 14 },
    /** everything shrinks to `to` and flies into the stars chip; the ribbon goes up */
    /** «ПОДРОБНЕЕ»: a capsule under the lines; the moment waits for a tap from `at` + its pop, `hold` s at most */
    more: { y: 222, at: 2.4, duration: time.medium3, from: 0.6, hold: 6 },
    fly: { at: 2.8, duration: time.long4, to: 0.06, ease: ease.inStrong, ribbonUp: -120 },
    /** the chip's flash: a gold light over it and a bump */
    flash: { glow: 150, tint: "gold5", duration: time.long3, bump: 1.22, sparks: 10 },
  },
  sheet: {
    /** the state: a gold heading over one big line (days left, a clock on the last day, the stars); `gap` between them.
     *  The heading stands `top` lower than the sheet's first line, clear of the ribbon's tails and stars */
    head: { h: 20, top: space[3] },
    big: { h: 34, gap: space[1] },
    /** the bar of the window's days: the sheets' bar (sheetsLook.bar) filled up to today; thin notches between the days
     *  (dark on the gold, light on the dark rest), a glint on the fill's end `in` px before it */
    bar: {
      top: space[3], h: 20,
      notch: { w: 2, on: "orange7", onAlpha: 0.55, off: "violet1", offAlpha: 0.16 },
      glint: { size: 26, in: 2, lag: -0.4 },
    },
    /** «Вывод откроется 8 января», `top` under the bar (or the big line) */
    date: { top: space[2] },
    /** the stars that can be taken out: the soft gold light behind the number breathes */
    glow: { w: 260, h: 90, tint: "gold5", lo: 0.35, hi: 0.6, period: time.loop7 },
    /** the terms: a dark plate (as a row of the history), numbered lines; the number in gold in a column `num` wide */
    terms: {
      top: space[4], pad: space[3], gap: space[2], num: 18,
      /** on the second page of a low screen: room under the plate before the panel's border */
      page: space[4],
      /** where even that is too tall, the plate is set smaller by `step`, its letters never under `legible.px` */
      low: { step: 0.05, min: legible.px / typeSet.text.size },
      plate: { r: 16, fill: "violet13", alpha: 0.6, rim: "gold5", rimAlpha: 0.55, rimW: 1.5 },
    },
    /** the buttons: the main one (green, «ВЫВЕСТИ 600 ★») and the violet one under it, `gap` apart */
    /** a low screen (the lines taller than the screen allows): the buttons `btnH` tall (two side by side on a panel wide
     *  enough for two of `rowMin`), the result's star `hero` its size */
    fold: { btnH: 60, rowMin: 180, hero: 0.5 },
    cta: { ...cta.main, top: -4, bottom: -8, gap: space[1] },
    /** the line under the buttons (the last day's window) */
    after: { top: space[1] },
    /** the result: the star in its light, rising in */
    /** the result: `lock` s while its button does not take a tap (the second tap of a double tap on «ВЫВЕСТИ») */
    done: { lock: 0.6, h: 120, star: 96, halo: 240, lo: 0.9, hi: 1.06, period: time.loop7, glints: [{ size: 30, x: 0.24, y: 0.18, lag: 0 }, { size: 26, x: 0.78, y: 0.7, lag: -1.1 }] },
  },
} as const;
