// The look of a won discount in «Барабаны» (games/reels/saleReveal.ts, saleFan.ts): three fans gather into a great one that opens blade by blade, «−25 %» is struck
// before it. And the velvet of the shows (curtain.ts: the gears, a won video). Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type P2 = readonly (readonly [number, number])[];

export const prizeLook = /* @__PURE__ */ skinned({
  /** Lights over honey cloth: there is blue in them, or red and green burn out first and the light turns lemon. */
  colors: { gold: 0xffd6a4, warm: 0xffe8cc, amber: 0xffc896, cream: 0xfff4e8 },

  /** the cards of a great fan (saleFan.ts), from its middle one outwards, over and over */
  cards: ["rl_cf_star", "rl_cf_back", "rl_cf_moon", "rl_cf_back", "rl_cf_gear", "rl_cf_back"],

  /** The velvet: its net (points across and down a tile, tiles on the height); the share of the picture that is the braid and how wide it is hung;
   *  the picture's repeated rows; the links of the chain it hangs by: [pull, drag]; the ripple of the folds; how the halves strike */
  curtain: {
    over: 22, /** on a wide screen it is not seen at the pillar until so much of its braid is out: no thin line over the capital */ least: 46, net: [26, 8], tiles: 2, braid: 0.118, braidW: 68, wrap: 0.0034, half: 0.96,
    links: [[210, 15], [120, 9.5], [80, 7]] as P2, bounce: 0.34, press: 3, pressMost: 0.3,
    folds: 21, slant: 3.2, hz: 5.5, waveMost: 40, wave: 13, waveTop: 0.18, idle: 4, edge: 0.55, scallop: 14, lift: 30, liftMost: 90, tick: 0.008, most: 0.05, gone: 0.004,
    shade: { a: 0.75, w: 240, h: 1.5 }, dusk: { tint: 0x1c0a02, a: 0.95, w: 1.7, h: [760, 520] },
  },

  /** a tap anywhere on the way in: it runs so much quicker, comes to that softly, a s */
  hurry: { k: 2.3, ease: 14 },

  /** three become one */
  unite: {
    /** where: a share of the height between the arch and the foot */
    y: 0.43,
    /** s from the first move to the blow; how late each one starts; it draws back first (share of the way, s), then they wind into the middle */
    s: 0.74, lag: 0.05, back: 0.07, backS: 0.2, turns: 0.8, pow: 2.5, swell: 0.42, end: 0.62, spin: 5.2, squeeze: 0.18,
    /** its tail: how far apart its lights are */
    tail: { step: 26, v: 240, size: 330, life: 0.24, fade: 4.5, a: 0.8, dust: { n: 1, size: 0.55, v: 120, r: 30 } },
    /** the light that gathers where they meet: how big, how it shines at the last */
    core: { k: 5.5, a: 0.9, burst: 0.9, hz: 26, /** before the blow it draws in to so much and holds its breath: s before the blow */ breath: [0.12, 0.045], least: 0.22 },
    pull: { every: 0.055, r: 560, life: 0.32, size: 190, fade: 6 },
  },
  /** the blow and the tag it leaves */
  born: {
    /** the light of the blow comes out of the point: a round light and a star of it, both gone before the edges */
    flash: { a: 0.24, s: 0.24, from: 3, k: 17 }, flare: { from: 0.5, k: 4.4, s: 0.42, turn: 0.7, /** its heart is white already: all of it would burn out to a yellow disc */ a: 0.5 }, burst: { /** how much bigger it is in the blow, how quickly that goes, a s */ pop: 0.3, popOut: 5.5, from: 0.5, k: 2.35, inS: 0.26, turn: 0.55, breath: 0.07, hz: 6.2, a: 0.42 }, rays: { from: 0.4, k: 1.9, a: 0.55, turn: -0.2, s: 0.4 }, glow: { k: 13, a: 0.28 }, /** the reels go down behind it */ dusk: { tint: 0x1a0903, a: 0.82, kx: 15, ky: 13, inS: 0.18 },
    hoops: [[0, 0.5, 4.8, 0.6], [0.1, 0.4, 3.3, 0.6], [0.93, 0.9, 4.3, 0.5]] as readonly (readonly [number, number, number, number])[], hoopA: 0.85, hoopTurn: 0.5,
    streaks: 26, shake: { y: 15, s: 0.4 }, camera: { k: 0.05, s: 0.55 },
    /** The great fan (saleFan.ts): its blades; the pivot in a blade's picture (a share), under the middle of the sum (units); how far the outermost stand, rad;
     *  shut it leaps out of the blow (from, s, over), then opens from the middle outwards: when, how much later each next pair, how long one takes, how far it
     *  goes over; edge on it is so narrow and so short */
    fan: {
      n: 11, pivot: 1.5, y: 34, k: 0.91, spread: 1.27, born: { from: 0.25, s: 0.2, over: 2.4, turn: -0.5 }, open: { at: 0.07, lag: 0.035, s: 0.34, over: 2.1, thin: 0.3, short: 0.72 },
      /** the blades are springs, each tied to its neighbours: [pull, drag, tie]: a blow runs through them as a wave. `turn`: aside, `long`: outwards */
      turn: [260, 9, 420], long: [420, 13, 300], most: 0.16,
      /** what a sign that strikes gives the blades over it (aside, outwards; how wide it is felt), the opening's click */
      strike: { turn: 0.9, long: -1.9, wide: 0.42 }, click: 1.1,
      /** it breathes: how far, how quick, how much later each blade */
      breath: { a: 0.022, hz: 3.1, lag: 0.55, all: 0.02 },
      /** a light runs over it; the blade's flash as it opens */
      /** a blade's colour at rest, in the light */ tints: [0xc4bee6, 0xffffff], gleam: { every: 1.05, s: 0.7, a: 1, wide: 1.3, thin: 0.3, open: 1, fadeS: 0.3 },
      /** the click of a blade: sparks at its stone */
      tip: 478, sparks: 2,
      /** the soft dark under the sum, so that the gold is read on the white */
      shade: { kx: 9.4, ky: 3.5, a: 0.62, tint: 0x2a1203 },
    },
    /** «−25 %»: when after the blow the first one strikes, the next one's lag; the middles' advance; how it comes down */
    sum: { at: 0.5, lag: 0.1, s: 0.13, from: 1.75, inU: 0.2, side: 0.7, k: 1.3, y: 150, /** it comes nearer and nearer while it stands, so much, in so many s */ near: 0.04, nearS: 0.75, /** the minus and «%» with the air round them, between two digits */ w: { minus: 127, gap: 14, pct: 278 }, over: 0.16, overS: 0.3, streaks: 6, hot: 0.42, breath: 0.022, breathHz: 5, gleam: { every: 0.62, s: 0.5, a: 0.8, wide: 1.6 }, last: 14 },
    /** it stands so long before the red page comes */
    hold: 0.9,
    twinkle: { every: 0.07, x: 430, y: 170 },
  },
} as const, home.prize);
