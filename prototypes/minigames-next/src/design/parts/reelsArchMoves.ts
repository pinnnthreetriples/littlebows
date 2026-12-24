// How the parts of the arch with «WIN» move with what the reels do (games/reels/archMoves.ts, archRig.ts). Every kind of part has its own answer to each moment (`Moment`: reelsDeskMoves.ts). Times in s, turns in rad,
// lengths in units of the stage.
import type { Moment } from "./reelsDeskMoves";

type By<T> = Readonly<Record<Moment, T>>;
type Pair = readonly [number, number];
/** A carved part on its hinge: 0 as it is painted, 1 spread wide, -1 folded. `at`: where it stands; `breath`: how far it goes to and fro there, how often a second; what throws it: a reel that strikes near it, a tap (at first, at
 *  the top), a beat of the heart, a win; `lag`: how much later the farther one of two feels the same */
export interface LimbLook {
  readonly at: By<number>; readonly breath: By<number>; readonly hz: By<number>; readonly spring: { readonly stiff: number; readonly damp: number };
  readonly blow: number; readonly tap: Pair; readonly beat: number; readonly win: number; readonly most: Pair;
}

export const archMoves = {
  /** the wings beside the great ruby: heavy, they spread like a bird's */
  wings: {
    at: { rest: 0, run: 0.28, wait: -0.75, win: 0.75, loss: -1, wind: 0.2, storm: 0.8, none: -0.5 }, breath: { rest: 0.2, run: 0.16, wait: 0.05, win: 0.34, loss: 0.02, wind: 0.14, storm: 0.3, none: 0.04 },
    hz: { rest: 0.3, run: 2.6, wait: 1.2, win: 1.7, loss: 0.2, wind: 1.4, storm: 3.4, none: 0.2 }, spring: { stiff: 170, damp: 8 }, blow: 11, tap: [7, 13], beat: 4, win: 12, most: [-1.5, 1.6],
  } satisfies LimbLook, /** their turn and how much bigger they get, spread wide */ wing: { turn: 0.085, k: 0.055 },
  /** the palmettes on the band: light, they open like a fan and snap shut */
  palms: {
    at: { rest: 0, run: 0.35, wait: -0.9, win: 1.1, loss: -1, wind: 0.25, storm: 1.2, none: -0.6 }, breath: { rest: 0.26, run: 0.24, wait: 0.06, win: 0.4, loss: 0.02, wind: 0.2, storm: 0.3, none: 0.05 },
    hz: { rest: 0.42, run: 3.2, wait: 2, win: 2.4, loss: 0.3, wind: 2, storm: 4, none: 0.25 }, spring: { stiff: 330, damp: 11 }, blow: 17, tap: [9, 17], beat: 6, win: 19, most: [-1.6, 2.2],
  } satisfies LimbLook, /** wider, taller, spread wide; and leaning out */ palm: { wide: 0.2, tall: 0.13, turn: 0.06 },
  /** the scrolls that run out from them: they curl up and let go */
  scrolls: {
    at: { rest: 0, run: -0.35, wait: 0.9, win: -1, loss: 0.9, wind: -0.2, storm: -1.1, none: 0.5 }, breath: { rest: 0.2, run: 0.2, wait: 0.05, win: 0.35, loss: 0.02, wind: 0.16, storm: 0.3, none: 0.05 },
    hz: { rest: 0.36, run: 2.8, wait: 1.5, win: 2, loss: 0.25, wind: 1.7, storm: 3.6, none: 0.2 }, spring: { stiff: 240, damp: 8.5 }, blow: -13, tap: [-7, -14], beat: 4, win: -14, most: [-1.9, 1.7],
  } satisfies LimbLook, scroll: { turn: 0.13 },
  /** the carving that holds the board: it grips it in the wait and swings open with a win */
  sides: {
    at: { rest: 0, run: 0.15, wait: -0.8, win: 0.8, loss: -0.7, wind: 0.1, storm: 0.8, none: -0.3 }, breath: { rest: 0.14, run: 0.12, wait: 0.04, win: 0.35, loss: 0.02, wind: 0.1, storm: 0.25, none: 0.03 },
    hz: { rest: 0.27, run: 2.2, wait: 1.3, win: 2, loss: 0.2, wind: 1.5, storm: 3, none: 0.2 }, spring: { stiff: 260, damp: 10 }, blow: 10, tap: [5, 11], beat: 4, win: 14, most: [-1.4, 1.9],
  } satisfies LimbLook, side: { turn: 0.075 },
  /** the crown over the great ruby hops and settles; folded it sits down on the stone */
  crown: {
    at: { rest: 0, run: 0.25, wait: -0.5, win: 0.9, loss: -0.9, wind: 0.2, storm: 1, none: -0.5 }, breath: { rest: 0.12, run: 0.2, wait: 0.05, win: 0.5, loss: 0.02, wind: 0.16, storm: 0.4, none: 0.03 },
    hz: { rest: 0.5, run: 3.6, wait: 2, win: 2.4, loss: 0.3, wind: 2.2, storm: 4.4, none: 0.25 }, spring: { stiff: 420, damp: 12 }, blow: 20, tap: [14, 26], beat: 9, win: 30, most: [-1.6, 2.6],
  } satisfies LimbLook, /** how far it goes up, how much bigger it gets, how it tilts with a blow from a side */ hop: { up: 9, k: 0.07, tilt: 0.05 },
  /** the velvet swags: heavy, they swing on their upper edge; `most`: their ends stay behind the band. `cord`: they are drawn out by a blow */
  swags: {
    lean: { rest: 0, run: -0.03, wait: 0, win: 0, loss: 0, wind: -0.015, storm: -0.05, none: 0 } satisfies By<number>, gust: { rest: 0.02, run: 0.035, wait: 0.005, win: 0.05, loss: 0.012, wind: 0.03, storm: 0.055, none: 0.01 } satisfies By<number>,
    hz: { rest: 0.3, run: 2, wait: 1, win: 1.5, loss: 0.25, wind: 1.6, storm: 3, none: 0.22 } satisfies By<number>, spring: { stiff: 70, damp: 3 }, blow: 0.62, tap: [0.2, 0.5], near: 420, most: 0.085, apart: 0.37,
    cord: { stiff: 260, damp: 7.5, blow: 2.6, tap: [0.9, 2], win: 2.4, most: 0.17 },
  },
  /** the rosettes under the band: their drops swing */
  drops: {
    lean: { rest: 0, run: 0.2, wait: 0, win: 0, loss: 0, wind: 0.08, storm: 0.4, none: 0 } satisfies By<number>, gust: { rest: 0.07, run: 0.18, wait: 0.012, win: 0.3, loss: 0.03, wind: 0.12, storm: 0.3, none: 0.04 } satisfies By<number>,
    hz: { rest: 0.55, run: 4, wait: 1, win: 2.6, loss: 0.35, wind: 2.8, storm: 6, none: 0.3 } satisfies By<number>, spring: { stiff: 120, damp: 4.6 }, blow: 7, tap: [1.8, 4], near: 220, most: 0.8, apart: 0.17,
    cord: { stiff: 420, damp: 13, blow: 2, tap: [0.6, 1.4], win: 2, most: 0.22 },
  },
  /** the rope runs to the crest and the beads away from it: units a s; pulled by a tap, jammed by a blow; it trembles like a string in the wait */
  rope: {
    v: { rest: 0, run: 190, wait: 0, win: -110, loss: 0, wind: 45, storm: 380, none: 0 } satisfies By<number>, follow: 6, spring: { stiff: 260, damp: 15 }, tap: [11, 30], jam: 15, loss: -12, /** the clap throws it so far */ clap: 34, taut: { y: 3, hz: 21, off: 5 }, beads: -0.6,
  },
  /** the stars of the band turn over like coins: `every`: one of them, s */
  flips: { every: { rest: 1.9, run: 0.15, wait: Infinity, win: 0.32, loss: Infinity, wind: 0.34, storm: 0.07, none: 4 } satisfies By<number>, spring: { stiff: 55, damp: 9 }, near: 240 },
  /** Lights that run over the beads, two on each side, one after another from the crest to the ends: how fast, units a s, how bright; between two beads the light is so low */
  glints: { v: { rest: 120, run: 620, wait: 0, win: 520, loss: 60, wind: 300, storm: 1000, none: 60 } satisfies By<number>, a: { rest: 0.75, run: 1, wait: 0, win: 1, loss: 0.15, wind: 0.9, storm: 1, none: 0.25 } satisfies By<number>, n: 2, low: 0.12, rate: 6 },
  /** the stars and the small rubies: how bright, how far that goes up and down, how fast; `apart`: each is so far behind the one before it, of a round */
  gems: {
    base: { rest: 0.08, run: 0.25, wait: 0.03, win: 0.55, loss: 0, wind: 0.25, storm: 0.85, none: 0 } satisfies By<number>, amp: { rest: 0.4, run: 0.6, wait: 0.08, win: 0.45, loss: 0.04, wind: 0.4, storm: 0.15, none: 0.12 } satisfies By<number>,
    hz: { rest: 0.27, run: 1.9, wait: 1, win: 1.6, loss: 0.2, wind: 1.2, storm: 2.8, none: 0.2 } satisfies By<number>, apart: 0.11, sharp: 5, follow: 8, blow: 1, fade: 3.2, beat: 0.8, near: 260,
  },
  /** The great ruby beats like a heart: two beats and a rest, `s` long; how bright it is between them; how much it swells; a beat of the wait, a tap, a blow and a win throw it, a loss puts it out */
  heart: {
    s: { rest: 2.6, run: 0.62, wait: Infinity, win: 0.55, loss: Infinity, wind: 0.8, storm: 0.3, none: Infinity } satisfies By<number>, low: { rest: 0.16, run: 0.3, wait: 0.06, win: 0.7, loss: 0, wind: 0.3, storm: 0.85, none: 0 } satisfies By<number>, beat: { rest: 0.34, run: 0.4, wait: 0, win: 0.3, loss: 0, wind: 0.4, storm: 0.15, none: 0 } satisfies By<number>,
    at: [0.09, 0.27], soft: 0.09, second: 0.65, fade: 3.4, k: 0.07, tap: [0.4, 0.8], blow: 0.45, wait: 0.9, win: 1.3, dull: 0x9c8494, rate: 6,
  },
  /** all that hangs under the crest gives under a blow, units, and springs back: a reel that strikes (the last one harder), a tap, the slam of the word, the clap of the way in */
  body: { spring: { stiff: 620, damp: 17 }, blow: 95, last: 1.7, tap: [70, 125], beat: 30, slam: 260, clap: 330, most: 11 },
  /** The word: it burns; as a win comes it is lifted off the board and slammed back on it, a flash runs out from behind it; a tap and a blow make it jump. `from`: how big it is lifted; the light of the slam */
  word: { from: 0.24, down: 5.5, spring: { stiff: 900, damp: 19 }, tap: [0.5, 1], blow: 0.5, clap: 1.8, most: 0.3, /** under so much of a win it is not slammed again */ again: 0.12, flash: { k: 3.4, tall: 0.62, a: 0.95, s: 0.42, tint: 0xffb040 } },
  /** the way in and out: they are folded; the clap throws them open */ folded: -1.3, clap: { limb: 16, swag: 0.9, cord: 3, drop: 6 },
  /** a win: waves go out from the ruby, so many, so far apart; how soon one comes to a part, units a s */
  wave: { n: 3, every: 0.42, v: 1500, gems: 1 },
} as const;
