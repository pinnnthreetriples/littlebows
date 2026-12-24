// The works of «Тапай, заводи» (games/reels/windWorks.ts): the clockwork in its parts, where each stands, what every tap does to them, how they fly apart and
// come home. Units of the stage from the clockwork's middle, angles in rad (0 to the right, clockwise), times in s. The pictures: tools/make-clockwork.py.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Pair = readonly [number, number];
/** A flight: how long, its curve (above 0 it gathers speed and strikes, below it is shot off and brakes), how much nearer it comes on the way, whether whole turns are unwound; `swing`: first it
 *  comes round to its bed and turns as it is to lie, then it strikes; `over`: it comes over its bed first, so near, for that share of its time, then falls straight down */
export interface Move { readonly s: number; readonly pow: number; readonly near: number; readonly turns: boolean; readonly swing?: boolean; readonly over?: { readonly at: number; readonly k: number } }
/** The dial opens and shuts: how far (unwound, wound), how much of it is there at once, how long it opens, when it starts to shut and how long that takes, its curve, how the quarters spring off;
 *  one quarter after another by `lag`; all of it turns by `twist` rad as it opens, comes nearer by `lift` */
export interface Clap { readonly far: Pair; readonly first: number; readonly openS: number; readonly shutAt: number; readonly shutS: number; readonly pow: number; readonly off: number; readonly lag: number; readonly twist: number; readonly lift: number }
/** One part in the burst: its way (degrees, 0 to the right, clockwise), how far it is shot and in how many s it brakes, how fast it drifts on, how near it comes, its spin and its tumble (rad a s), half
 *  of it (it strikes the edge with its rim), what an edge leaves of its speed, when it is home */
export interface Fling { readonly a: number; readonly d: number; readonly m: number; readonly v: number; readonly k: number; readonly w: number; readonly tum: number; readonly r: number; readonly e: number; readonly at: number }
const TURN = Math.PI * 2, UP = -TURN / 4, SEAM = TURN / 8;

