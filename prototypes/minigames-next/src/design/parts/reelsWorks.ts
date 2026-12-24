// The works of «Тапай, заводи» (games/reels/windWorks.ts): the clockwork in its parts, where each stands, what every tap does to them, how they fly apart and
// come home. Units of the stage from the clockwork's middle, angles in rad (0 to the right, clockwise), times in s. The pictures: tools/make-clockwork.py.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Pair = readonly [number, number];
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
  /** the key is there from the start: every tap gives it a quarter of a turn on a spring of its own; the last tap jams it after so much */
  key: { k: 1.12, /** its barrel is seen while it is out: from its hub, all of it seen so far from its place */ shank: { from: 34, x: 240 }, turn: TURN / 4, kick: 16, stiff: 3400, damp: 72, jam: 0.98, unwind: -5.2, /** nobody taps: after so long it slips back so far, trembling */ slip: { at: 0.35, far: 0.42, rate: 7, hz: 55, a: 0.035 } },
  /** which tap does what: screws one by one, with the last of them the dial is thrown open, the stone rises, the small gears bite one by one, the spring is seen to tighten, it locks and all opens again; then a blow of its own for each, it jams */
  taps: { screw: 1, open: 4, stone: 5, pinion: 6, tight: 9, lock: 10, late: 12, all: 16 },
  /** the last taps: the stone rises, the pawl is thrown up, the gear leaps, the screws start */
  late: { pawl: -30, leap: 2, swell: 9, last: 3 },
  /** the metal: the great gear glows warmer as it is wound; the plate under it; the small ones */ tint: { cog: 0xffe0b4, hot: 0xffa861, small: 0xffeccb, plate: 0xe8c89c },
  /** what has struck rings out on this spring; the gears' own turn has one that never runs back; it follows the key so much later */
  stiff: 1700, damp: 46, gearStiff: 2600, gearDamp: 100, gearLag: 0.03, step: 0.006,
  /** a tap: teeth it turns the gear by; the clock's own step before the first tap; a poke of the hint: the key turns so far and slips back */
  tap: { teeth: 1 }, tick: { teeth: 1, every: 0.42 }, poke: { turn: 0.9, s: 0.2 },
  /** The dial opens, straight outwards, all four by the same, and shuts gathering speed: how far, how much of it is there in the first frame, how long it opens, when it starts to shut and how long that takes, how the parts spring off.
   *  `click`: any tap; `great`: the two stages. What lies in the middle comes nearer by a unit of it */
  clap: {
    click: { far: [22, 36] as Pair, first: 0.7, openS: 0.022, shutAt: 0.034, shutS: 0.05, pow: 2, off: 0 }, great: { far: [66, 78] as Pair, first: 0.42, openS: 0.05, shutAt: 0.11, shutS: 0.08, pow: 3, off: 380 },
    /** the glove's pokes: each shows more of how it comes apart */ show: [{ far: [22, 22] as Pair, first: 0.7, openS: 0.022, shutAt: 0.034, shutS: 0.05, pow: 2, off: 0 }, { far: [44, 44] as Pair, first: 0.42, openS: 0.06, shutAt: 0.15, shutS: 0.09, pow: 3, off: 120 }, { far: [72, 72] as Pair, first: 0.42, openS: 0.07, shutAt: 0.2, shutS: 0.09, pow: 3, off: 260 }],
    rise: { stone: 0.0009, spring: 0.0006, key: 0.0014, gear: 0.0003 } as Readonly<Record<string, number>>, stop: 0.033, /** a finger as late as this is not held up by the slam */ calm: 0.13,
  },
  /** the flights: how long, the curve (above 0: it gathers speed and strikes; below: it is shot off and brakes), how much nearer it comes on the way */
  move: {
    enter: { s: 0.15, pow: 3, near: 0, turns: false }, screw: { s: 0.11, pow: -3, near: 0.7, turns: true }, rise: { s: 0.085, pow: 2.5, near: 0.3, turns: true }, pinion: { s: 0.085, pow: 2.5, near: 0.26, turns: false },
    leap: { s: 0.08, pow: 3, near: 0.16, turns: false }, jam: { s: 0.055, pow: -2, near: 0.06, turns: true }, turn: { s: 0.095, pow: -3, near: 0.1, turns: true }, home: { s: 0.09, pow: 3, near: 0.2, turns: true },
    suck: { s: 0.12, pow: 3, near: 0, turns: false }, shut: { s: 0.07, pow: 2, near: 0, turns: false }, back: { s: 0.105, pow: 3, near: 0, turns: false }, last: { s: 0.15, pow: 2.4, near: 0, turns: true }, tuck: { s: 0.11, pow: -2, near: 0, turns: false },
  },
  /** where it strikes a part is crushed along its way, by so much, and rings out: metal, so only a little */ squash: { part: 0.055, clap: 0.04, key: 0.06, across: 0.5, s: 0.12, hz: 62, damp: 30 },
  /** what flies quicker than `from` units in `s` leaves its picture behind: how many there are for all, how far apart, how faint; how far it is drawn out */
  ghost: { n: 24, from: 60, s: 0.0167, long: 0.06, grow: 0.0006, gap: 0.45, turn: 0.5, a: [0.2, 0.1] as const },
  /** the shadow each part throws on what is under it: how high it lies at rest (0..1), what its size and its way out add; low and high: how far it falls, how dark, how much bigger */
  shade: {
    color: 0x331503, rest: { quarter: 0.1, screw: 0.08, pinion: 0.04, pawl: 0.16, gear: 0.16, spring: 0.05, stone: 0.16, key: 0.34 } as Readonly<Record<string, number>>, size: 1.3, way: 0.0022, most: 1.25,
    x: [2, 22] as Pair, y: [5, 58] as Pair, a: [0.62, 0.3] as Pair, k: 0.04, /** of all the dial, on the paper */ dial: { x: 8, y: 30, k: 1.07, a: 0.34, /** the fire puts it out */ fire: 1.6 },
  },
  /** sixteen lamps on the dial's rim, one a tap: where, how big; dark, lit; how each pops, its light; the last one flickers before it goes out */
  lamps: { r: 336, k: 0.94, /** its glass when it is out, so big beside it; the next one calls: how bright, rad a s, from which tap on */ glass: 1.05, call: { a: 0.6, w: 38, from: 10 }, off: 0x6e4826, on: 0xffffff, popS: 0.09, pop: 0.75, glow: 0.66, a: 0.5, burst: 0.5, rate: 18, flicker: 40 },
  breath: { /** then it stands frozen */ jam: 0.055, hold: 0.05, back: 0.3 },

  /** the burst: the clockwork as in a drawing of its parts. Where each goes, straight out along its own axis: how far, how big (nearer the eye), how many whole turns */
  fling: {
    s: 0.12, pow: 4, drift: 28, pull: 16, pullS: 0.07,
    quarter: { x: 488, k: 1.3, turns: 0 }, pinion: { x: 352, k: 1.35, turns: 0.5 }, screw: { x: 640, k: 2.5, turns: 3, /** opposite ones alike */ each: [1.1, 0.86] as const }, pawl: { x: 395, k: 1.2, turns: 0 }, gear: { x: 0, k: 0.84, turns: 0.25 }, spring: { x: 0, k: 1.22, turns: -0.5 }, stone: { x: 0, k: 1.02, turns: 0 }, /** under the dial, its barrel to the middle, a little askew */ key: { x: 800, k: 1.5, /** half turns while it hangs there */ turns: 3, tilt: -0.16, /** half of it, with a hair to spare: on a low field it stays nearer */ half: 150 },
    /** when each strikes its place: the core, the small gears one by one, the dial in two claps, the pawl with all the screws, a silence, the key; how long it flies there */
    at: { gear: [0.3], spring: [0.33], stone: [0.35], pinion: [0.4, 0.44, 0.48], quarter: [0.56, 0.63, 0.56, 0.63], pawl: [0.71], screw: [0.71, 0.71, 0.71, 0.71], key: [0.8] } as Readonly<Record<string, readonly number[]>>, hushAt: 0.69,
  },
  /** all of it runs again: how fast the great gear goes (slower than half a tooth a frame, or it seems to run back) */
  run: { from: 2.6, to: 6.2, s: 0.4, /** once more it swells, and a light runs round its rim */ beat: { at: 0.34, push: 5 } },
  /** a part strikes its place: the flash there, sparks; how hard each strikes */
  land: {
    core: 0.2, bite: 0.2, small: 0.24, quarter: 0.3, screw: 0.14, sparks: 1, last: 1, /** how it springs off, a screw's wobble, what the great gear feels when a small one bites */ off: 520, wobble: 26, recoil: 3,
    /** the last click: the picture stands still for so long; the light behind the key */ stop: 0.066, flare: { s: 0.066, k: 8.4, a: 1, color: 0xfff6dc }, /** the star that bursts out from behind the key as it is let go */ star: { s: 0.2, k: 1.7, a: 0.8, turn: 0.5 },
    /** what the whole dial feels, in size only: a part, the two halves of the dial, the slam of a stage, the key */ push: 0.5, half: -2.4, clap: -3.2, key: -7, /** the eye */ jolt: 1,
  },
  /** dust of the enamel and chips of brass out of the seams when it slams: `n` a seam */
  dust: { r: 300, n: 3, v: [160, 520] as Pair, size: [60, 130] as Pair, life: [0.28, 0.5] as Pair, grow: 1.1, a: 0.5, fade: 3, drag: 4, g: -60, tint: 0xfff0d2, chips: 2, chipV: [520, 1150] as Pair, chipSize: [22, 40] as Pair, chipLife: [0.35, 0.6] as Pair, chipG: 2600, fan: 0.5 },
  /** a light runs once round the rim: now and then, and at each slam */
  sheen: { every: 1.7, s: 0.42, r: 304, long: 1.5, wide: 0.62, a: 0.5, lag: 0.26 },
  /** a glint on a part now and then */
  glint: { every: [0.6, 0.24] as Pair, s: 0.3, k: 1.25, turn: 1.6 },
  /** it comes in with its parts still apart */
  enter: { quarter: 150, screw: 560 },
} as const, home.works);
