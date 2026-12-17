// The fonts of the game. Changing a font = editing this file and rebuilding: DOM (CSS variables) and Pixi
// (text styles) both read the families from here. Arabic has its own face: Unbounded and Manrope have no Arabic.
import unboundedLatin from "../assets/fonts/unbounded-latin-wght-normal.woff2?url";
import unboundedLatinExt from "../assets/fonts/unbounded-latin-ext-wght-normal.woff2?url";
import unboundedCyr from "../assets/fonts/unbounded-cyrillic-wght-normal.woff2?url";
import manropeLatin from "../assets/fonts/manrope-latin-wght-normal.woff2?url";
import manropeLatinExt from "../assets/fonts/manrope-latin-ext-wght-normal.woff2?url";
import manropeCyr from "../assets/fonts/manrope-cyrillic-wght-normal.woff2?url";
import cairoArabic from "../assets/fonts/cairo-arabic-wght-normal.woff2?url";

const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F,U+A720-A7FF";
const CYRILLIC = "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116";
const ARABIC = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";

export interface FontFace { family: string; weight: string; src: string; range: string }

/** Families by slot. `display`: titles, numbers, buttons. `text`: running text. `arabic`: joins both stacks. */
export const fonts = {
  display: "Unbounded",
  text: "Manrope",
  arabic: "Cairo",
} as const;
export type FontSlot = "display" | "text";

export const faces: FontFace[] = [
  { family: fonts.display, weight: "200 900", src: unboundedLatin, range: LATIN },
  { family: fonts.display, weight: "200 900", src: unboundedLatinExt, range: LATIN_EXT },
  { family: fonts.display, weight: "200 900", src: unboundedCyr, range: CYRILLIC },
  { family: fonts.text, weight: "200 800", src: manropeLatin, range: LATIN },
  { family: fonts.text, weight: "200 800", src: manropeLatinExt, range: LATIN_EXT },
  { family: fonts.text, weight: "200 800", src: manropeCyr, range: CYRILLIC },
  { family: fonts.arabic, weight: "200 1000", src: cairoArabic, range: ARABIC },
];

/** A font stack for a slot: the face, then Arabic, then the system's. */
export const stack = (slot: FontSlot): string => `${fonts[slot]}, ${fonts.arabic}, system-ui, sans-serif`;
/** Pixi wants an array of families, names already in quotes: Pixi quotes them in place when it first measures a text,
 *  and its bitmap-font cache is keyed by that string, so a quoted and an unquoted copy of one font were two glyph
 *  atlases on the GPU. */
export const pixiFamilies = (slot: FontSlot): string[] => [`"${fonts[slot]}"`, `"${fonts.arabic}"`, "sans-serif"];
