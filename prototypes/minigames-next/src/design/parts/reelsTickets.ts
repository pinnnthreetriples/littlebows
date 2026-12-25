// Won attempts on the lines of «Барабаны» (games/reels/win/tickets.ts): the ticket that leaps out of each winning watch, how they are drawn together, the great ones that are the player's, their way into
// the console's capsule. Units of the stage 1170 wide, times in s, turns in rad.
import { winLook } from "./reelsWin";

const HUE = winLook.hues.watch;
export const ticketsLook = {
  /** the show of one ticket is as strong as a win of so many stars, of more than one as this (reelsWin.ts `tiers`, `power`) */
  worth: [60, 250],
  /** the watches race and ring so much quicker than in a win of stars, where a sum runs meanwhile */
  act: 1.3,
  /** so many can leap out at most, so many great ones stand and fly at most; how much sooner all of it goes in a row of spins, in the quick mode, once the finger is in a hurry */
  pool: 12, most: 5, row: 1.25, quick: 2.5, hasty: 2.6,
  /** the dark side of a ticket: so far under it, its colour; its back as it turns over; never quite edge on */
  side: { y: 12, tint: 0x10105a }, back: 0x8fa4e8, edge: 0.1,
  /** Out of a watch: so long after its ring, as its lid swings open; from how small, how big it hangs; how high it is thrown, the next ones by turns so much higher; how far to its side; how often it turns over on the way, how it leans */
  leap: { wait: 0.05, s: 0.42, from: 0.2, k: 0.84, over: 2.2, up: 250, vary: 46, out: 0.14, turns: 2, lean: 1.3, /** the light that flies out of the dial with it */ sparks: { n: 7, size: 0.4, v: 760 }, glint: { size: 46, grow: 6, life: 0.34, fade: 4.5, turn: 3 } },
  /** they hang there until the last one is up, and so long more: how they float; no longer than `patience` is waited for any of them */
  hang: { s: 0.1, y: 9, hz: 7, turn: 0.07, patience: 2.4 },
  /** They gather into a wheel that turns like the hands of a clock, faster and faster, and shuts: how wide it is; when it is whole and when it begins to shut (shares of the time), how quickly it does (`pow`); how far round it goes and how that hastens; how big they are in it and as they
   *  meet; the light that gathers in its middle */
  wheel: { s: 0.78, r: 235, whole: 0.42, shut: 0.5, pow: 2.2, turn: 9.5, hasten: 2.1, k: 0.74, end: 0.5, core: { from: 5, to: 11, a: 1, tint: 0xb4d4ff } },
  /** the light behind one that flies: how long at so many units a s, how wide, how bright */
  tail: { v: 2600, long: 2.2, w: 2.8, a: 1, tint: 0x7cc0ff, /** on the way home it is gold */ home: 0xffcf70 },
  /** They clap together: the flash, two rings, lights; units of the quake, for one ticket and for more; how much of the lamps */
  clap: { quake: [12, 20], lamps: 0.8, streaks: [12, 24], gears: [3, 7], flash: { size: 6.4, s: 0.22, a: 0.95, tint: 0xd8e8ff }, hoop: { from: 1.6, to: 9.5, s: 0.46, a: 0.95, lag: 0.07, tints: [HUE.ring, 0xffcf70] } },
  /** The great ones: how big until the sum is there and beside it (a share of the sum's own size), one alone and a fan; the fan: the turn from one to the next, how far under them the point is about which they are spread; how it springs open; how it gives under the clap */
  fan: { alone: [1.5, 1.24], k: [1.02, 0.77], turn: 0.35, r: 330, up: 10, openS: 0.3, over: 3.2, lag: 0.035, give: { k: 0.42, damp: 9.5, w: 26 }, /** they breathe */ breath: 0.022, hz: 5, rock: 0.03, /** the burst behind the clap */ shine: 0.55, /** while they stand a wave runs through them: each leaps in its turn */ hop: { at: 0.5, lag: 0.09, s: 0.26, y: 44, k: 0.13 } },
  /** The sum rams them from the left as it is struck in, and they fly aside to their place beside it: from how far it comes, in so many s, faster and faster, how it leans; how they swing there. How much room is kept for them, units of the sum's own */
  ram: { x: -760, s: 0.17, pow: 2.1, lean: -0.12, /** the clap has this long to itself */ after: [0.1, 0.16], damp: 10, w: 24, tilt: 0.5, /** the digit stays whole as it breathes and rocks */ room: [356, 424] },
  /** how big the sum is, its strength among wins (reelsTally.ts `share`), how big its word; how long they stand, one and more; how far under the middle of the free rows the sum stands so that its word has room over it; how much room it and its word need up and down */
  sum: { share: [0.55, 1], word: 0.98, stand: [0.62, 1.05], low: 104, up: 440, down: 250, /** its word stands clear of the counter's foot: so far is that word's upper edge over the sum's middle */ clear: 372 },
  /** Home: one after another, the uppermost first; it draws itself back, is thrown up and to the side and falls into the capsule, faster and faster; how often it turns over; how small it arrives */
  home: { gap: 0.21, s: 0.62, crouch: 0.2, back: 46, swell: 0.16, pow: 1.55, out: [110, -520], over: [60, -640], turns: 2, lean: 0.9, end: 0.24, sparks: { n: 9, size: 0.34, v: 900 }, last: { n: 18, size: 0.4, v: 1500 }, ring: { from: 1.4, to: 6.4, s: 0.32, a: 0.9 }, quake: [4, 9], glow: { size: 300, grow: 0.9, life: 0.24, fade: 4.5, alpha: 0.26 } },
} as const;
