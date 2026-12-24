// Where the parts of the console stand (games/reels/deskRig.ts), units of its drawing, 2000 wide, y as in `console` of reels.ts. The left side is told; the right one is its mirror about the ruby. The numbers are
// printed by tools/make-console.py. How the parts move: reelsDeskMoves.ts. How big each picture stands: `deskSize`.
import type { ArtName } from "../art";

/** x, y; how it leans there, rad */
type Spot = readonly [number, number, number];
/** a wheel of the clockwork: its middle, how many teeth, which way it turns, which train it belongs to (0 the outer one, 1 the one by the ruby) */
interface Wheel { readonly art: ArtName; readonly x: number; readonly y: number; readonly teeth: number; readonly dir: 1 | -1; readonly train: 0 | 1 }

export const rigLook = {
  /** the rope along the arch, the beads along its foot: the middle of each from its end to over the ruby, how thick */
  rope: { h: 19.6, path: [[-39.3, 275.4], [43.1, 274.4], [125.4, 272.9], [207.6, 271.4], [289.9, 269.9], [373.7, 264.9], [456.4, 253.4], [538.4, 235.9], [619, 208.1], [693.2, 167.6], [763.6, 132.9], [840.1, 112.3], [919.6, 101], [1000, 97.3]] },
  beads: { h: 13, path: [[-54.7, 338.4], [37, 337.3], [128, 335.7], [219, 334], [311, 332.2], [409.6, 323.9], [505.6, 308], [604, 281.5], [700.6, 236.4], [770.8, 197.6], [842.6, 175.9], [923.2, 163.7], [1000, 160]] },
  wheels: [
    { art: "rl_dk_gear_a", x: 672, y: 824, teeth: 28, dir: 1, train: 1 }, { art: "rl_dk_gear_b", x: 530, y: 582, teeth: 18, dir: -1, train: 0 }, { art: "rl_dk_gear_c", x: 792, y: 850, teeth: 12, dir: -1, train: 1 },
  ] as readonly Wheel[],
  shade: { x: 0, y: 79 }, /** the ruby's own shade on the arch */ shade2: { x: 689, y: 120 },
  /** the drapes hang from their upper outer corners; how much of a tassel's lean they take */
  drape: { x: 0, y: 256, lean: 0.05 },
  scallops: [[2, 339.8, -0.009], [81.6, 338.5, -0.018], [181.6, 336.7, -0.018], [281.6, 334.9, -0.019], [389.2, 328.4, -0.113], [494.9, 312.2, -0.195], [603, 284, -0.336], [708.6, 233.9, -0.541], [783.6, 194.6, -0.359], [865.4, 173.5, -0.176], [954.6, 163.4, -0.055]] as readonly Spot[],
  /** between two scallops: it swings with them; `hang`: what of its picture is over its pin */
  rosettes: [[31.5, 343.4, -0.017], [131.6, 341.6, -0.018], [231.6, 339.8, -0.018], [335, 337.2, -0.057], [442.5, 325.4, -0.15], [548.8, 304.3, -0.246], [659.3, 265.3, -0.443], [750.2, 214.1, -0.493], [823.3, 186.5, -0.247], [910, 171.1, -0.112]] as readonly Spot[], hang: 0.386,
  stars: [[191, 305.6, -0.018], [333, 302.2, -0.057], [478.6, 283.8, -0.186], [623.8, 242.8, -0.397], [748.9, 175.6, -0.439], [869.2, 141.4, -0.164]] as readonly Spot[],
  /** the small stars of the cloth behind the buttons */
  far: [[158, 582, -0.14], [262, 581, 0.105], [366, 583, -0.087]] as readonly Spot[],
  tassels: [[652, 322, 0]] as readonly Spot[], loop: 0.03,
  /** the scrolls turn about their rubies: where that is in the picture */
  scrolls: [[603.7, 337.8, -0.384]] as readonly Spot[], eye: { x: 0.206, y: 0.56 },
  stones: [[84, 301.5, 0]] as readonly Spot[],
  /** the seats of the plates and the leaves at their outer sides */
  seats: [["rl_dk_seat_top", 325, 464], ["rl_dk_seat_top", 1675, 464], ["rl_dk_seat_bet", 354.5, 701], ["rl_dk_seat_key", 1479, 701], ["rl_dk_seat_key", 1811, 701]] as readonly (readonly [ArtName, number, number])[],
  leaves: [[27, 464, 0], [27, 701, 0]] as readonly Spot[],
  /** the small ruby between «fast» and «auto» */
  knot: [1645, 701], foot: 813,
  /** Two rings of petals about the ruby, by turns one with enamel and an engraved one behind it: how many in all, how far from its middle their hinges are. `rubies`: between those with enamel, how far out, how big */
  petals: { n: 32, art: ["rl_dk_petal", "rl_dk_leaf"] as const, r: [247.8, 240.8] }, rubies: { n: 16, r: 290, k: 0.8 },
  /** the lamps of the ring round the ruby */
  lamps: { n: 12, r: 249, k: 0.862, /** its light over it */ glow: 1, tint: 0xffae3c, a: 0.4 },
  /** the light on what shines: how big at its brightest, its colour; the stone swells by `gems.k` */
  spark: { star: { k: 1, tint: 0xffe6a8 }, far: { k: 0.55, tint: 0xffd98c }, stone: { k: 1.7, tint: 0xff4a6a }, knot: { k: 0.9, tint: 0xff4a6a }, ruby: { k: 0.8, tint: 0xff4a6a } },
} as const;
