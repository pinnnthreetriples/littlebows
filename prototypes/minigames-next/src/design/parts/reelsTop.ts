// The theatre's top behind the arch of «Барабаны» (games/reels/sky.ts): dark lambrequins and balconies up to the screen's edge, where Telegram's
// white buttons lie. Units of the 1170-wide stage, y 0 at the arch's crest; times in seconds.
import type { ArtName } from "../art";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

/** how big the pictures stand: a half of the painting, the same half of its lit cloth */
export const topSize = { rl_sky: [585, 663], rl_sky_lit: [585, 358] } as const satisfies Partial<Record<ArtName, readonly [number, number]>>;

export const topLook = /* @__PURE__ */ skinned({
  /** its lower edge: where the arch is solid from side to side */
  foot: 262,
  /** the lit cloth's upper edge in the painting; the halves overlap by a hair and go as much past the screen, so that no light line shows */
  lit: 129.5, seam: 1.2, spare: 8,
  /** the most it is widened: a wider screen than that has the painting round the whole theatre. How much larger and longer it hangs there, so many halves on each side
   *  (enough for a screen as wide as they come), over how much of its foot it sinks into the page's colour */
  most: 1.3, pairs: 1, beside: { k: 1.9, up: 2.3, pairs: 3, hem: 900, /** the halves lie over one another by so much */ lap: 4 },
  /** beside the arch its lower edge fades into the page's colour (tinted): over so many units */
  edge: 150, edgeStops: [[0, "rgba(255,255,255,0)"], [0.55, "rgba(255,255,255,.6)"], [1, "rgba(255,255,255,1)"]] as readonly (readonly [number, string])[],
  /** with no room over the arch it is drawn so much taller that no sliver of a fringe looks in; from `room` units on it hangs as painted */
  low: { tall: 1.32, room: 170 },
  /** how much of the arch's lamps falls on the cloth; its own slow breath, the two sides apart; how fast the light comes and goes, a s */
  light: { rest: 0.1, lamps: 0.9, power: 1.8, breath: 0.09, breathHz: 0.55, apart: 2.1, up: 14, down: 2.4 },
  /** while the discount's sign hangs there the cloth is in its warm light; how long it takes to come, s */
  honey: { tint: 0xffa23c, s: 0.5 },
  /** the way back: its size and its middle from the corner, px of a screen 390 wide (it grows and shrinks with the stage), no smaller than `least`; under Telegram's buttons its middle
   *  is `under` px below them. It hangs clear of the arch and its lamps */
  back: { of: 390, size: 38, least: 34, most: 44, x: 26, y: 26, under: 21, /** px left free at the screen's edge */ air: 4 },
  /** specks of gold dust that hang in it: how far under the arch's crest they come */
  dust: { n: 9, sizeMin: 0.05, sizeMax: 0.12, sMin: 11, sMax: 19, a: 0.5, drift: 34, driftHz: 0.35, blink: 0.9, under: 90, tint: 0xffcf7a },
} as const, home.top);
