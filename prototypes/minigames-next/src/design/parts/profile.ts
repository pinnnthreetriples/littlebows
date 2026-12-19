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
    /** «ЗВЁЗДЫ» (owner 2026-12-19, the casino's rule: two accounts and the staking). One card with one hero, one button and
     *  two ways on (after the references the owner asked for: a tap game's hero number over its one action, a casual
     *  game's vault panel, a savings jar that shows its state by itself). Top down, middles from the card's top unless said:
     *  the big star in its turning light, the number of stars that can be played, «ПОПОЛНИТЬ», then two gold chips of the
     *  wallet's look side by side, each with its word under it: the chest of the wins (the stars that can be taken out)
     *  and the heap (the stars staked; only while staking is on, else the chest's chip stands alone on the middle). */
    stars: {
      border: 16, pad: space[4], h: 350,
      hero: {
        y: 80, star: 94,
        rays: { size: 236, tint: "gold7", alpha: 0.3, turn: 40 },
        glow: { w: 230, h: 170, tint: "gold8", alpha: 0.5 },
        /** glints around the star: [x, y, width, delay] */
        glints: [[-50, -26, 22, 0], [48, -34, 18, -1.3], [56, 22, 14, -2.4]],
      },
      num: { y: 154, side: space[5] },
      /** «ПОПОЛНИТЬ»: its top, height, width (never wider than the card's inside) */
      btn: { y: 186, h: 48, w: 232 },
      /** the chips: their top, height, the gap between them; the picture at a chip's start (`iconS` in a chip narrower
       *  than `narrow`; the chest's star looks out of the open box: its share of the box's width and how far up);
       *  the words under them; a pressed chip */
      chips: {
        y: 258, h: 48, gap: space[3], capY: 322, press: 0.96,
        icon: 46, iconS: 38, narrow: 140, bstar: 0.46, bstarUp: 0.17,
      },
      /** the sign on a chip's top end corner (its middle `in` from the chip's end and `down` from its top; a wide one
       *  hangs `out` past the end at most): the check (the stars can be taken out now) or a pill; the check and the
       *  green pill breathe between these scales */
      sign: { size: 26, in: 12, out: 6, down: 0, from: 0.95, to: 1.06 },
      /** the pill: the days until the withdrawal (the stopwatch stands over its start end, `watchX` from it, and takes
       *  `watch` of its width; on the last day the clock) and the staking's dripping income with `digits` of a star,
       *  calm; green once there is a whole star to take */
      pill: {
        h: 22, pad: space[2], rimW: 1.5, watch: 12, watchX: 3, digits: 3,
        calm: { fill: "violet16", alpha: 0.96, rim: "gold5" },
        take: { fill: "green8", alpha: 1, rim: "green3" },
      },
      watch: { size: 24, btn: 9.6, btnY: -13.6, hand: 3.2, handY: 1.6, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12 },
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
