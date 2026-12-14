// The deck's end summary on the carnival stage (owner's approved mock-up, 2026-12-14; filled out 2026-12-15): «ГОТОВО!»
// on the design system's ribbon, two big medals standing on the podium — the keys the sales gave and the videos that go
// to the chat — their numbers and lines under the podium, then the way on. Motion and layout (design system; every
// value of its look lives here). Positions from the deck's card centre (scaled with its zone); seconds from the start.

export const summaryLook = {
  motion: {
    unit: { x: 1, y: 1 }, // scale back to normal
    /** the buttons and the hint leave */
    controlsLeave: { dy: 20, t: 0.35 },
    /** the board pops in; the medals' numbers come one after another; the choice goes to the server */
    at: { board: 0.1, keys: 0.35, videos: 0.5, commit: 0.6 },
    boardFrom: 0.7,
    stars: { n: 24, k: 1.4 },
    bump: 1.25,
    toast: { y: 120, from: 130, hold: 3.2 },
    buttonRise: 20,
    buttonDelay: 0.5,
  },
  layout: {
    /** «ГОТОВО!» on the red ribbon: its 362 box at `k` of the zone's scale, the words `mid` down the box, their centre
     *  `dy` from the card's centre (between the plaque and the medals) */
    ribbon: { tone: "legend", w: 362, k: 0.9, mid: 52, dy: -100 },
    /** the two medals: centre x (∓), centre y (they stand on the podium: its top is 118.5 under the card's centre); the
     *  icon on each; the number and the line under the podium */
    medal: { dx: 84, dy: 58, w: 140, key: 104, video: 98, star: 88 },
    num: { size: 24, sw: 3.5, depth: 3, dy: 198 },
    line: { size: 12, sw: 2.5, depth: 2, fit: 156, dy: 225 },
    toast: { w: 300, h: 44 },
    retry: { w: 200, y: 62 },
    /** the way on: one button, or two side by side (duoW each, their centres duoDx off the middle) */
    exit: { w: 220, y: 70,
      /** two side by side on the grid (margins 16, gutter 8), their words 16 px like every main button (owner
       *  2026-12-15); on a narrower screen they narrow with it */
      duo: { w: 175, gap: 8, side: 16, fit: 0.82, tone: { size: 16, sw: 3, depth: 2.5 } } },
  },
} as const;
