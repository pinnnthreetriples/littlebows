// The sum of a good win as it grows in the middle of the field of «Барабаны» (games/reels/win/tally.ts): great gold numbers in a warm light, no
// plate; what the winners give pours into them, and at the end they fly up into the counter. Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
export const tallyLook = /* @__PURE__ */ skinned({
  /** it comes for a win of so many stars; how long the smallest of them and the full win count, how long the sum stands, how long the counter has it then; in a row of spins so much of that */
  from: 21, count: [0.62, 1.25], stand: [0.26, 0.42], hold: 0.35, row: 0.7, /** so quickly it goes out when the next spin takes it away */ offS: 0.12,
  /** where it stands in the free rows: how near to the winners (0: in the row beside them, 1: in the middle of what is free) */
  far: 0.36,
  /** the numbers: 207x260 each; between two of them; the star after them; how big the row is as it starts and with the whole sum on it, a small win and the full one; the widest it may be */
  digit: { most: 4, gap: 14, k: 1, starW: 192, star: 0.66, /** the dark line round the star, as the numbers have one */ rim: { k: 1.09, tint: 0x1a0c3a }, grow: [0.72, 1.16, 1.36], room: 1010, /** with a blow in it */ inner: 1120, fit: 13 },
  /** it springs up; a number that has changed hops, every eighth of the sum is a punch, a star that has come knocks */
  open: { s: 0.3, from: 0.45, over: 2.6, /** its dark is there at once, the numbers bright so soon after it */ wait: 0.04, inS: 0.05, /** it does not begin at nothing: a share of the sum */ first: 0.06 }, hop: { y: 9, s: 0.12 }, punch: { parts: 8, k: 0.09, s: 0.16, white: 0.4 }, knock: { k: 0.045, s: 0.12 },
  /** it runs up faster and faster to so much of the sum, holds its breath there `s` s and trembles harder and harder (units, rad/s); its light sinks meanwhile */
  hang: { at: 0.96, s: 0.13, shake: 6, hz: [97, 131], low: 0.35 },
  /** the last number falls: from so near the player, in so many s, quicker and quicker (`pow`) */
  fall: { from: 1.5, s: 0.11, pow: 3.2, /** no wider than this, units: a long one is near already */ most: 1110 },
  /** the whole sum has struck: it gives and swings back, the white of it, the light that runs over the numbers, how it breathes */
  last: { k: 0.17, damp: 8.5, w: 27, s: 0.42, white: 0.9, sheen: { lag: 0.07, s: 0.34, a: 0.55 }, streaks: [12, 26], coins: [5, 16], quake: [10, 18], breath: 0.012, hz: 5 },
  /** behind it: a dark the symbols sink into, the winners' light, slow rays; each its size by the row's own */
  dark: { tint: 0x0c0226, w: 2, h: 2.7, a: 1 }, glow: { /** violet, so that the gold is clear of it, with so much of the winners' light in it */ tint: 0x4a12c8, hue: 0.3, w: 1.5, h: 2, a: [0.2, 0.42], pulse: 0.1, hz: 9, hit: 0.5 }, rays: { k: 1.7, a: [0.12, 0.42], turn: 0.5, tint: 0.7 },
  hoop: { /** it begins round the numbers, not across them */ from: 4.5, to: 11, s: 0.5, a: 1 },
  /** the flight: it crouches, then goes up quicker and quicker, smaller and smaller, light behind it; what is left of its size at the counter */
  fly: { s: 0.4, crouch: 0.24, dip: 40, swell: 0.08, end: 0.3, pow: 2.4, tail: [1.5, 5.5], tailA: 0.9, /** it begins under the numbers, not across them */ under: 190 },
  /** The whole sum at once: a win under `from` on the middle of its line, any win of the quick mode where the field is free. `k`: how big (its numbers are 260 units high);
   *  it is thrown there from `from` of it in `s` s, a little too far (`over`); how long it stands, flies up, stands in the counter; how dark it is behind it, how it jolts the theatre */
  stamp: {
    small: { k: 0.86, from: 0.4, s: 0.18, over: 2, stand: 0.36, flyS: 0.2, hold: 0.2, dark: 0.75, quake: 8, /** on the edge of the winners' cards, cells from their middle: they are seen over it */ down: 0.44 },
    quick: { k: 1.16, from: 0.6, s: 0.12, over: 2, stand: 0.26, flyS: 0.12, hold: 0.1, dark: 1, quake: 10, down: 0 },
  },
  /** the winners' stars fall in at its two ends, never over the numbers: how far from its middle, a share of its width; s between two of them; what each strikes out of it */
  pour: 430, every: 0.075,
} as const, home.tally);
