// The field of «Барабаны»: the drums the symbols stand on, in two finished themes, and how everything on them lives at rest
// (games/reels/field.ts, theme.ts, life.ts). Sizes are units of the stage 1170 wide, times seconds, turns radians.
// The pictures are painted by tools/make-drums.py (cloth, damask, embroidery, hoops; the crest is off the discount's chest); the
// light cloths and the champagne stones by tools/make-champagne.py.
import type { ArtName } from "../art";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

type Stops = readonly (readonly [number, string])[];

/** how big the field's pictures stand at scale 1, units */
export const fieldSize = {
  rl_dr_v: [292, 400], rl_dr_i: [292, 400], rl_dr_r: [292, 400], rl_paper_v: [292, 32], rl_paper_i: [292, 32], rl_row_v: [292, 43], rl_row_i: [292, 43], rl_crest: [175, 103],
  rl_lit_seven: [315, 331], rl_lit_bird: [568, 594], rl_lit_gram: [307, 347], rl_lit_fan: [329, 324], rl_lit_horse: [319, 379], rl_lit_key: [303, 341], rl_lit_rose: [292, 435], rl_lit_masks: [331, 313],
  rl_sh_bird: [690, 715], rl_sh_seven: [355, 370], rl_sh_fan: [368, 363], rl_sh_gram: [351, 391], rl_sh_horse: [373, 433], rl_sh_key: [346, 384], rl_sh_rose: [362, 507], rl_sh_masks: [370, 352],
  rl_twinkle: [128, 128], rl_haze: [192, 384],
  /** the light on a drum is drawn out over it; under the arch; a column's pieces */
  rl_dr_light: [292, 384], rl_top_sh: [1170, 156], rl_col: [40, 114], rl_col_joint: [60, 60], rl_col_cap: [76, 64], rl_col_base: [68, 56],
} as const satisfies Partial<Record<ArtName, readonly [number, number]>>;

export interface FieldTheme {
  /** a cell of the drum; the same cloth run together, for a drum at speed; the bar between two rows */
  readonly cloth: ArtName; /** the cloth while the reels turn and until they have stood a while; without it the first one stays */ readonly play?: ArtName; readonly paper: ArtName; readonly row: ArtName;
  /** round a win: the drums' colour, a symbol's that has not won */
  readonly dusk: number; readonly dim: number; /** the same round a big win: its show is honey, and so is the night before and after it */ readonly grand?: { readonly dusk: number; readonly dim: number };
  /** the bars and the crests stand back a little, so that the symbols are the brightest things on the field */
  readonly bar: number; readonly crest: number;
  /** the shadow a drum at speed runs in, from side to side */
  readonly run: Stops;
  /** the light on the round of the drums (over the cloth, under the symbols), from the arch down: a painting of it, or only this fall; the shadow of the console over everything */
  readonly light?: ArtName; readonly round: Stops; readonly shade: Stops;
  /** what a symbol throws on the cloth */
  readonly cast: { readonly tint: number; readonly a: number; readonly dx: number; readonly dy: number };
  /** the light of the stage and the dust in it */
  readonly haze: { readonly tints: readonly number[]; readonly a: number }; readonly mote: { readonly tint: number; readonly a: number };
}

