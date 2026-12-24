// Where the moving parts of the console stand (games/reels/deskRig.ts), units of its drawing, 2000 wide, y as in `console` of reels.ts. The left side is told; the right one is its mirror about the ruby.
// How they move: reelsDeskMoves.ts. How big each picture stands: `deskSize`.
import type { ArtName } from "../art";

/** a wheel of the clockwork: its middle, how big, how many teeth, which way it turns, how far it is turned to mesh with the one before it (of a tooth), which train it belongs to (0 the outer one, 1 the one by the ruby), its light */
interface Wheel { readonly art: ArtName; readonly x: number; readonly y: number; readonly k: number; readonly teeth: number; readonly dir: 1 | -1; readonly off: number; readonly train: 0 | 1; readonly tint: number }

export const rigLook = {
  /** the middle of the arch from its end to over the ruby (tools/make-console.py `ARCH`) */
  arch: [[-30, 292], [120, 293], [283, 285], [453, 268], [624, 220], [767, 148], [885, 106], [1000, 93]],
  /** the rope lies along the arch's upper edge, the beads under its lower one: how thick, how far over its middle */
  rope: { h: 40, over: 47 }, beads: { h: 19, over: -48 },
  wheels: [
    { art: "rl_wa_gear1", x: 6, y: 575, k: 1.5, teeth: 18, dir: 1, off: 0, train: 0, tint: 0x9a86c8 }, { art: "rl_wa_gear2", x: 170, y: 573, k: 1.25, teeth: 12, dir: -1, off: 0.5, train: 0, tint: 0x8c78bc },
    { art: "rl_wa_gear1", x: 700, y: 590, k: 2, teeth: 18, dir: -1, off: 0, train: 1, tint: 0x9a86c8 }, { art: "rl_wa_gear2", x: 660, y: 372, k: 1.3, teeth: 12, dir: 1, off: 0.5, train: 1, tint: 0x8c78bc },
  ] as readonly Wheel[],
  /** two rings of petals about the ruby: how many in all, how far from its middle their roots are, how big */
  petals: { n: 32, art: ["rl_dk_petal", "rl_dk_leaf"] as const, r: [256, 262], k: [1, 1.02] },
  /** each scroll turns about its eye; `turn`: how it stands, rad; `side` 1: it winds the way the hands of a clock go */
  curls: [{ x: 742, y: 752, k: 0.56, turn: 0, side: -1 }] as readonly { x: number; y: number; k: number; turn: number; side: 1 | -1 }[], eye: { x: 0.37, y: 0.547 },
  tassels: [{ x: 28, y: 322, k: 0.55 }, { x: 640, y: 262, k: 0.62 }] as readonly { x: number; y: number; k: number }[],
  /** the small rubies of the arch: they burn */
  gems: [{ x: 58, y: 292, k: 0.4 }] as readonly { x: number; y: number; k: number }[],
  /** the stars of its enamel: a flash on each */
  stars: [[220.8, 289.1], [346.2, 280.6], [465.9, 265.5], [583.2, 234.4], [691.6, 187.6], [792.2, 137.2], [890.8, 104.7]] as readonly (readonly [number, number])[],
  /** the light on them: how big at its brightest, its colour; a small ruby swells by `gems.k` */
  spark: { k: 1.1, tint: 0xffe6a8, ruby: 1.5, rubyTint: 0xff4a6a },
} as const;
