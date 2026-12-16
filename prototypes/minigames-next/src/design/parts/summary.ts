// The deck's end summary on the carnival stage (owner's approved mock-up, 2026-12-14; filled out 2026-12-15): «ГОТОВО!»
// on the design system's ribbon, two big medals standing on the podium — the keys the sales gave (the key flies up
// into it out of the deck's key nest) and the videos that go to the chat; with no sale only the videos' medal, in the
// middle — their numbers and lines under the podium, a line of what comes next, then the way on. Motion and layout (design system; every
// value of its look lives here). Positions from the deck's card centre (scaled with its zone); seconds from the start.

import { space } from "../tokens";

export const summaryLook = {
  motion: {
    unit: { x: 1, y: 1 }, // scale back to normal
    /** the buttons and the hint leave */
    controlsLeave: { dy: 20, t: 0.35 },
    /** the board pops in; the medals' numbers come one after another; the choice goes to the server */
    at: { board: 0.1, keys: 0.6, videos: 0.75, commit: 0.6 },
    /** the key leaves the nest at `at` and flies up into its medal on a curve (its bend sideways `bend`, a turn of
     *  `wobble` degrees on the way) */
    fly: { at: 0.08, bend: 70, wobble: 16 },
    boardFrom: 0.7,
    /** the server refused the choice (no keys came): the keys' medal dims to this */
    refusedDim: 0.35,
    stars: { n: 24, k: 1.4 },
    bump: 1.25,
    toast: { y: 120, from: 130, hold: 3.2 },
    buttonRise: 20,
    buttonDelay: 0.5,
  },
  layout: {
    /** «ГОТОВО!» on the red ribbon: its letters (larger than the plaque's «5 / 5»), its 362 box at `k` of the zone's
     *  scale, the words `mid` down the box, their centre `dy` from the card's centre (between the plaque and the medals) */
    ribbon: { tone: "legend", size: 26, w: 362, k: 0.95, mid: 52, dy: -106 },
    /** the two medals: centre x (∓), centre y (they stand on the podium: its top is 118.5 under the card's centre); the
     *  icon on each; the number and the line under the podium */
    medal: { dx: 84, dy: 58, w: 140, key: 104, video: 98, star: 88 },
    /** the podium's lower edge under the card's centre (scaled with the zone); under it, in px at any zone: the number `gap`
     *  below, its line `gap` below the number (letters of the text face, no outline; a long one goes in two lines, the two
     *  medals' lines `apart` at least), the line of what comes next `gap` below those (at most as low as `up` above the
     *  exit button's middle; wraps at `w`) */
    podium: 152,
    num: { size: 30, sw: 4, depth: 3, gap: space[2] },
    line: { gap: space[1], apart: space[4], side: 16 },
    note: { gap: space[4], up: 64, w: 300, side: 24 },
    toast: { w: 300, h: 44 },
    retry: { w: 200, y: 62 },
    /** the way on: one button, or two side by side (duoW each, their centres duoDx off the middle) */
    exit: { w: 220, y: 70,
      /** two side by side on the grid (margins 16, gutter 8), their words 16 px like every main button (owner
       *  2026-12-15); on a narrower screen they narrow with it */
      duo: { w: 175, gap: 8, side: 16, fit: 0.82, tone: { size: 16, sw: 3, depth: 2.5 } } },
  },
} as const;
