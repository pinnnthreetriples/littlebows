// Where the parts of the arch with «WIN» stand (games/reels/archRig.ts), units of the stage, 1170 wide, y 0 at the crown. The left side is told; the right one is its mirror about the great ruby. The numbers are
// printed by tools/make-arch.py. How the parts move: reelsArchMoves.ts. The rope, the beads, the stars, the rosettes and the bulbs are the console's pictures: `con` of their size there.
import type { ArtName } from "../art";

/** how big each picture stands, units */
export const archSize = {
  rl_ar_band: [1170, 204], rl_ar_shade: [1170, 278], rl_ar_cloth: [869, 106], rl_ar_plate: [759, 144], rl_ar_board: [386, 113], rl_ar_swag: [251, 99], rl_ar_wing: [248, 89], rl_ar_palm: [67, 65], rl_ar_side: [139, 114],
  rl_ar_crown: [81, 42], rl_ar_crest: [119, 97], rl_ar_ruby: [60.9, 61.8], rl_ar_shade_front: [131, 84], rl_ar_win: [274, 91], rl_ar_lit: [341.2, 150.4],
  /** the capsules under the clockwork's words, their middle packed narrow; a bulb that is out, units of the console's drawing as the burning one */
  rl_cp_one: [490, 268], rl_cp_two: [562, 376], rl_dk_dark: [70.4, 70.4],
} as const satisfies Partial<Record<ArtName, readonly [number, number]>>;

/** x, y; how it leans there, rad */
type Spot = readonly [number, number, number];
/** where the pin of a part is in its picture, shares */
interface Pin { readonly x: number; readonly y: number }
/** a small ruby on a part: how far from the part's pin in its picture, units of that; how big its light is */
interface Gem { readonly x: number; readonly y: number; readonly k: number }

export const archLook = {
  x: 584.5, middle: { x: 0.5, y: 0.5 } as Pin,
  /** what stands from its upper left corner */
  shade: [0, 101], cloth: [150, 156], band: [0, 87],
  plate: [584.5, 268.75], board: [584.5, 145.5], orns: [[196, 268.8, 0]] as readonly Spot[], /** the console's palmette, star and rosette are so many times as big here as a unit of theirs on the stage */ con: { orn: 0.62, star: 0.8, rosette: 0.8, scroll: 0.4065, bulb: 0.8005 },
  swags: { at: [[121, 205, -0.14]] as readonly Spot[], pin: { x: 0.5, y: 0 } as Pin },
  /** the middle of each from its end to under the crest, how thick */
  rope: { h: 15.7, path: [[-77.4, 270.5], [-36.8, 242.4], [5.6, 217.1], [49.5, 194.7], [94.9, 175.2], [141.4, 158.6], [188.9, 144.7], [237.2, 133.2], [286, 124.1], [335.2, 116.8], [384.8, 111.4], [434.6, 107.3], [484.5, 104.6], [534.5, 103.1], [584.5, 102.5]] },
  beads: { h: 10.1, path: [[-37.5, 303.6], [2, 277.3], [43.3, 253.9], [86.1, 233.3], [130.4, 215.5], [176, 200.5], [222.8, 188], [270.5, 177.8], [319.1, 169.8], [368.4, 163.5], [418.1, 158.9], [468.3, 155.7], [518.7, 153.7], [584.5, 152.8]] },
  stars: [[11.9, 244.6, -0.516], [86.7, 207.7, -0.4], [166.7, 179, -0.292], [252.1, 157.8, -0.199]] as readonly Spot[],
  rosettes: { at: [[25.8, 268.9, -0.515], [97.6, 233.5, -0.4], [174.8, 205.8, -0.292], [247.5, 187.3, -0.209]] as readonly Spot[], /** they hang by the middle of the flower */ pin: { x: 0.5, y: 0.386 } as Pin },
  /** they turn about their stones or great volutes; `gem`: the small ruby in each */
  scrolls: { at: [[161.8, 131.1, 0.014]] as readonly Spot[], gem: { x: -72.3, y: 8.6, k: 0.24 } as Gem },
  palms: { at: [[229.2, 120.2, -0.213]] as readonly Spot[], pin: { x: 0.498, y: 0.789 } as Pin, gem: { x: 0.2, y: 0.8, k: 0.28 } as Gem },
  wings: { at: [[507, 57.5, -0.113]] as readonly Spot[], pin: { x: 0.8527, y: 0.5351 } as Pin, gem: { x: -97, y: -1.6, k: 0.36 } as Gem },
  sides: { at: [[318, 97, 0]] as readonly Spot[], pin: { x: 0.0235, y: 0.0348 } as Pin, gem: { x: 28.3, y: 78.7, k: 0.3 } as Gem },
  crown: { x: 584.5, y: 24.5, pin: { x: 0.5019, y: 0.6571 } as Pin }, crest: [584.5, 62.6], shadeFront: [584.5, 82], ruby: [584.5, 61.8],
  /** the word stands on its foot; its burning twin has more air round it */
  word: { x: 584.5, y: 175, pin: { x: 0.5168, y: 0.7617 } as Pin, lit: { x: 0.5, y: 0.7135 } as Pin },
  /** the light over a burning bulb: how big, its colour (as bright as it is to be with the bulb at its brightest) */
  bulb: { k: 0.95, tint: 0x966624, /** the bulb burns as brightly as its light, and so much more */ lit: 1.15 },
  /** the lights on what shines: how big at their brightest, their colour */
  spark: { star: { k: 0.62, tint: 0xffe6a8 }, rosette: { k: 0.24, tint: 0xff4a6a }, orn: { k: 0.2, tint: 0xff4a6a }, gem: 0xff4a6a, /** the great ruby: its red light, the white star on its facet and where that is */ ruby: { k: 1.25, tint: 0xf02a4c, star: { x: -10, y: -14, k: 1, tint: 0xffe0e4 } }, bead: { k: 0.42, tint: 0xfff0c0 } },
  /** so much of its lights goes as the theatre grows dark round the last reel */ dusk: 0.35,
  /** Under the discount's sign only the ends of the arch are seen: so far in; no stone or star stands farther in than this */
  ends: { band: 214, parts: 200 },
} as const;
