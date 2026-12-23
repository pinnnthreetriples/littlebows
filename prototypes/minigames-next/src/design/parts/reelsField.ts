// The field of «Барабаны»: the drums the symbols stand on, in two finished themes, and how everything on them lives at rest
// (games/reels/field.ts, theme.ts, life.ts). Sizes are units of the stage 1170 wide, times seconds, turns radians.
// The pictures are painted by tools/make-drums.py (cloth, damask, embroidery, hoops; the ruby crest is off the discount's chest).
import type { ArtName } from "../art";

type Stops = readonly (readonly [number, string])[];

/** how big the field's pictures stand at scale 1, units */
export const fieldSize = {
  rl_dr_v: [292, 400], rl_dr_i: [292, 400], rl_paper_v: [292, 32], rl_paper_i: [292, 32], rl_row_v: [292, 43], rl_row_i: [292, 43], rl_crest: [175, 103],
  rl_sh_bird: [690, 715], rl_sh_seven: [355, 370], rl_sh_fan: [368, 363], rl_sh_gram: [351, 391], rl_sh_horse: [373, 433], rl_sh_key: [346, 384], rl_sh_rose: [362, 507], rl_sh_masks: [370, 352],
  rl_twinkle: [128, 128], rl_haze: [192, 384],
} as const satisfies Partial<Record<ArtName, readonly [number, number]>>;

export interface FieldTheme {
  /** a cell of the drum; the same cloth run together, for a drum at speed; the bar between two rows */
  readonly cloth: ArtName; readonly paper: ArtName; readonly row: ArtName;
  /** round a win: the drums' colour, a symbol's that has not won */
  readonly dusk: number; readonly dim: number;
  /** the light on the round of the drums (over the cloth, under the symbols), from the arch down; the shadow of the arch and of the console over everything */
  readonly round: Stops; readonly shade: Stops;
  /** what a symbol throws on the cloth */
  readonly cast: { readonly tint: number; readonly a: number; readonly dx: number; readonly dy: number };
  /** the light of the stage and the dust in it */
  readonly haze: { readonly tints: readonly number[]; readonly a: number }; readonly mote: { readonly tint: number; readonly a: number };
}

/** The new drums: dark violet velvet. */
const velvet: FieldTheme = {
  cloth: "rl_dr_v", paper: "rl_paper_v", row: "rl_row_v", dusk: 0x7a62a6, dim: 0x5d4a86,
  round: [[0, "rgba(7,0,20,.95)"], [0.09, "rgba(9,1,26,.72)"], [0.18, "rgba(14,2,38,.34)"], [0.3, "rgba(20,4,50,.05)"], [0.37, "rgba(255,196,240,.07)"], [0.46, "rgba(255,214,240,.17)"], [0.55, "rgba(255,196,240,.07)"], [0.64, "rgba(20,4,50,.05)"], [0.8, "rgba(14,2,38,.32)"], [0.92, "rgba(9,1,26,.7)"], [1, "rgba(7,0,20,.94)"]],
  shade: [[0, "rgba(8,0,18,.86)"], [0.05, "rgba(10,0,24,.5)"], [0.12, "rgba(14,2,32,.14)"], [0.2, "rgba(14,2,32,0)"], [0.84, "rgba(14,2,32,0)"], [0.92, "rgba(12,1,26,.26)"], [1, "rgba(8,0,16,.8)"]],
  cast: { tint: 0x05000f, a: 0.62, dx: 7, dy: 17 },
  haze: { tints: [0xffc878, 0xffe2b0, 0xffc878], a: 0.3 }, mote: { tint: 0xffdc9a, a: 0.85 },
};
/** The cream silk made dear. */
const ivory: FieldTheme = {
  cloth: "rl_dr_i", paper: "rl_paper_i", row: "rl_row_i", dusk: 0x45286e, dim: 0x5d4a86,
  round: [[0, "rgba(40,6,14,.95)"], [0.09, "rgba(74,20,12,.72)"], [0.18, "rgba(128,58,10,.36)"], [0.3, "rgba(170,96,20,.08)"], [0.37, "rgba(255,246,216,.14)"], [0.46, "rgba(255,252,236,.34)"], [0.55, "rgba(255,246,216,.14)"], [0.64, "rgba(170,96,20,.07)"], [0.8, "rgba(128,58,10,.34)"], [0.92, "rgba(74,20,12,.7)"], [1, "rgba(40,6,14,.93)"]],
  shade: [[0, "rgba(30,2,14,.8)"], [0.05, "rgba(44,8,12,.42)"], [0.12, "rgba(70,24,8,.12)"], [0.2, "rgba(70,24,8,0)"], [0.84, "rgba(70,24,8,0)"], [0.92, "rgba(50,10,10,.22)"], [1, "rgba(28,2,10,.74)"]],
  cast: { tint: 0x3a1206, a: 0.46, dx: 8, dy: 18 },
  haze: { tints: [0xffd9a0, 0xffe9c4, 0xffd9a0], a: 0.13 }, mote: { tint: 0xffe2a0, a: 0.6 },
};
export const fieldThemes = { velvet, ivory } as const;
export type ThemeName = keyof typeof fieldThemes;

export const fieldLook = {
  /** which drums the players see (`?reelsTheme=ivory|velvet` in the demo) */
  theme: "velvet" as ThemeName,
  /** the bar's middle in its picture, under the cell's edge; the crest's foot on it; a crest is this big in a cell so high, and never smaller than `least` */
  row: { mid: 0.37, down: 8 }, crest: { foot: 0.86, up: 4, k: 1, cell: 443, least: 0.62 },
  /** the drum at speed: how much of the cloth, the bars and the crests is still made out, how far the crests are drawn out */
  smear: { cloth: 0.35, row: 0.4, crest: 0.3, k: 2.2 },
  /** the light that stays while the drums turn: on the hoops at the sides of every drum, the slit between two of them */
  hoop: { w: 60, h: 256, slit: 5, slitColor: "rgba(6,0,12,.94)", near: 12, nearColor: "10,0,18", nearA: 0.45, mid: [21, 39], r: 8, at: 0.44, spread: 0.16, color: "255,240,170", a: 0.85, low: "46,14,4", lowA: 0.72 },
  roundH: 256, shadeUp: 10, shadeDown: 185,
  /** how wide a symbol stands, units, and how high at most, a share of its cell: of one weight to the eye, not of one size */
  fit: { bird: [286, 0.76], seven: [252, 0.68], fan: [284, 0.7], gram: [274, 0.78], horse: [276, 0.86], key: [264, 0.75], rose: [252, 0.93], masks: [288, 0.72] },
} as const;
