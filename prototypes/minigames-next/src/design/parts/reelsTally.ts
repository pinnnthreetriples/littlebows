// The sum of a good win as it grows in the middle of the field of «Барабаны» (games/reels/win/tally.ts): great gold numbers in a warm light, no
// plate; what the winners give pours into them, and at the end they fly up into the counter. Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
export const tallyLook = /* @__PURE__ */ skinned({
  /** it comes for a win of so many stars; how long the smallest of them and the full win count, how long the sum stands, how long the counter has it then */
  from: 100, count: [1.05, 1.4], stand: 0.42, hold: 0.4, /** so quickly it goes out when the next spin takes it away */ offS: 0.12,
  /** where it stands in the free rows: how near to the winners (0: in the row beside them, 1: in the middle of what is free) */
  far: 0.36,
  /** the numbers: 207x260 each; between two of them; the star after them; how big the row is as it starts and with the whole sum on it; the widest it may be */
  digit: { most: 4, gap: 26, k: 1, starW: 178, star: 0.62, grow: [0.88, 1.14], room: 1040, /** with a blow in it */ inner: 1090, fit: 13 },
  /** it springs up; a number that has changed hops, a whole fifty is a punch, a star that has come knocks */
  open: { s: 0.34, from: 0.3, over: 2.2 }, hop: { y: 15, s: 0.14 }, punch: { each: 50, k: 0.1, s: 0.26, white: 0.45 }, knock: { k: 0.035, s: 0.12 },
  /** the whole sum: a blow, the white of it, the light that runs over the numbers, how it breathes */
  last: { k: 0.2, s: 0.42, white: 0.75, sheen: { lag: 0.07, s: 0.34, a: 0.5 }, streaks: 18, /** they jump out at its two ends, so far from its middle */ side: 440, coins: 10, jolt: 7, breath: 0.012, hz: 5 },
  /** behind it: a dark the symbols sink into, a warm light, slow rays; each its size by the row's own */
  dark: { tint: 0x0c0226, w: 1.75, h: 2.5, a: 0.86 }, glow: { w: 1.22, h: 1.75, a: [0.4, 0.85], pulse: 0.1, hz: 9 }, rays: { k: 1.55, a: [0.25, 0.7], turn: 0.5 },
  hoop: { /** it begins round the numbers, not across them */ from: 2.1, to: 4.2, s: 0.55, a: 0.85 },
  /** the flight: it crouches, then goes up quicker and quicker, smaller and smaller, light behind it; what is left of its size at the counter */
  fly: { s: 0.44, crouch: 0.26, dip: 34, swell: 0.07, end: 0.3, pow: 2.1, tail: [1.5, 5.5], tailA: 0.9, /** it begins under the numbers, not across them */ under: 190 },
  /** the winners' stars fall in at its two ends, never over the numbers: how far from its middle; s between two of them */
  pour: 455, every: 0.085,
} as const, home.tally);
