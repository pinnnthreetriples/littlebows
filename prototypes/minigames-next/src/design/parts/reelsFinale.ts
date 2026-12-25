// The look of the climax of «Тапай, заводи» (games/reels/windFinale.ts): twelve strikes, the watch opens its dial and draws the whole screen into it (its paint: reelsHole.ts), we go down after it,
// through the clockwork, and out of it into the theatre; there all that was wound bursts over the reels, hangs, and falls into them.
// Units of the stage 1170 wide, times in s, turns in rad.
import type { ArtName } from "../art";
import { watchLook } from "./reelsWatch";
type Pair = readonly [number, number];
/** a thing that flies out of the watch: its picture, how big, how heavy (0 light and quick, 1 heavy and slow); to which side it leaves; it was not of the watch: the mouth has drawn it in first */
export interface Thing { readonly art: ArtName; readonly k: number; readonly w: number; readonly at?: { readonly x: number; readonly y: number }; readonly far?: true }

/** Everything that flies out of it is a part of the watch as it was wound (reelsWatch.ts), and rubies and cards. */
const PARTS = {
  /** the twelve numerals, I … XII: each leaves to its own side of the dial */
  numerals: Array.from({ length: watchLook.numerals }, (_, i) => `rl_wa_n${i + 1}` as ArtName) as readonly ArtName[],
  numeralK: 1.6,
  /** the gears of its movement, its hands, the stones of the clockwork, cards: the crown is shot off its neck. A weak phone throws only the first of them */
  things: [
    { art: "rl_wa_gear0", k: 1.6, w: 1 }, { art: "rl_cd_star", k: 1.35, w: 0.3, far: true }, { art: "rl_wa_minute", k: 1.25, w: 0.2 }, { art: "rl_wa_ruby", k: 1.35, w: 0.45, far: true },
    { art: "rl_wa_crown", k: 1.3, w: 0.35, at: watchLook.crown }, { art: "rl_wa_shard", k: 1.5, w: 0.6 }, { art: "rl_wa_hour", k: 1.3, w: 0.15 }, { art: "rl_wa_moon", k: 1.35, w: 0.3, far: true }, { art: "rl_wa_half", k: 1.5, w: 0.8 },
    { art: "rl_wa_star", k: 1.3, w: 0.35, far: true }, { art: "rl_wa_coil", k: 1.25, w: 0.1 }, { art: "rl_cd_back", k: 1.35, w: 0.35, far: true }, { art: "rl_wa_gear1", k: 1.9, w: 0.85 }, { art: "rl_wa_screw", k: 1.1, w: 0.4 },
    { art: "rl_wa_cog", k: 1.3, w: 0.4, far: true }, { art: "rl_wa_loz", k: 1.2, w: 0.25, far: true }, { art: "rl_wa_shard", k: 1.1, w: 0.3 }, { art: "rl_wa_gear2", k: 2, w: 0.55 }, { art: "rl_wa_star", k: 0.95, w: 0.1 },
    { art: "rl_wa_half", k: 1.1, w: 0.5 }, { art: "rl_wa_screw", k: 0.85, w: 0.15 }, { art: "rl_wa_loz", k: 0.9, w: 0.2 },
  ] as readonly Thing[],
} as const;

