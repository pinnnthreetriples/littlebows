// The look of the antique pocket watch of «Тапай, заводи» (games/reels/windWatch.ts, windHands.ts): where its parts stand, how it comes, how a tap presses it straight in, how fast its hands run and
// what their speed looks like. Units of the stage 1170 wide, times in s, turns in rad, speeds in rounds a second. New pictures of it: their sizes in reels.ts, `parts`, `window` and `train` here.
type Pair = readonly [number, number];

export const watchLook = {
  /** across; so many numerals: each tap that counts lights one; how far from the middle they stand */
  ring: 733, numerals: 12, numeralR: 201.6,
  /** where the pivot of a picture lies in it (shares of its height; across it is always its middle) */
  parts: { case: 1320.1 / 2136, chain: 548 / 554, minute: 256.8 / 287, hour: 176.9 / 206 },
  /** the crown with its ruby over the neck of the case, how far a tap pushes it in */
  crown: { x: 0, y: -481.3, push: 26 },
  /** the bow, where the chain holds it; the chain comes down out of the arch as the watch comes up: by so much, so late, and goes up again */
  bow: -568, chain: { drop: 560, from: 0.3 },
  /** the open middle; how it glows from within, at rest and at full speed */
  window: { x: 0, y: 0, r: 141, /** and the round of the case that holds the dial */ hole: 269.6, glow: 2.8, a: [0.1, 0.34] as Pair, tint: 0xff7a18 },
  /** the movement: the gears' places, their teeth, how big a tooth is (its module), how many rounds of the minute hand one of the first gear takes; the wheel that swings (hz and rad, at rest and at full speed); the spring, which is
   *  drawn together and turned as it is wound */
  train: {
    at: [[-62, 46], [54.7, -8.4], [76.4, -89.6]] as readonly Pair[], teeth: [28, 18, 12], module: 5.6, slow: 9,
    balance: { x: -50, y: -88, hz: [1.5, 8] as Pair, swing: [2.6, 1.5] as Pair }, spring: { k: [1, 0.7] as Pair, turn: 9, rate: 9 },
  },
  /** it is thrown up out of the stone, faster and faster, and strikes its place: how long it is drawn out on its way, the light behind it, the ring of light; it goes back into the stone: its hands run down
   *  and its numerals go out one by one first */
  from: 0.16, inS: 0.24, rise: 1.7, slam: 4, long: 0.2, land: { burst: 0.9, hoop: 4.6, quick: 3, soft: 0.5 }, trail: { long: 1.2, wide: 3.6, a: 1, back: 330, tint: 0xffa838 },
  outS: 0.37, downS: 0.15, away: 0.14, lift: 0.07,
  /** a tap presses it straight in, never aside: by so much of its size (unwound, wound); its spring; the light it strikes */
  press: [0.075, 0.12] as Pair, spring: { stiff: 1500, damp: 20 }, /** it runs round the rim, not over the dial: the hand is to be seen */ tap: { a: 1, s: 0.3 },
  /** One hand leads: the great ruby one. Every tap leaves it faster than it was, and it keeps that speed; the golden trail behind it is as long as it is fast. The hour hand follows it as in any clock, so that
   *  the eye has something to hold on to when the great one is a wheel of light */
  hands: {
    /** rounds a second of the great hand after so many taps: the first ones are the greatest steps, for they are seen best */
    ladder: [0.22, 0.5, 0.78, 1.1, 1.42, 1.76, 2.14, 2.58, 3.15, 3.7, 4.3, 4.95, 5.7] as readonly number[], storm: 13, /** how soon it runs so: wound, in the storm, going back into the stone */ rate: 11, stormRate: 18, stop: 16,
    /** a tap throws it past its new speed: by so much of it and so much more; how soon it has come to it: never to less than it ran before the tap */ kick: { share: 0.5, more: 0.5 }, damp: 7,
    /** the hour hand is so many times slower */ hour: 12,
    /** unwound it ticks: so many ticks a round; from here to there the ticks run together; how short a tick is */ ticks: 12, tickTo: [0.26, 0.48] as Pair, tick: 0.3,
    /** wound to the top they snap to the twelve */ breathS: 0.09,
  },
  /** what the hand has swept in this frame (from .. to, rounds a second): it thins out so little that it is always seen */
  blur: { from: 1.6, to: 5, hand: 0.86, ghost: 0.42, ghosts: 2 },
  /** the trail behind it, a sector of the golden fan: how long (rad) unwound and wound, how bright; from where to where on the dial; in the storm it is a whole disc that shimmers */
  sweep: { long: [0.24, 5.7] as Pair, a: [0.8, 1] as Pair, r: [96, 243] as Pair, turn: 5.85, segs: 40, rate: 14 },
  disc: { from: 6, to: 11, a: 0.6, tints: [0xc04a04, 0xffbe3c], turns: [0.31, -0.23] as Pair },
  /** the light on the blue enamel that sweeps after the hands; the gleams that run round the polished rim */
  sheen: { k: 1.16, a: [0.34, 0] as Pair, tint: 0x3f74ff, lag: -0.5 }, rim: { a: [0.35, 1] as Pair, tint: 0xfff0c4, slow: 0.5 },
  /** a numeral that a tap lights: after the light has flown to it, thrown out of the enamel; how soon it goes dark again; it answers the hand that passes; the last ones (from `hot` on) burn */
  lit: { late: 0.09, s: 0.24, from: 1.9, flash: 1.5, bright: 0.4, outS: 0.16, pass: 0.12, hot: 9, glow: 1.5, a: 0.75, tint: 0xff5a24, hz: 5 },
  /** gold dust off the end of the minute hand, along its turn: a tap; all the time, s between two at rest and at full speed; it is thrown as fast as the hand runs */
  dust: { r: 268, tap: [5, 12] as Pair, every: [0.2, 0.014] as Pair, v: [420, 1500] as Pair, out: 0.42, size: [18, 50] as Pair, streak: [70, 190] as Pair, life: [0.25, 0.6] as Pair, fade: 3, drag: 2.2, g: 520, tints: [0xffc04a, 0xffe2a0, 0xffa030] },
} as const;
