// The works of «Тапай, заводи» (games/reels/windWorks.ts): the clockwork in its parts, where each stands, what every tap does to them, how they fly apart and
// come home. Units of the stage from the clockwork's middle, angles in rad (0 to the right, clockwise), times in s. The pictures: tools/make-clockwork.py.
type Pair = readonly [number, number];
const TURN = Math.PI * 2;

export const worksLook = {
  /** the most strikes in a frame that are told of */ hits: 12,
  /** the great gear: its teeth, its pitch circle. The small ones bite into it: teeth, picture, where round it they stand */
  gear: { teeth: 24, pitch: 215 },
  pinions: [
    { art: "rl_wd_wheel", teeth: 12, a: 0.42 },
    { art: "rl_wd_pinion", teeth: 9, a: 2.6 },
    { art: "rl_wd_pinion", teeth: 9, a: -1.12 },
  ] as const,
  /** they hide behind the gear until their tap */ hidden: { x: 110, k: 0.8 },
  quarter: { /** its middle */ x: 258, /** with the screws out they part; the second time wider and tilted; then a little more a tap */ out: [34, 72, 8] as const, tilt: 0.11 },
  /** a screw: where it sits, how far it is turned out, where it floats, how big it is there, how fast it goes round */
  screw: { x: 296, /** between two quarters */ a: TURN / 8, turns: 1.5, out: 415, wide: 480, k: 1.5, float: 0.22 },
  /** the pawl's axle, how the lever lies with its beak on the teeth; the kick of a tooth that passes under it */
  pawl: { x: 326, a: -2.6, rot: -0.26, axle: 0.163, kick: -9, tick: -3 },
  spring: { k: [1, 0.93, 0.87] as const, tight: 0.72, turn: 1.6 },
  stone: { low: 1, up: 1.09, high: 1.17, turn: -0.25, bob: 0.012, press: 3 },
  key: { from: 2.6, turn: TURN / 4, jam: TURN / 6, unwind: -5.2 },
  /** which tap does what: screws one by one, the stone rises, the quarters part, the small gears bite one by one, the spring is seen to tighten, the key comes, it is turned, it jams */
  taps: { screw: 1, stone: 5, open: 6, pinion: 7, tight: 10, key: 11, turn: 12, all: 16 },
  /** the last taps have each a blow of their own: the spring snaps tight and the stone rises, the pawl is thrown up, the gear leaps, the screws start */
  late: { spring: -6, pawl: -24, leap: 3, swell: 7 },
  /** the gear is of a deeper amber than what lies on it */ tint: { cog: 0xffdba6, small: 0xffeccb, plate: 0xf2d3a4 },
  /** a part goes to its place on this spring; the gears' own turn on a harder one */
  stiff: 620, damp: 25, gearStiff: 1900, gearDamp: 30, step: 0.006,
  /** a tap: teeth it turns the gear by; the clock's own step between the taps and how often it comes (unwound, wound); a poke of the hint: a tooth that slips back */
  tap: { teeth: 2, kick: 520, all: 130, swell: 2 }, tick: { teeth: 0.25, every: [0.34, 0.1] as Pair }, slip: { teeth: 1, s: 0.17, screw: 26, swell: 7, open: 620 },
  /** the parts strain: how far they tremble (unwound, wound), how quick */
  strain: { far: [0, 7] as Pair, hz: 61, beat: 9 },
  /** the last tap: all stands still; then all is sucked in, and for its last moment is still again */
  jam: 0.06, breath: { quarter: 5, screw: 236, pinion: 0.84, back: -1.9, still: 0.38 },
  /** it bursts: how long the parts fly out, how they drift on, when each comes home and how long that takes, how far it overshoots */
  fling: {
    s: 0.24, drift: 0.16, home: 0.2, over: 2.1,
    /** where to (how far from the middle, where round it), how much it turns, how big: each has a place of its own, none under the words */
    quarter: [[405, -0.76, 4.2, 1.2], [400, 0.72, -5, 0.94], [400, 2.42, 5.4, 1.14], [410, -2.38, -4.4, 0.96]] as const,
    pinion: [[485, 0.02, 7, 1.12], [480, 3.12, -8, 1.3], [390, 1.57, 9, 1.05]] as const,
    screw: [[560, -1.2, 14, 1.9], [540, 0.36, -12, 1.6], [545, 2.78, 15, 1.7], [555, -1.94, -13, 2]] as const,
    pawl: [330, 0.4, -8, 1.2] as const, gear: [70, 1.57, 3.6, 0.8] as const, spring: [270, -2.75, 5, 1.1] as const, stone: [0, 0, 0, 1.35] as const, key: [450, -1.57, 6.3, 1.15] as const,
    /** and there it goes on round the middle, and on turning */ orbit: 0.42, spin: 1.4,
    at: { gear: 0.6, spring: 0.68, pinion: 0.76, pawl: 1, quarter: 1.06, stone: 1.3, screw: 1.36, key: 1.62, lag: 0.07 },
  },
  /** all of it runs again: how fast the great gear goes (slower than half a tooth a frame, or it seems to run back) */
  run: { from: 2, to: 6.4, s: 0.5 },
  /** a part strikes its place: the flash there, sparks; the last one's hoop */
  land: { burst: 0.42, bite: 0.34, sparks: 3, last: 1.3, hoop: 3.6, jolt: 1.1 },
  /** a glint runs over the parts */
  glint: { every: [0.5, 0.16] as Pair, s: 0.34, k: 1.5, turn: 1.6 },
  /** it comes in with its parts still apart; */
  enter: { quarter: 150, screw: 560 },
} as const;