export const finaleLook = {
  parts: PARTS,
  tints: { gold: 0xffc04a, pale: 0xffe2a0, amber: 0xff9a2c, ruby: 0xff3a52, royal: 0x2f55e0 },
  /** the clock strikes: the light in the dial beats once, then the twelve numerals flash round, one after another */
  strike: { pulse: { at: 0.03, s: 0.2, k: [2, 7.5] as Pair, a: 0.8 }, at: 0.06, round: 0.17, s: 0.12, k: [2.1, 0.5] as Pair, glow: 1.5 },
  /** Time is let go. The watch draws breath, the screen is taken (`take`), its dial opens; the edges of the screen bend first, then all of it goes round and down into the dial, faster and faster, the last of it
   *  with a snap of light (`gulp`). The watch draws itself together and comes over us: we go down after the screen (`dive`), its hands before us, and fly through the clockwork (`flight`). At its end there is a
   *  light (`ember`), in it the theatre, small and wound up; it unwinds as it comes nearer (`out`), swings past its place and is slammed into it (`land`): there all that was wound bursts (`s`). From .. to: when. */
  swallow: {
    s: 2.58, take: 0.08, breath: 0.08, open: [0.08, 0.42] as Pair, pull: [0.1, 1.3] as Pair, pow: 2.5, /** how it grows as it drinks; a tap makes it greater still; how it throbs */ grow: 0.13, tap: 0.03, throb: { k: 0.022, hz: 9 },
    /** the watch hangs from behind the arch: from when, how long and how far up its chain comes out as the arch is torn away */ chain: { at: 0.33, s: 0.28, up: 420 },
    gulp: { at: 1.1, s: 0.24, k: 0.17, quake: 13, y: 9, shakeS: 0.16 }, /** from when, how long; how far it draws itself together, till which share; so many times its size it is past the edges of the screen; how soon its hands are gone down */
    dive: { at: 1.26, s: 0.42, back: 0.13, till: 0.36, to: 4.4, pow: 2.4, hands: 0.72, spin: 5 },
    /** the tunnel: how fast its rings run in, strips a s; how much it is wound into a spiral, rad a strip; how soon it is lit past the edge of the clockwork */ run: [0.5, 3.2] as Pair, wind: 1.1, lit: 0.12,
    /** its rings run out past us: from .. to when they are at speed, strips a s at the most and as the theatre lands; it bends: how far, shares of the height, how often a s across and up */ flight: { from: 1.36, to: 1.85, v: 3.1, last: 1.1, bend: 0.1, hz: [1.05, 0.8] as Pair },
    ember: { at: 1.42, s: 0.4, k: 0.85, outS: 0.4 },
    /** the theatre as it is now is taken; how far it is wound up at first, how it comes; how soon it is seen */ out: { at: 1.7, s: 0.8, from: 3.6, pow: 2.1, inS: 0.14 }, land: { s: 0.26, up: 0.5, k: 0.1 },
    /** light and things that are drawn in: they wind round it on their way, `lag` one after another; from so far to so near, units; in the flight the light runs out past us */
    beams: { n: 20, rate: 2.6, from: 1250, to: 240, wind: 1.5, /** the last taps call them already: from which share of the winding, how bright */ early: [0.45, 1] as Pair, soft: 0.9, long: [0.4, 1.7] as Pair, wide: [1.8, 0.7] as Pair, a: 0.9, out: { from: 60, rate: 1.9, a: 0.8 } }, things: { at: 0.2, lag: 0.08, s: 0.62, from: 1150, wind: 4.4, k: [1.25, 0.1] as Pair, pow: 2 },
  },
  /** the theatre is slammed into its place and all that was wound bursts over it: the blow, its light, two rings one after another */
  burst: { quake: 32, y: 20, s: 0.3, k: 2.3, heart: 6.5, lightS: 0.34, hoops: [{ at: 0, to: 7.2, s: 0.42, a: 1 }, { at: 0.07, to: 5.2, s: 0.5, a: 0.75 }] as const, sayAt: 0.12 },
  /** and small change with them, over everything, soon gone: [how many] */
  chips: { n: 34, arts: ["rl_wa_loz", "rl_wa_gear2", "rl_wa_star", "rl_wa_screw", "rl_wa_moon", "rl_wa_gear1", "rl_wa_cog"] as readonly ArtName[], vMin: 900, vMax: 3600, sizeMin: 56, sizeMax: 130, lifeMin: 0.55, lifeMax: 1.05, fade: 6, g: 2600, drag: 1.1 },
  /** they fly: light ones and heavy ones, units a s; drawn down a little, held back by the air; how they turn; an edge gives them back so much; `r`: how thick they are, a share of their width */
  fly: { v: [4300, 2300] as Pair, wild: 0.3, lift: 260, g: 1500, drag: 0.55, spin: [16, 5] as Pair, keep: 0.86, rub: 0.7, r: 0.42, from: 0.45, inS: 0.09, core: 90, edge: 14, trail: { from: 700, full: 3200, long: 0.85, wide: 1.7, a: 0.75 } },
  /** time all but stands: when (s since it broke open), how soon, how long, how much of it goes on; then they float on till the reels brake */
  hang: { at: 0.34, inS: 0.06, s: 0.1, k: 0.3, float: 0.72, outS: 0.1, shine: { k: 1.3, s: 0.3, every: 3 } },
  /** an edge that is struck: a dent of light along it, how long; sparks */
  dent: { n: 12, s: 0.24, long: [1.4, 3.6] as Pair, thick: 0.9, a: 1, bump: 0.22, hz: 46, damp: 13, spark: { arts: ["rl_fm_streak"] as readonly ArtName[], vMin: 500, vMax: 1700, sizeMin: 50, sizeMax: 130, lifeMin: 0.14, lifeMax: 0.32, fade: 6, g: 1400, drag: 2.5, align: true }, sparks: 3 },
  /** a tap while they fly: they are thrown away from the finger */
  push: { v: 1900, far: 620, spin: 9 },
  /** they fall into the reels, a share into each: drawn to it as they float (a s), lined up over it with a snap (`line`); then, so long before the reel strikes (`s`), a little up and down, drawn out by their speed,
   *  the lowest first, the last one as the reel strikes; `under`: how far under the console's edge */
  fall: { draw: 5, line: { s: 0.14, lag: 0.01, over: 1.9, shiver: 5, hz: 90 }, s: 0.32, up: 90, upTo: 0.45, pow: 2.6, thin: 0.3, long: 1.1, lag: 0.055, under: 190, trail: 2.2, beam: { wide: 5, long: 1.9, a: 0.85 } },
  /** a share has struck home at the foot of its reel */
  home: { y: -30, s: 0.26, k: 1.15, sparks: 9, dust: 7, gold: { v: [500, 1500] as Pair, size: [16, 46] as Pair, life: 0.55, fade: 3, drag: 2.4, g: 500 }, spark: { arts: ["rl_fm_streak"] as readonly ArtName[], vMin: 700, vMax: 2300, sizeMin: 60, sizeMax: 170, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 2600, drag: 1.4, aMin: -2.5, aMax: -0.64, align: true } },
} as const;
