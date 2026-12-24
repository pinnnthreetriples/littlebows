// The life of the field of «Сапёр» while nobody opens a hat (games/sapper/life.ts): what moves by itself after «ИГРАТЬ» and between
// two hats. Two ways to choose from, `?sapLife=1|2` in the demo (0: the still field as it was): 1, `lights`: two spotlights look for a
// hat, the one they find shows off; 2, `shuffle`: the hats change places. Sizes in px of the 390 × 844 stage, times in seconds, turns
// in degrees, like sapper.ts. Every motion is a function of time or a spring: nothing is made in a frame.
import type { ColorName } from "../tokens";

/** [second, value] pairs, eased between (fx/curves.ts `keyed`) */
type Keys = readonly (readonly [number, number])[];

export const sapperLife = {
  /** which one the game plays (0: none until the owner chooses), how many there are */
  chosen: 0, ways: 2,
  /** the life comes up and goes still at these rates (1/s); under `off` it is still; a hat is picked: what is in the air lands `hurry` times faster */
  level: { up: 3, down: 14, off: 0.012, hurry: 6 },

  /** springs [speed rad/s, how fast they ring out]: a hat's squash, its flags behind its motion, its podium */
  springs: { squash: [31, 0.36], flags: [15, 0.24], podium: [34, 0.3] },
  /** the squash makes the hat this much wider as it gets lower; the flags hang back by `drag` deg for a px/s (at most `most`), open like a
   *  skirt as it falls (`skirt`); each flag a little more or less than its neighbour */
  body: { wide: 0.72, drag: 0.085, most: 34, skirt: 0.07, uneven: 0.16 },
  /** wind in the flags at rest */
  wind: { deg: 5, period: 0.92, lag: 0.13, gust: 3.7, low: 0.25 },
  /** the landing: the push of the squash, of the podium, the ring of light, the dust */
  land: { squash: 5.2, podium: 3.6, ring: { time: 0.42, from: 0.7, to: 1.5, alpha: 0.85 }, dust: 5, dustK: 0.85 },
  /** the hat's shadow gets smaller and lighter with its height (at `high` px) */
  shadow: { high: 90, k: 0.45, alpha: 0.6 },

  /** a hop: the crouch before it, its squash, the stretch in the air */
  hop: { crouch: 0.12, squat: 0.17, stretch: 0.11, time: 0.4, high: 26, lean: 5 },
  /** the lamps run along their rows */
  lamps: { period: 1.15, wave: 5, k: 1.45, sharp: 3 },

  lights: {
    /** the hats dance: each hop of `period`, `high` px, leaning now to one side, now to the other; the dance goes over the field in a wave and
     *  comes and goes (`tide`: its period; at its lowest `ebb` of it is left) */
    dance: { period: 0.66, high: 5.5, deg: 3.4, squash: 0.05, col: 0.16, row: 0.23, tide: 5.2, ebb: 0.18, tideRow: 0.3 },
    /** the hats out of the light, and in the dark of the opening */
    lit: { off: 0.86, dark: 0.34, on: 1 },
    /** the veil over the room in the opening */
    veil: { color: "night5" as ColorName, alpha: 0.72, up: 9, down: 5, size: 4 },
    spot: {
      /** where the two lamps hang (over the screen's top corners), how far past its aim a beam reaches, how strong it is */
      lamps: [{ x: 4, y: -170 }, { x: 386, y: -170 }], len: 1.16, alpha: 0.62, wide: 0.6,
      /** the light round the hat it has found and the pool under it */
      halo: { size: 196, alpha: 0.5, color: "gold6" as ColorName }, pool: { w: 150, h: 50, alpha: 0.8, y: 14 },
      /** the hat is lit within `near` px of the aim, not at all past `far` */
      near: 34, far: 104,
      /** the aim runs after its hat on a spring [speed, damping], swaying a little */
      chase: [4.6, 0.82], sway: { x: 5, y: 4, period: 2.9 },
      /** it has found the hat (px), rests on it before the hat answers and after */
      found: 15, before: 0.05, after: 0.12,
      /** a lamp strikes: its light flickers up over these seconds */
      strike: [[0, 0], [0.04, 1.5], [0.1, 0.35], [0.17, 1.35], [0.34, 1]] as Keys,
      up: 5, down: 12,
      /** a picked hat has both lamps: they rush to it on this spring, their beams narrow to it and grow stronger, the rest of the room
       *  goes this dark (0 … 1 of the opening's dark) at `rate` */
      pick: { chase: [15, 0.78], up: 11, wide: 0.27, alpha: 0.95, halo: 1.7, dark: 0.64, rate: 9 },
      /** its aim over the hat's foot */
      aimY: -40,
      /** the light round its aim between two hats */
      empty: 0.35,
    },
    /** what the found hats do, in turn; after `each` of them all the field answers the wand */
    acts: ["peek", "bow", "peek", "rattle", "peek", "hop"] as const, each: 6,
    /**
     * It lifts its brim on one side: light and sparks come out from under it, it holds, trembling, and slams shut.
     * `deg`: how far it is open at a second; `foot`: its brim's half, the other side stays on the podium; `shut`: from when on, how long it falls.
     */
    peek: {
      deg: [[0, 0], [0.13, 0], [0.36, 25], [0.47, 19], [0.78, 22], [1.06, 27]] as Keys, foot: 45, lift: 2, shut: 1.06, fall: 0.11, squat: 0.13, crouch: 0.13,
      tremble: { deg: 1.5, period: 0.085, from: 0.42 },
      glow: { x: 17, y: -8, w: 118, h: 58, alpha: 1 }, rays: { x: 12, y: -4, w: 104, h: 150, deg: 46, alpha: 0.95, color: "gold5" as ColorName, swing: 5, period: 0.36 },
      light: [[0.12, 0], [0.34, 1], [1.06, 1], [1.2, 0]] as Keys, sparks: { from: 0.24, every: 0.05, x: 30, y: -10 },
    },
    /** something inside wants out: it shakes harder and harder and jumps */
    rattle: { time: 0.72, deg: 7.5, low: 0.25, period: 0.105, up: 4, dust: 0.13, high: 34 },
    /** a circus bow to both sides */
    bow: { deg: [[0, 0], [0.24, 17], [0.42, 15], [0.72, -13], [0.86, -11], [1.12, 0]] as Keys, up: [[0, 0], [0.22, 9], [0.45, 2], [0.7, 9], [0.95, 0]] as Keys, time: 1.12 },
    /** the wand flies over the field, row after row, and every hat it passes hops */
    wand: { time: 3.1, x: 236, rows: 3, top: 151, bottom: 743, wave: 14, waves: 5, tail: 26, lean: 0.055, most: 38, near: 78, trail: 0.018, high: 24, in: 0.12, out: 0.2, glow: 74, twinkle: 0.16 },
    /** motes in the light */
    motes: { n: 16, rise: 15, sway: 13, period: 4.4, size: [6, 14], alpha: 0.75, from: 740, to: 130, color: "gold4" as ColorName, fade: 90 },
    /**
     * After «ИГРАТЬ»: the room goes dark, one lamp strikes on the first hat, the other on the last, they run to the middle, and with the jump of the
     * middle hat all the lights are on. Seconds from its start.
     */
    opening: { dark: 0.02, strikes: [0.3, 0.62], hats: [0, 8], run: 0.98, burst: 1.62, high: 50, wave: 0.075, waveHigh: 30, stars: 30, end: 2.25 },
  },

  shuffle: {
    /** at rest the hats only breathe */
    breath: { period: 2.2, squash: 0.036, deg: 1.8, col: 0.13, row: 0.21 },
    /** a hat on its way to another podium: it crouches, goes round in half an orbit (`bulge`: how far aside, a share of the way, within `min` … `max`),
     *  in front it is nearer, behind farther and darker, and leans into the way */
    fly: {
      crouch: 0.11, squat: 0.15, bulge: 0.36, min: 44, max: 84, edge: 0.6, front: 0.24, back: 0.2, dark: 0.3, high: 20, lean: 15, rush: 0.4,
      /** seconds for the way: `time` and `more` for every 100 px */
      time: 0.4, more: 0.13, motes: 0.028,
    },
    /** the mixes at rest, in turn: a pair, two pairs at once, a round of three, a wave of hops, a row, quick pairs; the rest after each */
    acts: ["pair", "two", "three", "wave", "row", "two", "quick"] as const,
    rest: [0.12, 0.42], quick: { n: 4, speed: 1.75, rest: 0.02, after: 0.7 },
    /** after a hat has opened the others are mixed anew */
    again: { n: 2, speed: 1.35, rest: 0.04, after: 0.4 },
    /** a row moves one place on, the last one goes back round behind them */
    row: { step: 0.07 }, three: { step: 0.05 },
    /** all the hats hop in a wave, out from one of them */
    wave: { step: 0.055, high: 20, after: 1 },
    /** a light stands on the podium that waits for its hat */
    wait: { alpha: 0.7, up: 9, down: 7, size: 104 },
    /**
     * After «ИГРАТЬ»: the hats leave their podiums, go round the field in a ring and land one after another on new ones. `ring`: its middle and its
     * half-width and half-height; `near`: how much bigger below than above; `turns`: how many places they go round, `from` where the first stands (deg).
     */
    opening: {
      ring: { x: 195, y: 452, w: 140, h: 200 }, near: 0.13, dark: 0.16, turns: 11, crouch: 0.14, out: { step: 0.026, time: 0.5 }, spin: 2.1, from: -135, home: { at: 1.3, step: 0.07, time: 0.44, high: 52 },
      order: [4, 1, 2, 5, 8, 7, 6, 3, 0], motes: 0.045, stars: 26, end: 0.22,
    },
  },

  /** the sparks of the life: out of a lifted hat, the wand's dust, behind a flying hat */
  fx: {
    peek: { arts: ["fx_glint", "fx_star"], vMin: 70, vMax: 190, sizeMin: 7, sizeMax: 17, lifeMin: 0.45, lifeMax: 0.85, fade: 3, g: 210, drag: 1.2, spread: 0.55 },
    dust: { arts: ["fx_glint", "fx_glint", "fx_star"], vMin: 6, vMax: 46, sizeMin: 6, sizeMax: 16, lifeMin: 0.4, lifeMax: 0.95, fade: 2.4, g: 90, drag: 1 },
    trail: { arts: ["fx_glint"], vMin: 2, vMax: 16, sizeMin: 7, sizeMax: 14, lifeMin: 0.22, lifeMax: 0.42, fade: 4, g: 20, drag: 1 },
    land: { arts: ["fx_glint", "fx_star"], vMin: 50, vMax: 130, sizeMin: 6, sizeMax: 13, lifeMin: 0.3, lifeMax: 0.55, fade: 3.5, g: 150, drag: 1.6, aMin: -2.9, aMax: -0.24 },
    burst: { arts: ["fx_star", "fx_glint"], vMin: 150, vMax: 430, sizeMin: 9, sizeMax: 20, lifeMin: 0.5, lifeMax: 1, fade: 2.6, g: 150, drag: 1.9 },
  },
} as const;
