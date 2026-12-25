// The numbers of a win of «Барабаны» (games/reels/numerals.ts): free gold digits, each an actor of its own. A place turns over like a die, a fast one runs in a smear, a new one falls in and throws the
// others aside, the whole sum locks from its last place to its first, a light runs over it, and its digits go up one after another. Units of the stage 1170 wide, times in s, turns in rad.
import { palette } from "../tokens";

export const digitsLook = {
  /** at most so many; 207x260 each, in their own proportions; between two of them, so that their outlines meet as in every number of the app; how wide a place is while it runs */
  most: 6, narrow: 1, gap: 14, run: 176, box: [207, 260],
  /** the soft shadow behind a digit (rl_bw_b*): where the digit's middle lies on its picture (shares), its colour */
  body: { ax: 0.5, ay: 0.4465, tint: palette.ink6 },
  /** A place turns over: how long a calm one and a running one take, changes nearer to each other than `near` are a run; how far a calm one goes too far; the edge of the die, a share of the digit's height;
   *  the colours of the side that comes from below and of the one that goes away over the top; how quickly the smear comes and goes, how much of it, how much of the digit is left in it and how much higher that is */
  roll: { slow: 0.2, fast: 0.062, near: 0.12, /** a calm one is done after so much of the time between two changes: the places never tell of two different numbers for long */ share: 0.6, over: 2.1, edge: 0.4, low: 0xa04a5c, high: 0xfff0d8, soft: 22, smear: 1, left: 1, tall: 0.1 },
  /** A new place: the first falls from so high (`drop`), a later one comes from the left edge (`x`, `y`: from where) in `s`, quicker and quicker, rams the others and throws them aside (units a s, less for each next one: `fade`), presses itself flat */
  born: { s: 0.15, /** a sum that is there at once: each next place so much later */ lag: 0.04, drop: -150, /** the great number's first one is thrown up to its place, out of the hat */ up: 330, x: -420, y: -70, from: 1.12, pow: 2, kick: 1150, fade: 0.72, turn: -0.35, squash: 0.34, hot: 0.9, /** the others hop from its blow */ hop: 26 },
  /** it gives under a blow and swings back; a digit that is thrown aside comes back on a spring */
  give: { damp: 9, w: 25, wide: 0.55, s: 0.6 }, spring: { k: 560, c: 27 }, /** how quickly a place takes the width of its digit */ snug: 26,
  /** a wave runs through the row: each place hops, `lag` after its neighbour */
  hop: { y: 30, s: 0.26, lag: 0.035, hot: 0.4 },
  /** the light of a blow on a digit: how quickly it goes out */
  hot: { tint: 0xfff0c8, damp: 9 },
  /** the last turn, from the last place to the first: how much later each next one, how long one takes, how hard it presses itself as it locks */
  lock: { lag: 0.075, s: 0.24, /** a new first place (999 to 1000): the others go over in one wave, `wave` after one another, and it rams them so long after the last of them has begun to turn: neither 900 nor a row of noughts is ever read */ wave: 0.032, ram: 0.1, squash: 0.14, hot: 0.75 },
  /** the light that runs over the row: how wide, how it leans, how bright, how long a run takes */
  sheen: { w: 120, lean: 90, a: 0.62, s: 0.62 },
  /** the star after them: how big, how much room it takes, how deep its side is and of what colour, as the digits' own, how it swings, its turn at a blow */
  star: { k: 0.92, w: 152, y: 12, x: 6, back: 18, side: palette.violet14, sway: 0.06, hz: 3.4, spin: 0.7 },
  /** they go up one after another: how much later each next one leaves (a share of the whole way), how far one draws itself back before, so much of its way, how small it arrives, how far to the side its way swings out */
  fly: { lag: 0.11, back: 70, crouch: 0.3, swell: 0.16, end: 0.3, pow: 2.3, bow: 90 },
} as const;