/** The new drums: dark violet velvet. */
const velvet: FieldTheme = {
  cloth: "rl_dr_v", paper: "rl_paper_v", row: "rl_row_v", dusk: 0x6f5aa0, dim: 0x5d4a86, bar: 0xae98b2, crest: 0xa88ca4,
  run: [[0, "rgba(24,4,48,.96)"], [0.2, "rgba(50,12,92,.9)"], [0.5, "rgba(84,28,140,.8)"], [0.8, "rgba(50,12,92,.9)"], [1, "rgba(24,4,48,.96)"]],
  round: [[0, "rgba(7,0,20,.95)"], [0.09, "rgba(9,1,26,.72)"], [0.18, "rgba(14,2,38,.34)"], [0.3, "rgba(20,4,50,.05)"], [0.37, "rgba(214,96,255,.08)"], [0.46, "rgba(226,120,255,.17)"], [0.55, "rgba(214,96,255,.08)"], [0.64, "rgba(20,4,50,.05)"], [0.8, "rgba(14,2,38,.32)"], [0.92, "rgba(9,1,26,.7)"], [1, "rgba(7,0,20,.94)"]],
  shade: [[0, "rgba(8,0,18,.8)"], [0.03, "rgba(10,0,24,.42)"], [0.08, "rgba(14,2,32,.12)"], [0.2, "rgba(14,2,32,0)"], [0.84, "rgba(14,2,32,0)"], [0.92, "rgba(12,1,26,.26)"], [1, "rgba(8,0,16,.8)"]],
  cast: { tint: 0x05000f, a: 0.62, dx: 7, dy: 17 },
  haze: { tints: [0xe89cff, 0xffd9a0, 0xffd9a0, 0xe89cff], a: 0.17 }, mote: { tint: 0xffdc9a, a: 0.85 },
};
/** The light drums, white and gold (owner 2026-12-23): at rest the chased cloth, in play the one with rays. */
const ivory: FieldTheme = /* @__PURE__ */ skinned<FieldTheme>({
  cloth: "rl_dr_i", play: "rl_dr_r", paper: "rl_paper_i", row: "rl_row_i", dusk: 0x31156c, dim: 0x4e3a86, grand: { dusk: 0x5a3614, dim: 0x84603a }, bar: 0xffffff, crest: 0xffffff,
  run: [[0, "rgba(150,112,60,0.42)"], [0.2, "rgba(150,112,60,0.192)"], [0.5, "rgba(150,112,60,0.024)"], [0.8, "rgba(150,112,60,0.192)"], [1, "rgba(150,112,60,0.42)"]],
  round: [[0, "rgba(150,112,60,0.469)"], [0.09, "rgba(150,112,60,0.228)"], [0.18, "rgba(150,112,60,0.08)"], [0.3, "rgba(150,112,60,0.027)"], [0.37, "rgba(255,240,200,.05)"], [0.46, "rgba(255,244,210,.16)"], [0.55, "rgba(255,240,200,.05)"], [0.64, "rgba(150,112,60,0.027)"], [0.8, "rgba(150,112,60,0.067)"], [0.92, "rgba(150,112,60,0.214)"], [1, "rgba(150,112,60,0.576)"]],
  shade: [[0, "rgba(150,112,60,0.496)"], [0.03, "rgba(150,112,60,0.214)"], [0.08, "rgba(150,112,60,0.054)"], [0.2, "rgba(150,112,60,0)"], [0.84, "rgba(150,112,60,0)"], [0.92, "rgba(150,112,60,0.134)"], [1, "rgba(150,112,60,0.482)"]],
  cast: { tint: 0x2e1020, a: 0.8, dx: 5, dy: 13 },
  haze: { tints: [0xffd9a0, 0xffe9c4, 0xffe9c4, 0xffd9a0], a: 0.13 }, mote: { tint: 0xffe2a0, a: 0.6 },
}, home.theme);
export const fieldThemes = { velvet, ivory } as const;
export type ThemeName = keyof typeof fieldThemes;

