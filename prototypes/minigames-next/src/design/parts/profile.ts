// The profile screen (old shell/profile.html + wallet.css + history.css): layout of every part in the 390-wide design
// grid, ambient loops and the entrance. Every value of its look lives here.
import { time } from "../tokens";

export const profileLook = {
  layout: {
    /** the column: width, side margin, page top padding, bottom padding */
    col: 358, side: 16, topPad: 12, bottomPad: 28, designW: 390,
    back: { x: 21, y: 29, size: 42, hit: 48, chev: { w: 3.5, pts: [[3, -7], [-4, 0], [3, 7]] } },
    /** the owner's gold gear (old .ib.gold.gear): mirror of the back button; the glyph = eight teeth (old clip-path, % of
     *  the glyph box) with a hole; it pops in (rotation in degrees) */
    gear: {
      x: 337, size: 42, glyph: 24, hole: 0.16,
      teeth: [41.8, 17, 42.2, 0.6, 57.8, 0.6, 58.2, 17, 67.5, 20.9, 79.4, 9.5, 90.5, 20.6, 79.1, 32.5, 83, 41.8, 99.4, 42.2, 99.4, 57.8, 83, 58.2, 79.1, 67.5, 90.5, 79.4, 79.4, 90.5, 67.5, 79.1, 58.2, 83, 57.8, 99.4, 42.2, 99.4, 41.8, 83, 32.5, 79.1, 20.6, 90.5, 9.5, 79.4, 20.9, 67.5, 17, 58.2, 0.6, 57.8, 0.6, 42.2, 17, 41.8, 20.9, 32.5, 9.5, 20.6, 20.6, 9.5, 32.5, 20.9],
      pop: { rot: -90 },
    },
    /** the ribbon "ПРОФИЛЬ": box width, scale, top (page y) */
    ribbon: { w: 362, scale: 0.8, top: -30 },
    me: {
      y: 84, h: 110, border: 16,
      av: { x: 57, y: 51, size: 76, inset: 5, letter: 34, rim: 2, rimA: 0.7, glint: 24, g1: { x: -34, y: -34, delay: 0 }, g2: { x: 32, y: 30, delay: -1.4 } },
      name: { x: 100, y: 40, size: 22, fit: 190, sw: 4, depth: 2 },
      wallet: { x: 100, y: 68, size: 9.5, sw: 3, depth: 1, fit: 200 },
      deco: { y: 41, stars: [{ x: 255, w: 24, delay: 0, dy: 0 }, { x: 285, w: 34, delay: -1.2, dy: -8 }, { x: 316, w: 24, delay: -2.4, dy: 0 }] },
    },
    main: {
      y: 204, h: 215, border: 16,
      coin: { x: 66, y: 60, star: 92, glow: 128, glowAlpha: 0.7, glint: 24, g: [{ x: -36, y: -34, delay: 0 }, { x: 38, y: 2, delay: -1.1 }, { x: -8, y: 42, delay: -2 }] },
      cap: { x: 123, y: 35, size: 9.5, sw: 3, depth: 1, fit: 220 },
      num: { x: 123, y: 72, size: 40, fit: 170, sw: 5, depth: 3 },
      btn: { x: 179, y: 148, w: 198, h: 40, size: 12, sw: 2.5, depth: 2, fit: 150, sheen: { period: 4.2, delay: 0.6, alpha: 0.5 } },
      price: { y: 186, gap: 5, icon: 16, size: 13, sw: 3, depth: 2, text: 12, mark: "\u0001" },
    },
    mini: {
      y: 431, h: 133, border: 14, gap: 8,
      iconY: 37, numY: 83, num: { size: 20, fit: 66, sw: 3.5, depth: 2 }, labelY: 111, label: { size: 9.5, sw: 3, depth: 1, fit: 100 },
      ticket: { w: 48, x: 0, y: 1 }, tstar: { w: 16, x: 0, y: 0 },
      key: { w: 60, x: 0, y: 1 }, kglint: { w: 20, x: 18, y: -13, delay: -0.8 },
      coin: { w: 38, x: -3, y: 4 }, cstar: { w: 26, x: 13, y: 6 }, cglint: { w: 20, x: 20, y: -14, delay: -1.5 },
    },
    hist: {
      y: 579, border: 16, padB: 16,
      title: { y: 29, size: 16, sw: 3.5, depth: 2 },
      list: { x: 16, y: 55, rowH: 48, gap: 8 },
      /** "load more" when this close (px) to the end of the page */
      moreMargin: 120,
      /** rows more than this far (px) off the screen are not drawn */
      cull: 100,
      row: {
        r: 16, fill: "violet13", fillA: 0.6, stroke: "gold5", strokeA: 0.55, strokeW: 1.5,
        icon: { x: 25, size: 34, bobDelay: -0.4 },
        title: { x: 54, y: 17, size: 13 }, date: { x: 54, y: 32, size: 10, a: 0.8 },
        amt: { right: 33, size: 15, starX: 20, star: 16 },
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
    /** the ring around the avatar turns once per this */
    ring: time.loop12,
    beat: { period: time.loop9, deg: 9, from: 0.96, to: 1.08 },
    breathe: { period: time.loop8, from: 0.9, to: 1.1, a0: 0.55, a1: 1 },
    sparkle: { period: time.loop5, from: 0.6, to: 1.2 },
    /** a small star next to a number: breathes between these scales */
    twinkle: { period: time.loop5, from: 0.92, to: 1.14 },
    bob: { period: time.loop7, dy: 3 },
    float: { period: time.loop6, dy: 4 },
    moth: { period: time.loop8, bounce: 0.5 }, coinStarPhase: 0.25,
    lidDrift: { period: time.loop6, dy: 3 },
    /** scrolling: wheel follow rate, inertia decay, ignore a drag shorter than this (px) */
    shine: { ribbon: { delay: 0.8, rest: 3.4 }, btn: { delay: 1.4, rest: 4.2 } },
    /** the ribbon at 1.4 beats of the star delay: the third tile's star is offset by a quarter of the beat */
    scroll: { follow: 14, decay: 3.2, minVel: 12, unit: { px: 1, line: 48 }, slop: 8, velSmooth: 0.5 },
  },
  fx: {
    ring: { size: 76 },
    disc: { from: "violet5", to: "violet13" },
    ringStops: ["gold1", "gold9", "gold5", "orange5", "gold1"],
    glowTint: "gold5",
  },
} as const;
