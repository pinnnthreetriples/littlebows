// The look of the antique pocket watch of «Тапай, заводи» (games/reels/windWatch.ts, windHands.ts): where its parts stand, how it comes, how a tap presses it straight in, how fast its hands run and
// what their speed looks like. Units of the stage 1170 wide, times in s, turns in rad, speeds in rounds a second. New pictures of it: their sizes in reels.ts, `parts`, `window` and `train` here.
type Pair = readonly [number, number];

export const watchLook = {
  /** across; so many numerals: each tap that counts lights one; how far from the middle they stand */
  ring: 733, numerals: 12, numeralR: 214,
  /** where the pivot of a picture lies in it (shares of its height; across it is always its middle) */
  parts: { case: 1316.4 / 2129, chain: 548 / 554, minute: 256.9 / 287, hour: 176.9 / 207, second: 262 / 351 },
  /** the crown with its ruby over the neck of the case, how far a tap pushes it in */
  crown: { x: 2.8, y: -483.6, push: 26 },
  /** the bow, where the chain holds it; the chain comes down out of the arch as the watch comes up: by so much, so late, and goes up again */
  bow: -560, chain: { drop: 560, from: 0.3 },
  /** the open middle; how it glows from within, at rest and at full speed */
  window: { x: 0, y: 0, r: 138, glow: 2.8, a: [0.1, 0.34] as Pair, tint: 0xff7a18 },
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
  /** a tap presses it straight in, never aside: by so much of its size (unwound, wound); its spring; the light that runs over the glass under it */
  press: [0.05, 0.08] as Pair, spring: { stiff: 1500, damp: 26 }, tap: { a: [0.22, 0.34] as Pair, s: 0.13, k: 6.4, tint: 0xffa040 },
  hands: {
    /** rounds a second of the minute hand after so many taps: every tap is seen to be quicker than the one before */
    ladder: [0.25, 0.6, 1, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5, 6.5, 7.5, 8.3, 9] as readonly number[], top: 8.3, storm: 12, /** how soon it runs so: wound, in the storm, going back into the stone */ rate: 16, stormRate: 18, stop: 16,
    /** what a tap throws on: rounds a second, soon spent (a third of a round within a tenth of a second); how much of it all that runs with the watch feels */ kick: 8.2, damp: 23, felt: 0.22,
    /** the hour hand is so many times slower, the second hand so many times quicker */ hour: 4, second: 2.3,
    /** unwound they tick: so many ticks a round; from here to there the ticks run together; how short a tick is */ ticks: 12, tickTo: [0.35, 0.9] as Pair, tick: 0.3,
    /** wound to the top they snap to the twelve */ breathS: 0.09,
  },
  /** what the speed of the hands looks like (from .. to, rounds a second): the hand itself thins out; what it has swept in this frame; the golden fan behind it, its three widths; the disc, how it shimmers */
  blur: { from: 0.7, to: 3.4, hand: 0.62, ghost: 0.5, ghosts: 2 },
  fan: { from: 0.5, on: 1.2, wide: 4.6, a: [0.72, 1] as Pair, tints: [0xffa41c, 0xfa9a18, 0xf89410], turn: -Math.PI / 2 },
  disc: { from: 3.2, to: 8.3, a: 0.6, tints: [0xc04a04, 0xffbe3c], turns: [0.31, -0.23] as Pair },
  /** the fan of the hour hand (how big), and of the second hand; quicker than `ring` it is one ring of light */
  small: { hour: { k: 0.72, a: 0.5, tint: 0xff9a30 }, second: { k: 1.1, a: 0.5, tint: 0xff5a3c }, ring: { from: 7, to: 14, k: 1.52, a: 0.5, tint: 0xffa04a } },
  /** the light on the blue enamel that sweeps after the hands; the gleams that run round the polished rim */
  sheen: { k: 1.16, a: [0.34, 0] as Pair, tint: 0x3f74ff, lag: -0.5 }, rim: { a: [0.35, 1] as Pair, tint: 0xfff0c4, slow: 0.5 },
  /** a numeral that a tap lights: after the light has flown to it, thrown out of the enamel; how soon it goes dark again; it answers the hand that passes; the last ones (from `hot` on) burn */
  lit: { late: 0.09, s: 0.24, from: 1.9, flash: 2.1, bright: 0.55, outS: 0.16, pass: 0.12, hot: 9, glow: 1.5, a: 0.75, tint: 0xff5a24, hz: 5 },
  /** gold dust off the end of the minute hand, along its turn: a tap; all the time, s between two at rest and at full speed; it is thrown as fast as the hand runs */
  dust: { r: 268, tap: [5, 12] as Pair, every: [0.2, 0.014] as Pair, v: [420, 1500] as Pair, out: 0.42, size: [18, 50] as Pair, streak: [70, 190] as Pair, life: [0.25, 0.6] as Pair, fade: 3, drag: 2.2, g: 520, tints: [0xffc04a, 0xffe2a0, 0xffa030] },
} as const;