export const fieldLook = {
  /** which drums the players see (`?reelsTheme=ivory|velvet` in the demo) */
  theme: "ivory" as ThemeName,
  /** the cloths change places: hidden in the run, from this much smear; back when the reels have stood `wait` s, a drum `lag` s after the one before, in `s` */
  change: { at: 0.6, wait: 1, lag: 0.16, s: 0.8 },
  /** the bar's middle in its picture, under the cell's edge; the crest's foot on it; a crest is this big in a cell so high, and never smaller than `least`; its ruby's middle over its foot */
  row: { mid: 0.37, down: 0, /** within so many cells of the arch it is not seen, behind the console it is */ in: 0.3 }, crest: { foot: 0.86, ruby: 0.42, up: 4, k: 0.66, cell: 443, least: 0.54, /** how strong it is at rest; within so many cells of the window's edge it is not seen */ a: 0.82, in: 0.3 },
  /** the drum at speed: how much of the cloth, the bars and the crests is still made out, how far the bars and the crests are drawn out */
  smear: { cloth: 0.2, row: 0.2, crest: 0.26, k: 2.6 },
  /** The columns between the drums. Where the middle of each capital is, units under the arch's foot (the plate of the counter hangs lower than its sides), and of each
   *  base, units under the console's upper edge; the joints of the rows on each; the most links there may be (a phone as tall as they come).
   *  `dusk`: how they go into the shade on their way down, `w` wide; the light that runs down them: s from one to the farthest, from top to foot, over a piece */
  column: {
    cap: [18, 38, 38, 38, 18], foot: [128, 108, 22, 108, 128], joints: 3, most: 160, inset: 0.009,
    dusk: { h: 256, w: 36, tint: 0xa594a8, stops: [[0, "rgba(6,3,30,.1)"], [0.05, "rgba(6,3,30,0)"], [0.3, "rgba(6,3,30,.07)"], [0.42, "rgba(6,3,30,.02)"], [0.62, "rgba(6,3,30,.15)"], [1, "rgba(6,3,30,.46)"]] as Stops },
    sweep: { lag: 0.24, fall: 0.9, s: 0.5, a: 0.8 },
  },
  roundH: 256, shadeUp: 10, shadeDown: 185, /** the arch's shadow: where its picture begins, units over the drums' top */ archUp: 30,
  /** how wide a symbol stands, units, and how high at most, a share of its cell: of one weight to the eye, not of one size */
  fit: { bird: [276, 0.78], seven: [256, 0.75], fan: [274, 0.74], gram: [268, 0.81], horse: [266, 0.86], key: [262, 0.79], rose: [250, 0.92], masks: [272, 0.75] },
  /** in a cell this low, units, it takes so much more of its height, and no more than `most` of it: on a short phone the air goes first */
  tight: { from: 420, to: 340, k: 1.11, most: 0.94 },
} as const;

