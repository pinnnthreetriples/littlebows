// THE SET OF LETTERING: eight styles for the whole game (owner 2026-12-16: «написано везде по разному, нет единого стиля»;
// unified 2026-12-25: Unbounded 700 + Manrope 600, soft negative tracking on display words, caps only on ribbons/badges/eyebrows).
// A screen names a ROLE and nothing else: no size, colour, weight or outline of its own.
// Two faces: the wide display one (Unbounded 700) for what must catch the eye, the plain one (Manrope 600) for what is read.
// Six sizes: 46, 28, 20, 16, 14, 12. A text that does not fit gets smaller by the one common rule (ui/pixi/sticker.ts fitSize).
//
//   1 win     the big win: the one main number or headline of a win window, one on a screen
//   2 big     a large line: a call, the balance in the profile, the final price
//   3 ribbon  the title on a ribbon, in capitals along its arc, its outline in the ribbon's colour
//   4 head    the name of a block inside a window, a game card title, the «tap here» hint
//   5 btn     the word on a main button, gold on glass; btnS: a small button and a badge/tag (capitals)
//   6 num     a number or a price on its own; numS: on a plate or in a row. Its star is the drawn one and stands after it
//   7 text    everything that is read: text (explains, lilac), row (the name of a row, white), hot (a word set apart,
//             yellow), good (came in, green), name (the player, one step bigger)
//   8 cap     the small line: cap (white capitals at a number), line (lilac: a date, the ticker)
//
// tests/unit/type-set.test.ts fails on lettering outside this table. `own` below are the only exceptions, each with its reason.
import type { ColorName } from "./tokens";

export interface TextLook {
  /** the style's number in the set; 0: not of the set (see `own`) */
  style: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  face: "display" | "text";
  weight: 700 | 600;
  size: number;
  /** one colour, or the stops of the letters' gradient, top to bottom */
  fill: readonly ColorName[];
  /** the outline and the letters' side under it: their widths are shares of the size (uiLook.sticker.dressed). None: flat
   *  letters with one fine shadow */
  stroke?: ColorName;
  under?: ColorName;
  /** the shadow of flat letters */
  shade: ColorName;
  /** letter-spacing at `size` (px); scales proportionally when shrunk by `fit` */
  track: number;
  /** set in capitals whatever the string says (ribbons, compact tags, eyebrow labels, turbo cries) */
  caps: boolean;
  /** an outline, a side and a soft shadow drawn by hand (px), in place of the common shares */
  hand?: { sw: number; depth: number };
}

const gold = { face: "display", weight: 700, fill: ["gold1", "gold5", "gold9", "orange5"], stroke: "orange7", under: "orange9", shade: "ink5", track: 0, caps: false } as const;
const plain = { face: "text", weight: 600, shade: "ink5", track: 0, caps: false } as const;

const set = {
  win: { style: 1, ...gold, size: 46, track: 0 },
  big: { style: 2, ...gold, size: 28, track: -0.6 },
  ribbon: { style: 3, ...gold, size: 20, fill: ["white", "gold1", "gold3"], stroke: "red11", under: "ink4", track: -0.4, caps: true },
  head: { style: 4, ...gold, size: 16, track: -0.3 },
  btn: { style: 5, ...gold, size: 20, track: -0.4 },
  btnS: { style: 5, ...gold, size: 14, track: 0, caps: true },
  num: { style: 6, ...gold, size: 20, track: 0 },
  numS: { style: 6, ...gold, size: 16, track: 0 },
  name: { style: 7, ...plain, size: 16, fill: ["white"] },
  text: { style: 7, ...plain, size: 14, fill: ["violet1"] },
  row: { style: 7, ...plain, size: 14, fill: ["white"] },
  hot: { style: 7, ...plain, size: 14, fill: ["gold5"] },
  good: { style: 7, ...plain, size: 14, fill: ["green4"] },
  cap: { style: 8, ...plain, size: 12, fill: ["white"], caps: true },
  line: { style: 8, ...plain, size: 12, fill: ["violet1"] },
} as const satisfies Record<string, TextLook>;

/** Lettering the owner left outside the set, with his reason. Nothing is added here without one. */
const own = {
  /** the secret room's turbo button and its «ТУРБО!»: «в ночной комнате специально сделано отдельно под стиль колеса»
   *  (owner 2026-12-16): sapphire/gold palette drawn for the night wheel, sharing the display face weight and tracking */
  nightBtn: { style: 0, ...gold, size: 34, fill: ["white", "cyan1", "night1"], stroke: "night4", under: "night5", track: -0.7, caps: true },
  nightTurbo: { style: 0, ...gold, size: 40, fill: ["cream1", "gold4", "gold9", "orange5"], stroke: "night4", under: "night5", track: -0.8, caps: true, hand: { sw: 4.5, depth: 4.5 } },
} as const satisfies Record<string, TextLook>;

export const typeSet = { ...set, ...own };
export type TextRole = keyof typeof typeSet;
export const setRoles = Object.keys(set) as (keyof typeof set)[];
export const ownRoles = Object.keys(own) as (keyof typeof own)[];
/** the roles of plain letters: names, lines, captions */
export type PlainRole = "name" | "text" | "row" | "hot" | "good" | "cap" | "line";
/** the line height of plain letters, by their size */
export const lineOf = (size: number): number => size + (size < 14 ? 4 : 6);
