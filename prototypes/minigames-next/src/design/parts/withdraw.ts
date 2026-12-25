// The withdrawal of stars: the sheet «ВЫВОД ЗВЁЗД» (screens/sheets/withdraw.ts) — its state on top (the days left with a
// bar of the window's days, or the stars that can be taken out), the terms under it, the buttons — and its result. Every
// value of their look lives here; the window's days and the least withdrawal are the owner's settings (the server's).
import { cta, ease, legible, space, time } from "../tokens";
import { typeSet } from "../type-set";

export const withdrawLook = {
  /** the last day's sheet on the home: while the home is busy (the tutorial, a spin, a deck, the chests) it looks again every `retry` s */
  ask: { retry: time.xlong4, giftLooks: 6 },
  /** «ОКНО ОТКРЫТО» (scenes/roomWindow.ts): the room's first moment of a new window, made of one thing, a jewelled medallion that
   *  counts the window's days. Places are px of a box `box` big round the screen's middle (smaller screens draw it smaller); `at` are
   *  seconds from its start:
   *  0–0.5 the room darkens and a gold star falls into the middle; 0.5 it bursts, and the medallion comes out of the flash
   *  spinning as a coin; 1.0 the silver sun opens behind it and the ribbon falls on; 1.3–2.4 the lamps of its rim light one by
   *  one, a lamp a day, while the number counts with them; 2.4 the number lands, every lamp flashes; then the date and
   *  «ПОЕХАЛИ» rise. It waits for that button, however long; then the coin spins into the stars chip of the room's header,
   *  which flashes. */
  open: {
    box: { w: 372, h: 590 },
    dim: { color: "ink6", alpha: 0.84, duration: time.long1 },
    /** the medallion's middle; it floats `float` px up and down */
    y: -34, float: { px: 4, period: time.loop10 },
    /** the falling star: from `from` over the medallion's middle, its tail of light over it */
    star: { size: 58, from: -430, duration: 0.5, turn: 220, ease: ease.in, tail: { w: 46, h: 260, tint: "gold5", alpha: 0.75 } },
    /** the flash it makes, the wave of light that runs from it, the sparks */
    burst: { at: 0.48, glow: { size: 460, tint: "gold5", duration: time.xlong2 }, wave: { tint: "gold5", from: 90, to: 560, alpha: 0.8, duration: time.xlong2, ease: ease.outStrong }, sparks: 18, power: 1.25, sound: 0.75 },
    /** the coin: it comes out `from` small and turns `turns` times round its upright axis */
    dial: { size: 262, at: 0.5, duration: 1.15, from: 0.25, turns: 2, ease: ease.outStrong, pop: ease.pop, edge: 0.04, shade: { size: 330, alpha: 0.75 } },
    /** the silver sun behind it opens from `from` of its size, then turns once in `period` s */
    sun: { size: 356, at: 0.95, duration: 0.9, from: 0.6, turn: -75, ease: ease.pop, period: 70 },
    /** the light behind it all and the slow rays */
    halo: { size: 520, at: 0.6, duration: time.xlong2, alpha: 0.95, lo: 0.92, hi: 1.05, period: time.loop7 },
    rays: { size: 640, alpha: 0.42, period: 30 },
    /** the rim's lamps, one a day: on a circle `r`; `size` at most, `share` of the room each has. They light over `span` s, the last
     *  ones slower (`slow`); the lit one swells from `pop` with a flash `glow` big; a tap in the phone every `tick` lamps, a tick
     *  of the sound every `sound.every`, by the last one `higher`. Then a light runs round them: each breathes down to `lo`, `waves` waves on the circle */
    lamps: { r: 113.5, size: 25, share: 0.8, at: 1.3, span: 1.1, slow: 1.3, pop: 1.7, duration: time.medium3, tick: 3, glow: { size: 62, alpha: 0.9 }, sound: { every: 2, level: 1.6, higher: 0.5 }, lo: 0.3, waves: 3, period: 2.4 },
    /** the number (the display letters `zoom` times their size) and its word, on the dark glass (`fit`: its width there) */
    num: { y: -13, zoom: 2.15, fit: 158, in: 0.2, land: 1.32, duration: time.xlong2, ease: ease.spring },
    day: { y: 45, zoom: 1.12, fit: 140, duration: time.medium3 },
    /** all of it is lit: every lamp and the glass flash once; the number shines again every `shine` s; the music is back      *  `rises` s later */
    whole: { glow: { size: 380, tint: "gold5", alpha: 0.9 }, duration: time.xlong1, bump: 1.07, sparks: 3, from: 9, power: 0.9, shine: 3.2, rises: 0.4 },
    /** glints on the gold and on the sun's rays */
    glints: [{ x: -92, y: -96, size: 44, lag: 0 }, { x: 128, y: 74, size: 36, lag: -1.3 }, { x: -146, y: 62, size: 30, lag: -2.1 }],
    ribbon: { y: -206, from: -560, at: 1.0, duration: time.xlong2, ease: ease.pop, turn: -7, scale: 0.94, sway: { deg: 1.2, period: time.loop10 } },
    /** «ВЫВОД С 12 ЯНВАРЯ» and «ПОЕХАЛИ», `after` the number has landed */
    date: { y: 176, zoom: 1.25, after: 0.25, duration: time.medium4, rise: 16 },
    go: { y: 238, w: 230, after: 0.4, duration: time.medium4, from: 0.7 },
    /** the way into the stars chip: the words go in `words` s, the coin turns `turns` times and flies in an arc */
    fly: { words: time.medium2, duration: 0.7, to: 0.09, turns: 1, easeX: ease.in, easeY: ease.inStrong, shrink: ease.inOut, fade: 0.12, ribbonUp: -140 },
    /** the chip's flash: a gold light over it and a bump */
    flash: { glow: 150, tint: "gold5", duration: time.long3, bump: 1.22, sparks: 10 },
  },
  sheet: {
    /** the state: a gold heading over one big line (days left, a clock on the last day, the stars); `gap` between them.
     *  The heading stands `top` lower than the sheet's first line, clear of the ribbon's tails and stars */
    head: { h: 20, top: space[3] },
    big: { h: 34, gap: space[1] },
    /** the stars won so far: a heading and «340 / 500 ★» as the state's, the sheets' bar `bar` under them, what is missing `line` under
     *  it */
    goal: { bar: space[2], line: space[2] },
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
     *  enough for two of `rowMin`; a phone on its side: of `rowLeast`), the result's star `hero` its size; `refusal`: a refusal of one line, with its gap */
    fold: { btnH: 60, rowMin: 180, rowLeast: 150, hero: 0.5, refusal: 50 },
    cta: { ...cta.main, top: -4, bottom: -8, gap: space[1] },
    /** the line under the buttons (the last day's window) */
    after: { top: space[1] },
    /** the result: the star in its light, rising in */
    /** the result: `lock` s while its button does not take a tap (the second tap of a double tap on «ВЫВЕСТИ») */
    done: { lock: 0.6, h: 120, star: 96, halo: 240, lo: 0.9, hi: 1.06, period: time.loop7, glints: [{ size: 30, x: 0.24, y: 0.18, lag: 0 }, { size: 26, x: 0.78, y: 0.7, lag: -1.1 }] },
  },
} as const;
