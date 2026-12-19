// The profile screen (old shell/profile.html + wallet.css + history.css): layout of every part in the 390-wide design
// grid, ambient loops and the entrance. Every value of its look lives here.
import { space, time } from "../tokens";

export const profileLook = {
  layout: {
    /** the page stands in the column of the game's grid (core/layout: its margins, the gutter between the tiles); its
     *  top and bottom padding */
    topPad: 12, bottomPad: 28,
    /** the back arrow (ui/pixi/back.ts) stands at y, x from the column's start side; the owner's gear as far from its
     *  other side (mirrored in RTL) */
    back: { x: 21, y: 53 },
    /** the owner's gold gear (old .ib.gold.gear): mirror of the back button; the glyph = eight teeth (old clip-path, % of
     *  the glyph box) with a hole; it pops in (rotation in degrees) */
    gear: {
      glyph: 24, hole: 0.16,
      teeth: [41.8, 17, 42.2, 0.6, 57.8, 0.6, 58.2, 17, 67.5, 20.9, 79.4, 9.5, 90.5, 20.6, 79.1, 32.5, 83, 41.8, 99.4, 42.2, 99.4, 57.8, 83, 58.2, 79.1, 67.5, 90.5, 79.4, 79.4, 90.5, 67.5, 79.1, 58.2, 83, 57.8, 99.4, 42.2, 99.4, 41.8, 83, 32.5, 79.1, 20.6, 90.5, 9.5, 79.4, 20.9, 67.5, 17, 58.2, 0.6, 57.8, 0.6, 42.2, 17, 41.8, 20.9, 32.5, 9.5, 20.6, 20.6, 9.5, 32.5, 20.9],
      pop: { rot: -90 },
    },
    /** the ribbon "ПРОФИЛЬ": box width, scale, top (page y). Its box keeps `free` from the column's sides: on a narrow
     *  screen the ribbon is drawn smaller, so its tails do not lie on the back arrow and the gear */
    ribbon: { w: 362, scale: 0.8, top: -6, free: 34 },
    /** the cards one under another, `gap` apart (the spacing scale), from the wallet's top */
    gap: space[3],
    /** the player's card (owner 2026-12-14: rebuilt on one axis, with the player's own Telegram photo): on its middle,
     *  top down (middles, px from the card's top), the avatar (the round buttons' frame, the photo or the initial on its
     *  glass) and the name with the @username `pair` around `name.y` */
    player: {
      y: 108, h: 160, pad: space[5], border: 16,
      av: { size: 88, y: 64, glass: 0.72 },
      name: { y: 132, pair: 11 },
    },
    /** «ЗВЁЗДЫ» (owner 2026-12-19, the casino's rule: two accounts and the staking in one block). One card, nothing boxed
     *  inside it: the groups stand apart by air alone. Three layouts to choose from (`&sv=a|b|c` in the demo), each its rows'
     *  middles from the card's top and its height (`h0`: without the staking's rows):
     *  a — the stars to play big with «ПОПОЛНИТЬ», «из них к выводу» with «ВЫВЕСТИ» and the window's line, the staking's two rows;
     *  b — the two accounts side by side, each over its button, the staking's two rows;
     *  c — the stars to play on the middle over one wide «ПОПОЛНИТЬ», then rows that lead on: к выводу ›, в стейкинге ›. */
    stars: {
      border: 16, pad: space[5],
      /** the main number is the role's letters this much bigger; the stars before the numbers; the room between a word and its number */
      zoom: 1.25, star: { main: 32, out: 22, row: 16 }, gap: space[2], word: space[2],
      /** «ПОПОЛНИТЬ», «ВЫВЕСТИ», «ЗАБРАТЬ»: their heights; the least width of the first two; a word keeps `side` from the ends of
       *  a button of a set width. Layout a: «ПОПОЛНИТЬ» stands beside the number with `wide` of room, with less room around its
       *  word down to `narrow`, and under the number below that */
      btn: { topup: 42, out: 36, claim: 34, minW: 118, side: space[3], wide: 164, narrow: 142 },
      /** «›» at the end of a row that leads on */
      arrow: { size: 22 },
      /** digits of a star the dripping income shows here */
      digits: 3,
      /** the rows that lead on are pressed this far around their words */
      hit: 14,
      /** an empty «к выводу»: its words and number this pale */
      off: 0.5,
      a: { cap1: 28, main: 58, cap2: 102, out: 128, status: 152, stake: 194, income: 224, h: 258, h0: 178 },
      b: { cap: 28, num: 58, status: 84, lineH: 13, btn: 106, btnH: 40, gap: space[3], stake: 186, income: 216, h: 250, h0: 168 },
      c: { cap: 28, main: 62, btn: 90, btnH: 44, btnW: 230, out: 168, status: 190, stake: 230, income: 256, h: 292, h0: 216 },
    },
    mini: {
      h: 133, border: 14,
      iconY: 37, numY: 83, num: { fit: 66 }, labelY: 111, label: { side: 14 },
      ticket: { w: 48, x: 0, y: 1 }, tstar: { w: 16, x: 0, y: 0 },
      key: { w: 60, x: 0, y: 1 }, kglint: { w: 20, x: 18, y: -13, delay: -0.8 },
      coin: { w: 38, x: -3, y: 4 }, cstar: { w: 26, x: 13, y: 6 }, cglint: { w: 20, x: 20, y: -14, delay: -1.5 },
    },
    hist: {
      border: 16, padB: 16,
      title: { y: 29 },
      list: { x: 16, y: 55, rowH: 48, gap: 8 },
      /** the rows shown at first and added by each «ПОКАЗАТЬ ЕЩЁ» (owner 2026-12-14); the button `gap` under the rows */
      page: 5,
      more: { gap: space[3], h: 40, minW: 200 },
      /** rows more than this far (px) off the screen are not drawn */
      cull: 100,
      row: {
        r: 16, fill: "violet13", fillA: 0.6, stroke: "gold5", strokeA: 0.55, strokeW: 1.5,
        icon: { x: 25, size: 34, bobDelay: -0.4 },
        title: { x: 54, y: 16 }, date: { x: 54, y: 33 },
        /** the sum (income in green, spending in a calm light violet: owner 2026-12-15), its right edge from the row's;
         *  its unit in a `star` px square, its middle `starX` from the edge (owner 2026-12-17: even, still) */
        amt: { right: 35, starX: 21, star: 18 },
      },
      empty: { y: 62, box: 96, boxY: 48, lid: { w: 88, y: -22 }, moth: { w: 30, r: 34 }, titleY: 120, textY: 146, wrap: 306, h: 176 },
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
    /** the ribbon at 1.4 beats of the star delay: the third tile's star is offset by a quarter of the beat */
    scroll: { follow: 14, decay: 3.2, minVel: 12, unit: { px: 1, line: 48 }, slop: 8, velSmooth: 0.5 },
  },
} as const;