/** a place on a symbol's picture, shares of its size from the middle: where a gem or a rim of gold catches the light */
type Spot = readonly [number, number];
export const lifeLook = /* @__PURE__ */ skinned({
  /** a band of light runs over the gold and the gems: over the arch, then symbol after symbol along the diagonal, last over the emerald. When it
   *  starts after the reels have stood still, how often; seconds a thing takes, between two neighbours; how wide the band is (a share of the thing),
   *  its slant, how much brighter it makes the picture and how much of its own light falls on what is bright already */
  sweep: { /** a loss is quiet: the word over it does not shine at once */ first: 3.7, /** the first one of a visit */ enter: 0.45, every: 4.6, /** over the symbols only every so many runs; the others are the theatre's own */ symbols: 2, columns: 0.3, archS: 1.2, s: 0.85, lag: 0.13, start: 0.35, gemS: 1, gemAt: 1.5, /** the pale stone takes less of it, or its facets burn out */ gemA: 0.34, wide: 0.17, thin: 0.05, slant: 0.42, from: -0.35, to: 1.75, gain: 0.75, glint: 0.9, color: [1, 0.9, 0.66], low: 0.34, high: 0.86,
    /** how bright a colour is to the eye; the glow round the band's sharp heart */
    eye: [0.42, 0.42, 0.16], soft: 0.35 },
  /** between two runs of the light some of them stir, one at a time: not sooner than so many seconds after its start */
  act: { at: [2.6, 5.9] },
  /** how each stirs; `s`: how long */
  stir: {
    /** the horse rides: it rises and falls on its pole, rocks, nods, its tail comes after */
    horse: { s: 2.9, beats: 3, up: 15, rock: 0.055, nod: 0.09, nodX: 0.12, tail: 11, tailX: -0.2 },
    /** the fan folds a little, opens wider than it was; the tassel swings after it */
    fan: { s: 2.1, x: 0.013, y: 0.15, fold: 0.42, wide: 0.05, at: 0.3, open: 0.36, blend: 0.07, swing: 0.34, hz: 9, damp: 2.2 },
    /** the key turns in a lock one cannot see */
    key: { s: 1.9, turn: 0.2, back: 0.07 },
    /** the rose breathes under its glass */
    rose: { s: 2.6, x: 0, y: -0.2, r: 0.3, grow: 0.12, leaf: 0.05,
      /** and lets a petal go: when, how long it falls, from where to where (shares of the picture from its middle), how it sways, how big it is */
      petal: { at: 0.5, s: 1.35, from: [0.07, -0.17], to: [-0.1, 0.2], sway: 0.1, waves: 1.5, turn: 0.9, k: 0.62, inS: 0.15, outS: 0.4 } },
    /** the gramophone plays: its horn swells, the box bounces under it */
    gram: { s: 2.8, x: -0.12, y: -0.2, r: 0.46, beats: 6, swell: 0.075, bounce: 0.03, sway: 0.03 },
    /** the masks bow to each other */
    masks: { s: 2.4, x: 0.05, blend: 0.16, turn: 0.13, up: 11, foot: 0.25, /** how much later the sad one moves, a share of the whole */ late: 0.35 },
    /** the seven draws itself up */
    seven: { s: 1.5, lean: 0.1, tall: 0.07 },
  },
  /** small stars of light on the gems: how often, how long, how big; on the arch and the console (units of the stage; of the console's drawing) */
  star: {
    n: 7, every: 0.3, s: 0.85, sizeMin: 0.7, sizeMax: 1.35, turn: 0.7, a: 0.95, crest: 0.22, /** of those on the columns' rubies and not on the crests */ joint: 0.5, arch: 0.22, tint: 0xfff0c8,
    on: {
      bird: [[-0.25, -0.31], [0.22, -0.3], [-0.03, -0.02]], seven: [[0.4, -0.42], [-0.38, -0.3], [-0.02, 0.42], [0.1, 0]], fan: [[0.03, 0.15], [0, -0.44], [-0.4, -0.1], [0.42, -0.1]],
      gram: [[-0.28, -0.42], [-0.06, -0.15], [-0.18, 0.3], [-0.44, -0.16]], horse: [[-0.03, -0.44], [0.24, 0.02], [-0.2, 0.08]], key: [[0.17, -0.27], [-0.02, -0.01], [0.42, -0.22]],
      rose: [[0, -0.46], [-0.18, -0.24], [0, 0.42], [0.2, -0.36]], masks: [[-0.3, -0.2], [0.26, -0.12], [-0.36, 0.22]],
    } as Readonly<Record<string, readonly Spot[]>>,
    archAt: [[582, 62], [235, 104], [931, 107], [452, 116], [716, 116], [585, 14]] as readonly Spot[], deskAt: [[103, 263], [1895, 263], [695, 307], [1306, 307], [880, 330], [1130, 610]] as readonly Spot[], deskShare: 0.3,
  },
  /** the light of the arch's lamps in the air over each drum: where it hangs, how wide and how far down it goes (a share of the drum), how it swings and breathes; `lamps`: how much of it
   *  comes from the two lamps over it */
  haze: { x: [150, 440, 730, 1020], y: 316, k: [1.75, 1.75, 1.75, 1.75], tall: 0.56, lean: [0.07, 0.03, -0.03, -0.07], sway: 0.035, hz: 0.42, breath: 0.18, breathHz: 0.75, lamps: 0.6, rate: 3 },
  /** the dust in that light: how long a mote falls, how far it drifts */
  mote: {
    n: 34, sMin: 7, sMax: 13, sizeMin: 0.07, sizeMax: 0.18, drift: 46, driftHz: 0.5, blink: 1.7, fall: 0.8, from: 0.03,
    /** one of `each` is no dust but a small cold star of the magic in the air: it flares and is gone (`sharp`: how short), turning */
    spark: { each: 2, sizeMin: 0.8, sizeMax: 1.5, tint: 0xd8ccff, a: 1, sharp: 2.4, turn: 0.5 },
  },
  /** The emerald calls: it beats like a heart, two beats and a rest; the light round it, the stone itself swells (units of the console's drawing);
   *  now and then a ring of light runs out of it over the gold */
  gem: { k: 5.4, tint: 0x9e6d2b, low: 0.2, high: 1, s: 2.4, beat: [0.09, 0.26], second: 0.7, soft: 0.13, swell: 0.045, ring: { /** beats from one to the next at the least; so long after the light has run by */ every: 2, after: 0.8, at: 0.1, s: 1, from: 1.05, to: 2.2, a: 0.9, tint: 0xffe6a8 }, /** the arrow twitches with it: it wants to go round */ nudge: { turn: 0.5, waves: 1.25 } },
  /** the gear ring round the emerald creeps, radians a second */
  ring: 0.05,
} as const, home.life);
