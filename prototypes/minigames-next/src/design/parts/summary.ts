// The deck's end summary on the carnival stage (owner's approved mock-up, 2026-12-14): «ГОТОВО!», two medals — the
// keys the sales gave and the videos that go to the chat — then the way on. Motion and layout (design system; every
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
    title: { size: 26, sw: 4, depth: 3, fit: 300, dy: -175 },
    /** the two medals: centre x (∓), centre y; the icon on each; the number and the line under them */
    medal: { dx: 79, dy: -89.5, w: 96, key: 72, video: 68, star: 60 },
    num: { size: 22, sw: 3.5, depth: 3, dy: -21.5 },
    line: { size: 11, sw: 2.5, depth: 2, fit: 136, dy: 2.5 },
    toast: { w: 300, h: 44 },
    retry: { w: 200, y: 62 },
    /** the way on: one button, or two side by side (duoW each, their centres duoDx off the middle) */
    exit: { w: 220, y: 70, duoW: 168, duoDx: 88 },
  },
} as const;