export const worksLook = /* @__PURE__ */ skinned({
  /** the most strikes in a frame that are told of */ hits: 12,
  /** the great gear: its teeth, its pitch circle. The small ones bite into it: teeth, picture, where round it they stand: one at the top, two at the sides, like the marks of a clock; so small that they never look out from under the dial */
  gear: { teeth: 24, pitch: 215, /** rad a second: quicker than this its teeth would seem to stand */ fastest: 7.2 },
  pinions: [
    { art: "rl_wd_wheel", teeth: 8, a: UP },
    { art: "rl_wd_pinion", teeth: 7, a: TURN / 12 },
    { art: "rl_wd_pinion", teeth: 7, a: (5 * TURN) / 12 },
  ] as const,
  /** they hide behind the gear until their tap */ hidden: { x: 130, k: 0.8 },
  quarter: { /** its middle */ x: 258, /** how far the four stand apart by the taps it holds: a step a tap, wide steps at the two great openings, under the words of the stages (`wind.stages`: beats 4 and 10 of its 16, the 3rd and the 8th tap of 12); jammed, they strain apart */ rest: [0, 6, 12, 18, 30, 32, 34, 36, 38, 40, 54, 56, 58, 60, 62, 64, 66] as const, jam: 104 },
  /** a screw: where it sits on its seam, in which order they go (opposite ones after one another), how many times it is turned out, how far it rises along the seam and to the eye */
  screw: { x: 296, a: SEAM, order: [0, 2, 1, 3] as const, turns: 2, out: 34, k: 1.42 },
  /** the pawl's axle, how the lever lies with its beak on the teeth; the kick of a tooth that passes under it */
  pawl: { x: 326, /** between two lamps */ a: -2.749, rot: -0.409, axle: 0.163, kick: -13, tick: -5 },
  spring: { k: [1, 0.92, 0.84] as const, tight: 0.7, turn: 1.1, coil: -7 },
  stone: { low: 1, up: 1.1, high: 1.2, turn: -0.25 },
  /** the key is there from the start: every tap turns it on a spring of its own; the last tap jams it after so much */
  key: { k: 1.12, /** its barrel is seen while it is out: from its hub, all of it seen so far from its place */ shank: { from: 34, x: 240 }, /** more than half of a turn: it never lies as it lay a tap ago */ turn: 3.665, kick: 26, stiff: 1900, damp: 54, jam: 1.7, unwind: -5.2, /** nobody taps: after so long it slips back so far, trembling */ slip: { at: 0.35, far: 0.42, rate: 7, hz: 55, a: 0.035 } },
  /** which tap does what: screws one by one, with the last of them the dial is thrown open, the stone rises, the small gears bite one by one, the spring is seen to tighten, it locks and all opens again; then a blow of its own for each, it jams */
  taps: { screw: 1, open: 4, stone: 5, pinion: 6, tight: 9, lock: 10, late: 12, all: 16 },
  /** the last taps: the stone rises, the pawl is thrown up, the gear leaps, the screws start */
  late: { pawl: -30, leap: 2, swell: 9, last: 3 },
  /** one tooth of the great gear is a ruby: by it one sees how far a tap has turned it */ tooth: { r: 214, k: 0.17 },
  /** the metal: the great gear glows warmer as it is wound; the plate under it; the small ones */ tint: { cog: 0xffe0b4, hot: 0xffa861, small: 0xffeccb, plate: 0xe8c89c },
  /** what has struck rings out on this spring; the gears' own turn has one that never runs back; it follows the key so much later */
  stiff: 1700, damp: 46, gearStiff: 2600, gearDamp: 100, gearLag: 0.016, step: 0.006,
  /** a tap: teeth it turns the gear by; the clock's own step before the first tap; a poke of the hint: the key turns so far and slips back */
  tap: { teeth: 1.5 }, tick: { teeth: 1, every: 0.42 }, poke: { turn: 0.9, s: 0.2 },
  /** What a tap knocks loose. The part nearest the finger jumps out farthest (units a s: unwound, wound), turns (rad a unit of its way) and springs back on a soft spring; from the middle all of them give by `mid`, from
   *  `reach` units out only the nearest; `least` is everybody's share; a screw jumps `screw` times as far and turns more. All of it rattles: how far now (by how far it is wound) and right after a tap, how soon that is over */
  loose: { v: [3700, 6200] as Pair, turn: 0.0055, stiff: 620, damp: 20, mid: 0.55, reach: 230, least: 0.12, screw: 1.45, spin: 0.02, most: 165, rattle: { rest: 4, tap: [4, 12] as Pair, rate: 9, hz: [71, 83] as Pair, turn: 0.003 } },
  /** it leans to the finger: a part gives by so many units, the more the higher it lies over the plate; its shadow the other way, by a share */
  lean: { x: 11, up: { plate: -0.4, pinion: 0.1, quarter: 0.25, screw: 0.45, gear: 0.55, pawl: 0.8, spring: 1, stone: 1.5, key: 2.6 } as Readonly<Record<string, number>>, shade: 0.4 },
  /** The dial opens, straight outwards, and shuts gathering speed. `click`: any tap; `great`: the two stages. What lies in the middle comes nearer by a unit of it */
  clap: {
    click: { far: [30, 56], first: 0.05, openS: 0.045, shutAt: 0.075, shutS: 0.055, pow: 2, off: 0, lag: 0, twist: 0, lift: 0 } as Clap,
    /** the two stages: a shutter that turns open, all four at once; then they are lifted one after another and clack back in the same order */
    great: [
      { far: [95, 95], first: 0.2, openS: 0.06, shutAt: 0.13, shutS: 0.08, pow: 3, off: 380, lag: 0, twist: 0.3, lift: 0.04 },
      { far: [78, 78], first: 0.12, openS: 0.055, shutAt: 0.13, shutS: 0.07, pow: 3, off: 420, lag: 0.022, twist: 0, lift: 0.2 },
    ] as readonly Clap[],
    /** a click waits so long: the frame of the touch shows the dial pressed in; drummed quicker than `beat` it opens and shuts so much quicker, never under `least` */ wait: 0.016, beat: 0.16, least: 0.65,
    /** the glove's pokes: each shows more of how it comes apart */ show: [
      { far: [30, 30], first: 0.1, openS: 0.045, shutAt: 0.075, shutS: 0.055, pow: 2, off: 0, lag: 0, twist: 0, lift: 0 }, { far: [48, 48], first: 0.3, openS: 0.06, shutAt: 0.15, shutS: 0.09, pow: 3, off: 120, lag: 0, twist: 0, lift: 0 },
      { far: [74, 74], first: 0.3, openS: 0.07, shutAt: 0.2, shutS: 0.09, pow: 3, off: 260, lag: 0, twist: 0.16, lift: 0 },
    ] as readonly Clap[],
    rise: { stone: 0.0009, spring: 0.0006, key: 0.0014, gear: 0.0003 } as Readonly<Record<string, number>>, stop: 0.033, /** a finger as late as this is not held up by the slam */ calm: 0.13,
  },
  move: {
    enter: { s: 0.15, pow: 3, near: 0, turns: false }, screw: { s: 0.11, pow: -3, near: 0.7, turns: true }, rise: { s: 0.085, pow: 2.5, near: 0.3, turns: true }, pinion: { s: 0.085, pow: 2.5, near: 0.26, turns: false },
    leap: { s: 0.08, pow: 3, near: 0.16, turns: false }, jam: { s: 0.055, pow: -2, near: 0.06, turns: true }, turn: { s: 0.095, pow: -3, near: 0.1, turns: true }, home: { s: 0.09, pow: 3, near: 0.2, turns: true },
    suck: { s: 0.12, pow: 3, near: 0, turns: false }, shut: { s: 0.07, pow: 2, near: 0, turns: false }, tuck: { s: 0.11, pow: -2, near: 0, turns: false },
    /** home out of the burst: the core, a small part, a quarter, the key; `driven`: by a tap */
    core: { s: 0.1, pow: 3, near: 0, turns: false }, back: { s: 0.14, pow: 3, near: 0.12, turns: false, swing: true }, half: { s: 0.15, pow: 3, near: 0.1, turns: false, swing: true }, driven: { s: 0.085, pow: 2.4, near: 0.16, turns: false, swing: true }, last: { s: 0.15, pow: 2.6, near: 0, turns: false, over: { at: 0.68, k: 1.45 } },
  } as Readonly<Record<"enter" | "screw" | "rise" | "pinion" | "leap" | "jam" | "turn" | "home" | "suck" | "shut" | "tuck" | "core" | "back" | "half" | "driven" | "last", Move>>,
  /** how it swings home: its way round the middle, its own turn (powers of what is left) */ swing: { round: 2.2, turn: 1.8 },
  /** where it strikes a part is crushed along its way, by so much, and rings out: metal, so only a little */ squash: { part: 0.055, clap: 0.04, key: 0.06, across: 0.5, s: 0.12, hz: 62, damp: 30 },
  /** what flies quicker than `from` units in `s` leaves its picture behind: how many there are for all, how far apart, how faint; how far it is drawn out */
  ghost: { n: 24, from: 60, s: 0.0167, long: 0.06, grow: 0.0006, gap: 0.45, turn: 0.5, a: [0.2, 0.1] as const },
  /** the shadow each part throws on what is under it: how high it lies at rest (0..1), what its size and its way out add; low and high: how far it falls, how dark, how much bigger */
  shade: {
    color: 0x331503, rest: { quarter: 0.1, screw: 0.08, pinion: 0.04, pawl: 0.16, gear: 0.16, spring: 0.05, stone: 0.16, key: 0.34 } as Readonly<Record<string, number>>, size: 1.3, way: 0.0022, most: 1.25,
    x: [2, 22] as Pair, y: [5, 58] as Pair, a: [0.62, 0.3] as Pair, k: 0.04, /** of all the dial, on the paper */ dial: { x: 8, y: 30, k: 1.07, /** it goes out with the dial, not farther than this */ most: 0.3, a: 0.34, /** the fire puts it out */ fire: 1.6 },
  },
  /** sixteen lamps on the dial's rim, one a tap: where, how big; dark, lit; how each pops, its light; the last one flickers before it goes out */
  lamps: { /** the light from the finger is so long on its way to it */ late: 0.09, r: 336, k: 0.94, /** its glass when it is out, so big beside it; the next one calls: how bright, rad a s, from which tap on */ glass: 1.05, call: { a: 0.6, w: 38, from: 10, /** before the first tap two lights chase each other round the rim: lamps a s, how long their tails are, lamps */ chase: 21, tail: 5, /** and so much bigger is their light */ wide: 1.9 }, off: 0x6e4826, on: 0xffffff, popS: 0.09, pop: 0.75, glow: 0.66, a: 0.5, burst: 0.5, rate: 18, flicker: 40 },
  breath: { /** then it stands frozen */ jam: 0.055, hold: 0.05, back: 0.3, /** drawn in, it can hardly hold itself: how far it trembles at the end */ tremble: 5 },

  /** The burst. All the parts live on one clock (`warp`): they jump ajar, stand in the white of the blow, fly at full speed, are seen to float for a moment, and go on. Nothing flies at the eye: they scatter over the
   *  screen and spring off its sides, the counter's foot and the console; the light ones quick and often, a quarter of the dial slowly, once. They come home one by one, quicker and quicker, the key last */
  fling: {
    warp: { ajar: 0.017, crack: 0.067, held: 0.06, slow: [0.27, 0.33] as Pair, /** never so slow that they seem to hang */ k: 0.62, on: [0.36, 0.42] as Pair, then: 1.05 },
    /** they fall a little, units a s a s */ fall: 700, /** no two bursts alike: their ways differ by so much, rad */ luck: 0.22, /** the spin an edge leaves, turned round */ edge: 0.8, /** before it goes home: outwards, nearer */ pull: 26, pullS: 0.08, near: 0.1, /** as thin as it gets as it tumbles; on its way home it lies flat so soon */ thin: 0.34, faceS: 0.07,
    parts: {
      quarter: [
        { a: -122, d: 420, m: 0.11, v: 620, k: 0.92, w: -8, tum: 0, r: 215, e: 0.62, at: 0.58 }, { a: -40, d: 460, m: 0.12, v: 700, k: 1.06, w: 9.5, tum: 0, r: 215, e: 0.62, at: 0.64 },
        { a: 58, d: 560, m: 0.13, v: 760, k: 1.1, w: 8, tum: 0, r: 215, e: 0.62, at: 0.69 }, { a: 158, d: 430, m: 0.11, v: 660, k: 1, w: -10, tum: 0, r: 215, e: 0.62, at: 0.735 },
      ],
      pinion: [
        { a: -62, d: 1500, m: 0.34, v: 900, k: 1.4, w: 17, tum: 12, r: 90, e: 0.66, at: 0.5 }, { a: 14, d: 1450, m: 0.34, v: 960, k: 1.3, w: -19, tum: 16, r: 84, e: 0.66, at: 0.545 }, { a: 148, d: 1500, m: 0.34, v: 880, k: 1.2, w: 15, tum: 10, r: 84, e: 0.66, at: 0.585 },
      ],
      screw: [
        { a: -70, d: 2300, m: 0.36, v: 700, k: 2.2, w: 24, tum: 22, r: 36, e: 0.7, at: 0.78 }, { a: 24, d: 2300, m: 0.36, v: 700, k: 1.9, w: -20, tum: 15, r: 36, e: 0.7, at: 0.8 },
        { a: 112, d: 2300, m: 0.36, v: 700, k: 2.1, w: -27, tum: 27, r: 36, e: 0.7, at: 0.82 }, { a: 206, d: 2300, m: 0.36, v: 700, k: 1.8, w: 22, tum: 19, r: 36, e: 0.7, at: 0.84 },
      ],
      pawl: [{ a: -142, d: 900, m: 0.26, v: 300, k: 1.25, w: -13, tum: 0, r: 80, e: 0.6, at: 0.76 }],
      gear: [{ a: 0, d: 0, m: 0.06, v: 0, k: 0.8, w: 7, tum: 0, r: 0, e: 0, at: 0.38 }], spring: [{ a: 0, d: 0, m: 0.06, v: 0, k: 1.35, w: -9, tum: 0, r: 0, e: 0, at: 0.41 }], stone: [{ a: 0, d: 0, m: 0.06, v: 0, k: 1.4, w: 2, tum: 0, r: 0, e: 0, at: 0.44 }],
      key: [{ a: 104, d: 1050, m: 0.24, v: 520, k: 1.35, w: 12, tum: 0, r: 175, e: 0.6, at: 0.93 }],
    } as Readonly<Record<"quarter" | "screw" | "pinion" | "pawl" | "gear" | "spring" | "stone" | "key", readonly Fling[]>>,
    /** what stays in the middle feels it too: the plate is thrown back so small, on this spring, until then */ plate: { k: 0.84, stiff: 520, damp: 24, until: 0.4 },
    /** the great gear, let go of its load, races, rad a s; it stands for the key */ race: 6, hushAt: 0.84,
    /** a tap while they are out: from then on it drives the next one home, so much harder; before that it only spins the nearest one more, rad a s */ drive: { from: 0.36, k: 1.5, spin: 9, flash: 0.34 },
  },
  /** all of it runs again: how fast the great gear goes (slower than half a tooth a frame, or it seems to run back) */
  run: { from: 2.6, to: 6.2, s: 0.4, /** once more it swells, and a light runs round its rim */ beat: { at: 0.34, push: 5 } },
  /** a part strikes its place: the flash there, sparks; how hard each strikes */
  land: {
    core: 0.2, bite: 0.2, small: 0.24, quarter: 0.3, screw: 0.14, sparks: 1, last: 1, /** one that strikes the edge of the screen: its flash, its sparks; a heavy one's */ edge: { k: 0.36, n: 5, heavy: 0.5, /** slower than this (units a s) it only touches */ least: 260 }, /** how it springs off, a screw's wobble, what the great gear feels when a small one bites */ off: 520, wobble: 26, recoil: 3,
    /** the last click: the picture stands still for so long; the light behind the key */ stop: 0.09, flare: { s: 0.09, k: 8.4, a: 1, color: 0xfff6dc }, /** the star that bursts out from behind the key as it is let go */ star: { s: 0.2, k: 1.7, a: 0.8, turn: 0.5 },
    /** what the whole dial feels, in size only: a part, the two halves of the dial, the slam of a stage, the key */ push: 0.5, half: -2.4, clap: -3.2, key: -7, /** the eye */ jolt: 1,
  },
  /** dust of the enamel and chips of brass out of the seams when it slams: `n` a seam */
  dust: { r: 300, n: 3, v: [160, 520] as Pair, size: [60, 130] as Pair, life: [0.28, 0.5] as Pair, grow: 1.1, a: 0.5, fade: 3, drag: 4, g: -60, tint: 0xfff0d2, chips: 2, chipV: [520, 1150] as Pair, chipSize: [22, 40] as Pair, chipLife: [0.35, 0.6] as Pair, chipG: 2600, fan: 0.5 },
  /** Every tap: splinters of brass, a small screw or a gear among them, off the seam nearest the finger; they turn over and fall. How many (unwound, wound) */
  splinter: { n: [3, 6] as Pair, arts: ["rl_wd_chip", "rl_wd_chip", "rl_pt_screw", "rl_wd_chip", "rl_gear_g", "rl_wd_chip"] as const, r: 318, v: [520, 1250] as Pair, up: 380, fan: 0.75, g: 3000, drag: 0.5, spin: 20, flip: [8, 20] as Pair, size: [54, 100] as Pair, life: [0.45, 0.75] as Pair, fade: 5, grow: 0.5 },
  /** a light runs once round the rim: now and then, and at each slam */
  sheen: { every: 1.7, s: 0.42, r: 304, long: 1.5, wide: 0.62, a: 0.5, lag: 0.26 },
  /** a glint on a part now and then */
  glint: { every: [0.6, 0.24] as Pair, s: 0.3, k: 1.25, turn: 1.6 },
  /** it comes in with its parts still apart */
  enter: { quarter: 150, screw: 560 },
} as const, home.works);
