// How the parts of the console move with what the reels do (games/reels/deskMoves.ts, deskRig.ts): clockwork, petals round the ruby, rope and beads along the arch, scrolls, tassels, small rubies, stars.
// Every kind of part has its own answer to each moment. Times in s, turns in rad, `teeth` of a wheel, lengths in units of the console's drawing (2000 wide).

/** what goes on: nobody spins; the reels run; the last one is waited for; a win stands; nothing has come; the watch is being wound; the watch has burst; no tickets */
export type Moment = "rest" | "run" | "wait" | "win" | "loss" | "wind" | "storm" | "none";
type By<T> = Readonly<Record<Moment, T>>;

export const movesLook = {
  /** how long the console hangs its head after a loss */
  loss: { s: 1.25 },
  /** The clockwork behind the buttons: one train of wheels a reel. At rest it ticks a tooth at a time, the trains by turns; it runs with its reel and jams as that one strikes; it waits with the last one,
   *  a tooth at each beat of the heart. `v`: teeth a second; the spring it follows on; a tick; what a blow, a tap (at first, at the top), a loss do to it, teeth */
  train: {
    v: { rest: 0, run: 34, wait: 0, win: 15, loss: 0, wind: 5, storm: 60, none: 0 } satisfies By<number>, follow: 7,
    spring: { stiff: 420, damp: 17 }, tick: { rest: 0.9, none: 2.2 }, jam: 1.6, tap: [2, 5], loss: -2.5, press: -1.4, beat: 1, /** a button behind which it stands was pressed */ button: 3,
  },
  /** The petals: two rings that open and close on their roots, 0 as they are painted. `open`: where they stand; `breath`: how far a slow wave opens them, how fast it goes round; `turn`: how fast the outer
   *  ring goes round (the inner one the other way by `inner` of it) */
  petals: {
    open: { rest: 0, run: 0.42, wait: -0.75, win: 0.7, loss: -0.6, wind: 0.2, storm: 1, none: -0.35 } satisfies By<number>,
    breath: { rest: 0.16, run: 0.08, wait: 0.05, win: 0.34, loss: 0.02, wind: 0.12, storm: 0.3, none: 0.04 } satisfies By<number>,
    hz: { rest: 0.32, run: 2.4, wait: 1.2, win: 1.5, loss: 0.2, wind: 1.6, storm: 3.2, none: 0.2 } satisfies By<number>, waves: 2,
    turn: { rest: 0, run: 1.5, wait: 0, win: 0.5, loss: 0, wind: 0.35, storm: 4, none: 0 } satisfies By<number>, inner: -0.62, home: 5, follow: 3.5,
    spring: { stiff: 300, damp: 15 }, /** pressed shut under the finger; let go they burst open one after another */ held: -0.85, burst: 9, lag: 0.012,
    /** a blow, a beat, a tap: how hard they are thrown open, a s; a blow reaches only so much of the ring */ blow: 6.5, beat: 4, tap: [4, 8], reach: 1.1,
    /** after a loss those at the top fold, those at the foot hang */ droop: 0.5,
    /** how long a petal is when shut and when wide open, how far it moves out, how dark it is shut */ long: [0.62, 1.16], out: [-14, 9], shut: 0x9c7a86,
  },
  /** The rope along the arch and the beads under it: how fast they run to the ruby, units a s (below 0: away from it); a tap pulls them on; `taut`: the rope trembles like a string in the wait, units */
  rope: {
    v: { rest: 0, run: 300, wait: 0, win: -170, loss: 0, wind: 60, storm: 620, none: 0 } satisfies By<number>, follow: 6, spring: { stiff: 260, damp: 15 }, tap: [16, 44], jam: 22, press: -26, loss: -18,
    taut: { y: 5, hz: 21, off: 5 }, beads: -0.7,
  },
  /** The scrolls at the ruby and the ends of the arch: how far they are wound up, rad (above 0) or let go; the two sides mirror each other */
  curls: {
    at: { rest: 0, run: -0.1, wait: 0.22, win: -0.2, loss: 0.16, wind: -0.05, storm: -0.26, none: 0.1 } satisfies By<number>, breath: 0.018, hz: 0.45, spring: { stiff: 230, damp: 9.5 }, blow: 3.4, tap: [1.6, 3.6], beat: 1.3, press: 4,
  },
  /** The tassels hang and swing: `lean`: how far the wind of the reels blows them outwards, rad; `gust`: how it flutters. A blow throws the near ones harder; they jump on their cords */
  swing: {
    lean: { rest: 0, run: 0.5, wait: 0, win: 0.05, loss: 0, wind: 0.16, storm: 0.85, none: 0 } satisfies By<number>, gust: { rest: 0.045, run: 0.16, wait: 0.012, win: 0.2, loss: 0.03, wind: 0.09, storm: 0.3, none: 0.03 } satisfies By<number>,
    hz: { rest: 0.35, run: 5, wait: 9, win: 2.6, loss: 0.3, wind: 3, storm: 7, none: 0.25 } satisfies By<number>, spring: { stiff: 62, damp: 2.6 }, blow: 5.5, tap: [1.4, 3.4], near: 420, most: 1.15,
    cord: { stiff: 340, damp: 11, blow: 3.2, tap: [1, 2.4], win: 3.6, most: 0.35 },
  },
  /** The small rubies and the stars of the enamel: how bright they are and how far that goes up and down, how fast; `apart`: how far each is behind the one before it, of a round. A blow lights the ones of its reel */
  gems: {
    base: { rest: 0.12, run: 0.3, wait: 0.05, win: 0.6, loss: 0, wind: 0.3, storm: 0.9, none: 0 } satisfies By<number>, amp: { rest: 0.3, run: 0.6, wait: 0.1, win: 0.4, loss: 0.04, wind: 0.4, storm: 0.1, none: 0.15 } satisfies By<number>,
    hz: { rest: 0.3, run: 2.2, wait: 1, win: 1.6, loss: 0.2, wind: 1.3, storm: 3, none: 0.2 } satisfies By<number>, apart: 0.13, sharp: 5, follow: 8, blow: 1, fade: 3.2, beat: 0.8, k: 0.35,
  },
  /** a win: waves of light and of petals go out from the ruby, so many, so far apart, how fast (units a s), how wide */
  wave: { n: 3, every: 0.42, v: 2100, wide: 260, gems: 1, petals: 7, cords: 2.4 },
} as const;
