// The look of the climax of «Тапай, заводи» (games/reels/windFinale.ts): twelve strikes, the watch swells and breaks open, all that was in it scatters over the reels, hangs, and falls into them.
// Units of the stage 1170 wide, times in s, turns in rad.
import type { ArtName } from "../art";
import { watchLook } from "./reelsWatch";
type Pair = readonly [number, number];
/** a thing that flies out of the watch: its picture, how big, how heavy (0 light and quick, 1 heavy and slow); where it sat on it, if not in its middle */
export interface Thing { readonly art: ArtName; readonly k: number; readonly w: number; readonly at?: { readonly x: number; readonly y: number } }

/** Everything that flies out of it is a part of the watch as it was wound (reelsWatch.ts), and rubies and cards. */
const PARTS = {
  /** what is left of the watch when it has broken open, the lowest first: its middle, a share of the picture's height; a hand of light wipes it away */
  husk: [["rl_wa_plate", 0.5], ["rl_wa_dial", 0.5], ["rl_wa_case", watchLook.parts.case]] as readonly (readonly [ArtName, number])[],
  /** the twelve numerals, I … XII: each leaves from its own place on the dial */
  numerals: Array.from({ length: watchLook.numerals }, (_, i) => `rl_wa_n${i + 1}` as ArtName) as readonly ArtName[],
  numeralK: 1.25,
  /** the gears of its movement, its hands, rubies, cards: they leave from the middle; the crown is shot off its neck. A weak phone throws only the first of them */
  things: [
    { art: "rl_wa_gear0", k: 1.15, w: 1 }, { art: "rl_cd_star", k: 1.1, w: 0.3 }, { art: "rl_wa_minute", k: 1, w: 0.2 }, { art: "rl_pt_hub", k: 1.3, w: 0.45 },
    { art: "rl_wa_crown", k: 1, w: 0.35, at: watchLook.crown }, { art: "rl_wa_hour", k: 1, w: 0.15 }, { art: "rl_cd_back", k: 1.1, w: 0.25 }, { art: "rl_wa_balance", k: 1.2, w: 0.65 },
    { art: "rl_pt_hub", k: 1, w: 0.3 }, { art: "rl_wa_gear2", k: 1.4, w: 0.55 }, { art: "rl_cd_star", k: 1.1, w: 0.35 }, { art: "rl_wa_gear0", k: 0.85, w: 0.75 },
    { art: "rl_pt_hub", k: 1.15, w: 0.4 }, { art: "rl_cd_back", k: 1.1, w: 0.2 }, { art: "rl_wa_gear1", k: 1.3, w: 0.85 }, { art: "rl_wa_gear1", k: 1, w: 0.5 },
  ] as readonly Thing[],
} as const;

export const finaleLook = {
  parts: PARTS,
  tints: { gold: 0xffc04a, pale: 0xffe2a0, amber: 0xff9a2c, ruby: 0xff3a52, royal: 0x2f55e0 },
  /** the clock strikes: the light in the dial beats once, then the twelve numerals flash round, one after another */
  strike: { pulse: { at: 0.03, s: 0.2, k: [2, 7.5] as Pair, a: 0.8 }, at: 0.09, round: 0.19, s: 0.13, k: [2.1, 0.5] as Pair, glow: 1.5 },
  /** time is let go: the watch is drawn together, then swells in its place, faster and faster; light breaks out from behind its rim and out of its window */
  swell: { s: 0.25, sink: 0.07, /** a share of it */ down: 0.22, k: 0.26, tap: 0.05, beams: 20, from: 300, out: 620, wide: [0.8, 1.9] as Pair, long: [0.5, 1.7] as Pair, turn: 0.5, star: 1.5, heart: { k: [1.5, 6.5] as Pair, a: 1 } },
  /** it breaks open: the blow, its light, two rings one after another */
  burst: { quake: 32, y: 20, s: 0.3, k: 2.3, lightS: 0.34, hoops: [{ at: 0, to: 7.2, s: 0.42, a: 1 }, { at: 0.07, to: 5.2, s: 0.5, a: 0.75 }] as const, sayAt: 0.2 },
  /** the husk is wiped away by a hand of light, once round; gold dust runs off it */
  wipe: { at: 0.02, s: 0.3, pow: 1.3, hand: 0.74, wide: 2.6, r: 366, n: 3, dust: { v: [500, 1500] as Pair, size: [16, 46] as Pair, life: 0.55, fade: 3, drag: 2.4, g: 500 } },
  /** they fly: light ones and heavy ones, units a s; drawn down a little, held back by the air; how they turn; an edge gives them back so much; `r`: how thick they are, a share of their width */
  fly: { v: [3300, 1750] as Pair, wild: 0.3, lift: 260, g: 1500, drag: 0.55, spin: [16, 5] as Pair, keep: 0.8, rub: 0.7, r: 0.42, from: 0.45, inS: 0.09, core: 90, edge: 14, trail: { from: 700, full: 3200, long: 0.85, wide: 1.7, a: 0.75 } },
  /** time all but stands: when (s since it broke open), how soon, how long, how much of it goes on; then they float on till the reels brake */
  hang: { at: 0.42, inS: 0.07, s: 0.2, k: 0.06, float: 0.5, outS: 0.12, shine: { k: 1.3, s: 0.3, every: 3 } },
  /** an edge that is struck: a dent of light along it, how long; sparks */
  dent: { n: 12, s: 0.24, long: [1.4, 3.6] as Pair, thick: 0.9, a: 1, bump: 0.22, hz: 46, damp: 13, spark: { arts: ["rl_fm_streak"] as readonly ArtName[], vMin: 500, vMax: 1700, sizeMin: 50, sizeMax: 130, lifeMin: 0.14, lifeMax: 0.32, fade: 6, g: 1400, drag: 2.5, align: true }, sparks: 3 },
  /** a tap while they fly: they are thrown away from the finger */
  push: { v: 1900, far: 620, spin: 9 },
  /** they fall into the reels, a share into each: drawn to it as they float (a s), lined up over it with a snap (`line`); then, so long before the reel strikes (`s`), a little up and down, drawn out by their speed,
   *  the lowest first, the last one as the reel strikes; `under`: how far under the console's edge */
  fall: { draw: 5, line: { s: 0.14, lag: 0.01, over: 1.9, shiver: 5, hz: 90 }, s: 0.32, up: 90, upTo: 0.45, pow: 2.6, thin: 0.3, long: 1.1, lag: 0.055, under: 190, trail: 2.2, beam: { wide: 5, long: 1.9, a: 0.85 } },
  /** a share has struck home at the foot of its reel */
  home: { y: -30, s: 0.26, k: 1.15, sparks: 9, dust: 7, spark: { arts: ["rl_fm_streak"] as readonly ArtName[], vMin: 700, vMax: 2300, sizeMin: 60, sizeMax: 170, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 2600, drag: 1.4, aMin: -2.5, aMax: -0.64, align: true } },
} as const;
