// The works of «Тапай, заводи» (games/reels/windWorks.ts): the clockwork in its parts, where each stands, what every tap does to them, how they fly apart and
// come home. Units of the stage from the clockwork's middle, angles in rad (0 to the right, clockwise), times in s. The pictures: tools/make-clockwork.py.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Pair = readonly [number, number];
const TURN = Math.PI * 2;

export const worksLook = /* @__PURE__ */ skinned({
  /** the most strikes in a frame that are told of */ hits: 12,
  /** the great gear: its teeth, its pitch circle. The small ones bite into it: teeth, picture, where round it they stand */
  gear: { teeth: 24, pitch: 215, /** rad a second: quicker than this its teeth would seem to stand */ fastest: 7.2 },
  pinions: [
    { art: "rl_wd_wheel", teeth: 12, a: 0.42 },
    { art: "rl_wd_pinion", teeth: 9, a: 2.6 },
    { art: "rl_wd_pinion", teeth: 9, a: -1.12 },
  ] as const,
  /** they hide behind the gear until their tap */ hidden: { x: 110, k: 0.8 },
  quarter: { /** its middle */ x: 258, /** with the screws out they part; the second time wider and tilted; then a little more a tap */ out: [14, 24, 3] as const, tilt: 0.11 },
  /** a screw: where it sits, how far it is turned out, where it floats, how big it is there, how fast it goes round */
  screw: { x: 296, /** between two quarters */ a: TURN / 8, turns: 1, out: 415, wide: 480, k: 1.5, float: 0.22 },
  /** the pawl's axle, how the lever lies with its beak on the teeth; the kick of a tooth that passes under it */
  pawl: { x: 326, a: -2.6, rot: -0.26, axle: 0.163, kick: -9, tick: -3 },
  spring: { k: [1, 0.93, 0.87] as const, tight: 0.72, turn: 1.6 },
  stone: { low: 1, up: 1.09, high: 1.17, turn: -0.25, bob: 0.012, press: 3 },
  key: { from: 2.6, turn: TURN / 4, jam: TURN / 6, unwind: -5.2 },
  /** which tap does what: screws one by one, the stone rises, the quarters part, the small gears bite one by one, the spring is seen to tighten, the key comes, it is turned, it jams */
  taps: { screw: 1, stone: 5, open: 6, pinion: 7, tight: 10, key: 11, turn: 12, all: 16 },
  /** the last taps have each a blow of their own: the spring snaps tight and the stone rises, the pawl is thrown up, the gear leaps, the screws start */
  late: { pawl: -30, leap: 3, swell: 9, last: 3 },
  /** the gear is of a deeper amber than what lies on it */ tint: { cog: 0xffdba6, small: 0xffeccb, plate: 0xf2d3a4 },
  /** what has struck rings out on this spring; the gears' own turn has one that never runs back */
  stiff: 1700, damp: 46, gearStiff: 1600, gearDamp: 80, step: 0.006,
  /** a tap: teeth it turns the gear by; the clock's own step between the taps and how often it comes (unwound, wound); a poke of the hint: a tooth that slips back */
  tap: { teeth: 1.5 }, tick: { teeth: 0.25, every: [0.34, 0.1] as Pair }, slip: { teeth: 1, s: 0.17, screw: 40, swell: 11 },
  /** every tap throws the dial open and it slams shut: how far (unwound, wound), how much of it is there in the first frame, how long it opens, when it starts to shut and how long that takes (gathering speed).
   *  Of the way each part takes its share; the most under the finger; on an arc, tilted; what lies in the middle comes nearer instead. `off`: how it springs off. For a tap in the storm, the opening ones, the last click */
  clap: {
    far: [70, 135] as Pair, first: 0.6, openS: 0.034, shutAt: 0.05, shutS: 0.06, pow: 3, share: { quarter: 1, screw: 1.35, pinion: 0.35, pawl: 0.7, gear: 0.35, spring: 0.8, stone: 1.2, key: 1.6 } as const,
    lean: 0.32, swirl: 0.0016, tilt: 0.0011, rise: 0.0016, off: 620, calm: 0.45, wide: 1.35, last: 1.1, beat: 0.8,
  },
  /** the flights: how long, the curve (above 0: it gathers speed and strikes; below: it is shot off and brakes), how far it swings out (rad), how much nearer it comes on the way */
  /** home it turns in sooner than it nears: its way is a hook */ hook: 1.5,
  move: {
    enter: { s: 0.15, pow: 3, arc: 0, near: 0, turns: false }, screw: { s: 0.075, pow: -4, arc: 0.16, near: 0.45, turns: true }, rise: { s: 0.08, pow: 2.5, arc: 0, near: 0.24, turns: true }, pinion: { s: 0.08, pow: 2.5, arc: -0.34, near: 0.3, turns: false },
    leap: { s: 0.08, pow: 3, arc: 0, near: 0.3, turns: false }, key: { s: 0.11, pow: 3, arc: 0, near: 0, turns: true }, turn: { s: 0.055, pow: -3, arc: 0, near: 0.12, turns: true }, home: { s: 0.09, pow: 3, arc: 0.12, near: 0.2, turns: false },
    suck: { s: 0.12, pow: 3, arc: 0, near: 0, turns: false }, shut: { s: 0.06, pow: 2, arc: 0, near: 0, turns: false }, back: { s: 0.1, pow: 3, arc: 0, near: 0, turns: false }, last: { s: 0.07, pow: 4, arc: 0, near: 0, turns: false },
  },
  /** where it strikes a part is crushed along its way, by so much, and rings out */ squash: { part: 0.16, clap: 0.09, key: 0.2, across: 0.55, s: 0.12, hz: 62, damp: 30 },
  /** what flies quicker than `from` units in `s` is drawn out along its way and leaves its picture behind: how many there are for all, how far apart, how faint */
  ghost: { n: 22, from: 26, s: 0.0167, long: 0.5, grow: 0.0035, gap: 0.5, turn: 0.5, a: [0.5, 0.28, 0.14] as const },
  /** the parts strain: how far they tremble (unwound, wound), how quick */
  strain: { far: [0, 4] as Pair, hz: 61, beat: 9 },
  /** the last tap: all stands still; then all is sucked in, and is still again */
  jam: 0.05, breath: { quarter: 0, screw: 296, pinion: 0.84, back: TURN / 12 },
  /** it bursts: how long the parts fly out, how they hang (all in units, rad a second), how each is pulled outwards before it goes */
  fling: {
    s: 0.11, pow: 4, drift: 70, orbit: 0.7, spin: 1.4, turnS: 0.2, near: 0.16, pull: 26, pullS: 0.05,
    /** where to (how far from the middle, where round it), how much it turns, how big (some come at the eye, some fall away): each has a place of its own */
    quarter: [[480, -0.8, 2.6, 1.5], [505, 0.72, -3, 0.8], [480, 2.42, 3.3, 1.22], [500, -2.38, -2.3, 0.86]] as const,
    pinion: [[570, 1.62, 4.4, 1.6], [560, 3.2, -4.2, 0.85], [600, -1.24, 4.5, 1.2]] as const,
    screw: [[610, -0.3, 4.4, 2.6], [600, 1.2, -4.2, 1.5], [630, 2.8, 4.5, 2.9], [610, -1.95, -4.4, 1.7]] as const,
    pawl: [420, 0.12, -4, 1.7] as const, gear: [60, 1.57, 1.6, 0.68] as const, spring: [300, -3, 4, 1.45] as const, stone: [0, 0, 0, 1.5] as const, key: [330, -1.62, 4.7, 1.5] as const,
    /** when each strikes its place: quicker and quicker, a silence, the key; how long it flies there; when the gear stands still for it */
    at: { gear: [0.35], spring: [0.43], stone: [0.465], pinion: [0.505, 0.55, 0.59], pawl: [0.62], quarter: [0.65, 0.678, 0.705, 0.728], screw: [0.752, 0.785, 0.752, 0.785], key: [0.955] } as Readonly<Record<string, readonly number[]>>,
    home: { gear: 0.11, spring: 0.09, stone: 0.08, pinion: 0.085, pawl: 0.08, quarter: 0.1, screw: 0.08, key: 0.07 }, hushAt: 0.79,
  },
  /** all of it runs again: how fast the great gear goes (slower than half a tooth a frame, or it seems to run back) */
  run: { from: 2, to: 6.4, s: 0.5 },
  /** a part strikes its place: the flash there, sparks; the last one's hoop */
  land: {
    burst: 0.42, big: 0.6, bite: 0.36, key: 0.8, sparks: 4, last: 1.5, hoop: 4.2, jolt: 1.3, /** how it springs off, what its neighbours feel, the great gear when a small one bites */ off: 700, nudge: 900, recoil: 3,
    /** the picture stands still for so long: the key falls in, the last click */ stopKey: 0.033, stopLast: 0.066,
    /** what the whole dial feels: a part (its side, its size), the slam of a tap */ lean: 0.4, push: 0.35, clap: 1.9,
  },
  /** a glint runs over the parts */
  glint: { every: [0.5, 0.16] as Pair, s: 0.34, k: 1.5, turn: 1.6 },
  /** it comes in with its parts still apart; */
  enter: { quarter: 150, screw: 560 },
} as const, home.works);
