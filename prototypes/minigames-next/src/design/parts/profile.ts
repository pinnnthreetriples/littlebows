// The profile screen (old shell/profile.html + wallet.css + history.css): layout of every part in the 390-wide design
// grid, ambient loops and the entrance. Every value of its look lives here.
import { space, time } from "../tokens";

export const profileLook = {
  layout: {
    /** the column: width, side margin, page top padding, bottom padding */
    col: 358, side: 16, topPad: 12, bottomPad: 28, designW: 390,
    /** the back arrow (ui/pixi/back.ts) and the owner's gear stand at y, x from the column's sides (mirrored in RTL) */
    back: { x: 21, y: 53 },
    /** the owner's gold gear (old .ib.gold.gear): mirror of the back button; the glyph = eight teeth (old clip-path, % of
     *  the glyph box) with a hole; it pops in (rotation in degrees) */
    gear: {
      x: 337, glyph: 24, hole: 0.16,
      teeth: [41.8, 17, 42.2, 0.6, 57.8, 0.6, 58.2, 17, 67.5, 20.9, 79.4, 9.5, 90.5, 20.6, 79.1, 32.5, 83, 41.8, 99.4, 42.2, 99.4, 57.8, 83, 58.2, 79.1, 67.5, 90.5, 79.4, 79.4, 90.5, 67.5, 79.1, 58.2, 83, 57.8, 99.4, 42.2, 99.4, 41.8, 83, 32.5, 79.1, 20.6, 90.5, 9.5, 79.4, 20.9, 67.5, 17, 58.2, 0.6, 57.8, 0.6, 42.2, 17, 41.8, 20.9, 32.5, 9.5, 20.6, 20.6, 9.5, 32.5, 20.9],
      pop: { rot: -90 },
    },
    /** the ribbon "ПРОФИЛЬ": box width, scale, top (page y) */
    ribbon: { w: 362, scale: 0.8, top: -6, size: 26 },
    /** the cards one under another, `gap` apart (the spacing scale), from the wallet's top */
    gap: space[3],
    /** the wallet: one card (owner 2026-12-14: the two cards and the lamp button were too loud). On top the player
     *  (the avatar in the round buttons' frame, the name and the @username `pair` around the middle of the top part),
     *  a thin gold line at `split`, under it the balance on the start side and a quiet gold «ПОПОЛНИТЬ» on the other
     *  (no price of a spin here: owner 2026-12-14). */
    wallet: {
      y: 108, h: 168, border: 16, pad: space[5],
      split: 84, line: { w: 1.5, color: "gold5", alpha: 0.35 },
      av: { size: 60, glass: 0.72, letter: 26, sw: 4, depth: 2 },
      name: { gap: space[3], pair: 11, size: 21, sw: 4, depth: 2, handle: 13 },
      cap: { y: 108, size: 12, sw: 3, depth: 1 },
      row: 138,
      star: { size: 34, gap: space[2] },
      num: { size: 32, fit: 170, sw: 4.5, depth: 3 },
      btn: { size: 14, h: 40, minW: 150 },
    },
    mini: {
      h: 133, border: 14, gap: 8,
      iconY: 37, numY: 83, num: { size: 20, fit: 66, sw: 3.5, depth: 2 }, labelY: 111, label: { size: 12, color: "white", shadow: "ink5", side: 14 },
      ticket: { w: 48, x: 0, y: 1 }, tstar: { w: 16, x: 0, y: 0 },
      key: { w: 60, x: 0, y: 1 }, kglint: { w: 20, x: 18, y: -13, delay: -0.8 },
      coin: { w: 38, x: -3, y: 4 }, cstar: { w: 26, x: 13, y: 6 }, cglint: { w: 20, x: 20, y: -14, delay: -1.5 },
    },
    hist: {
      border: 16, padB: 16,
      title: { y: 29, size: 16, sw: 3.5, depth: 2 },
      list: { x: 16, y: 55, rowH: 48, gap: 8 },
      /** the rows shown at first and added by each «ПОКАЗАТЬ ЕЩЁ» (owner 2026-12-14); the button `gap` under the rows */
      page: 5,
      more: { gap: space[3], h: 40, size: 14, minW: 200 },
      /** rows more than this far (px) off the screen are not drawn */
      cull: 100,
      row: {
        r: 16, fill: "violet13", fillA: 0.6, stroke: "gold5", strokeA: 0.55, strokeW: 1.5,
        icon: { x: 25, size: 34, bobDelay: -0.4 },
        title: { x: 54, y: 17, size: 13 }, date: { x: 54, y: 32, size: 12, a: 0.8 },
        /** income in green, spending in a calm light violet (owner 2026-12-15); the star stays gold */
        amt: { right: 33, size: 15, starX: 20, star: 16, plus: "green4", minus: "violet1" },
      },
      empty: { y: 62, box: 96, boxY: 48, lid: { w: 88, y: -22 }, moth: { w: 30, r: 34 }, titleY: 120, title: 17, textY: 146, text: 12.5, wrap: 270, h: 176 },
    },
  },
  motion: {
    /** entrance: header parts, then cards (start y, duration, stagger, delay) */
    unit: { x: 1, y: 1 },
    head: { dy: -30, duration: time.long1, stagger: 0.06 },
    cards: { dy: 36, duration: time.long2, stagger: 0.08, delay: 0.12 },
    rows: { dy: 22, duration: time.long1, stagger: 0.05 },
    /** the count-up of the star number */
    count: { duration: time.xlong2, bump: 1.18, bumpDuration: time.xlong2 },
    beat: { period: time.loop9, deg: 9, from: 0.96, to: 1.08 },
    sparkle: { period: time.loop5, from: 0.6, to: 1.2 },
    /** a small star next to a number: breathes between these scales */
    twinkle: { period: time.loop5, from: 0.92, to: 1.14 },
    bob: { period: time.loop7, dy: 3 },
    float: { period: time.loop6, dy: 4 },
    moth: { period: time.loop8, bounce: 0.5 }, coinStarPhase: 0.25,
    lidDrift: { period: time.loop6, dy: 3 },
    /** scrolling: wheel follow rate, inertia decay, ignore a drag shorter than this (px) */
    shine: { ribbon: { delay: 0.8, rest: 3.4 } },
    /** the ribbon at 1.4 beats of the star delay: the third tile's star is offset by a quarter of the beat */
    scroll: { follow: 14, decay: 3.2, minVel: 12, unit: { px: 1, line: 48 }, slop: 8, velSmooth: 0.5 },
  },
} as const;
