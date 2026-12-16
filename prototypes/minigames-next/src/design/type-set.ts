// THE SET OF LETTERING: eight styles for the whole game (owner 2026-12-16: «написано везде по разному, нет единого стиля»;
// he chose the set of eight). A screen names a ROLE and nothing else: no size, colour, weight or outline of its own.
// Two faces: the wide display one (Unbounded 900, capitals and figures) for what must catch the eye, the plain one
// (Manrope 700) for what is read. Six sizes: 46, 28, 20, 16, 14, 12. A text that does not fit gets smaller by the one
// common rule (ui/pixi/sticker.ts fitSize), never by a size picked for it.
//
//   1 win     the big win: the one main number of a win window, one on a screen
//   2 big     a large line: a call, the balance in the profile, the final price
//   3 ribbon  the title on a ribbon, in the middle of its band, its outline in the ribbon's colour
//   4 head    the name of a block inside a window, the «tap here» hint
//   5 btn     the word on a button, gold on glass of any colour; btnS: a small button and a tag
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
  weight: 900 | 800 | 700;
  size: number;
  /** one colour, or the stops of the letters' gradient, top to bottom */
  fill: readonly ColorName[];
  /** the outline and the letters' side under it: their widths are shares of the size (uiLook.sticker.dressed). None: flat
   *  letters with one fine shadow */
  stroke?: ColorName;
  under?: ColorName;
  /** the shadow of flat letters */
  shade: ColorName;
  track: number;
  /** set in capitals whatever the string says (the display face has no good lowercase) */
  caps: boolean;
  /** an outline, a side and a soft shadow drawn by hand (px), in place of the common shares */
  hand?: { sw: number; depth: number };
}

const gold = { face: "display", weight: 900, fill: ["gold1", "gold5", "gold9", "orange5"], stroke: "orange7", under: "violet14", shade: "ink5", track: 0, caps: true } as const;
const plain = { face: "text", weight: 700, shade: "ink5", track: 0, caps: false } as const;

const set = {
  win: { style: 1, ...gold, size: 46 },
  big: { style: 2, ...gold, size: 28 },
  ribbon: { style: 3, ...gold, size: 20, fill: ["white", "gold1", "gold3"], stroke: "red11", under: "ink4", track: 0.6 },
  head: { style: 4, ...gold, size: 16 },
  btn: { style: 5, ...gold, size: 20 },
  btnS: { style: 5, ...gold, size: 14 },
  num: { style: 6, ...gold, size: 20 },
  numS: { style: 6, ...gold, size: 16 },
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
   *  (owner 2026-12-16): star white and gold on sapphire, drawn for the night wheel */
  nightBtn: { style: 0, ...gold, size: 34, fill: ["white", "cyan1", "night1"], stroke: "night4", under: "night5", track: 0.5 },
  nightTurbo: { style: 0, ...gold, size: 40, fill: ["cream1", "gold4", "gold9", "orange5"], stroke: "night4", under: "night5", track: 1, hand: { sw: 4.5, depth: 4.5 } },
  /** the sums of the profile's history: the owner did not take the proposal to change them (2026-12-16) */
  sumIn: { style: 0, face: "display", weight: 800, size: 15, fill: ["green4"], shade: "violet13", track: 0, caps: false },
  sumOut: { style: 0, face: "display", weight: 800, size: 15, fill: ["violet1"], shade: "violet13", track: 0, caps: false },
} as const satisfies Record<string, TextLook>;

export const typeSet = { ...set, ...own };
export type TextRole = keyof typeof typeSet;
export const setRoles = Object.keys(set) as (keyof typeof set)[];
export const ownRoles = Object.keys(own) as (keyof typeof own)[];
/** the roles of plain letters: names, lines, captions */
export type PlainRole = "name" | "text" | "row" | "hot" | "good" | "cap" | "line" | "sumIn" | "sumOut";
/** the line height of plain letters, by their size */
export const lineOf = (size: number): number => size + (size < 14 ? 4 : 6);
