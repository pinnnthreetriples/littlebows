// The look of the rush of «Тапай, заводи» (games/reels/windRush.ts, pace.ts; the streams in reel.ts and spinFx.ts, the lamps in lamps.ts): everything behind the antique watch speeds up with its hands. Units of the
// stage 1170 wide, times in s; `pace`: how fast the hands run, 0..1.
type Pair = readonly [number, number];

export const rushLook = {
  /** Cells a second the reels run at by the taps that have wound them (0..12). Each step is one tenth faster than the last one; the 3rd and the 8th are a change of gear. Before the first tap the watch
   *  holds the time back: the streams go slowly enough for the first touch to be seen */
  ladder: [13, 14.6, 16.2, 21, 23, 25.2, 27.6, 30.2, 38, 41.5, 45, 49, 56] as readonly number[],
  /** a tap throws them so much past their new speed, a stage farther; how soon they settle on it, how soon they lose speed */
  surge: { tap: 0.42, stage: 0.75, settle: 8, lose: 5 },
  /** the pace of a spin nobody winds, of a row that is wound already, of the storm; how soon it is lost, how soon the time stops with the twelfth tap and runs again */
  pace: { plain: 0.35, wound: 0.55, storm: 1, fall: 9, stop: 26, go: 30 },

  /** Gold that falls past with the streams: motes that drift at first, long threads at last. `v`: units a s; `open`: s of its way that one thread is long, never shorter than `least`; `lanes`: [x, how far to either side,
   *  how bright], the outermost first (they come first as it speeds up), the one behind the watch the weakest */
  thread: {
    n: 38, few: 0.42, v: [1100, 14500] as Pair, vary: 0.45, open: 0.095, least: 40, most: 1500, wide: [0.12, 0.5] as Pair, /** one is so much thicker or thinner than another */ thick: 0.4, a: [0.45, 1] as Pair, up: 0.14, /** a short one is a round glint: at most so wide for a unit of its length */ round: 0.0045,
    lanes: [[14, 20, 1], [1156, 20, 1], [66, 40, 0.8], [1104, 40, 0.8], [291, 16, 0.85], [876, 16, 0.85], [150, 60, 0.55], [1020, 60, 0.55], [586, 200, 0.4]] as readonly (readonly [number, number, number])[],
    tints: [0xffe2a0, 0xffc04a, 0xfff3d2, 0xffb03a, 0xff7a4a, 0xffd070], inS: 0.12, outS: 0.16,
  },
  /** a tap throws a soft swell of light down the streams, from the arch to the ruby: its size; s of its way and its light [the first tap, the last one]; a stage */
  swell: { n: 3, w: 2100, h: 900, s: [0.3, 0.16] as Pair, a: [0.16, 0.42] as Pair, stage: 0.7, tint: 0xffb03a },
  /** and for a moment the threads run so much faster (a tap, a stage); how soon that is over */
  shift: { tap: 0.16, stage: 0.5, rate: 6 },

  /** The streams: how long their smear is at the speed `at` it was painted for and how that grows, its shortest and longest; how much of the ramp is gone as it covers the symbols. While they run no symbol is ever read, however slowly they go */
  smear: { at: 25, bend: 0.62, least: 0.68, most: 1.42, ramp: [0.3, 0.58] as Pair, /** their dye with all the pace: warm, so that the blue in it is not neon */ hot: 0xffeccb, /** the pace takes so much of the calm off them; on the two behind the watch it takes less */ free: 0.95, inner: 0.45, /** and so much of the dark at the arch and the console */ dusk: 0.4 },
  /** light that climbs the bars: s from one to the next */
  climb: [0.95, 0.17] as Pair,
  /** the lamps that chase round: lamps a s; the lit ones swell so much */
  lamps: { v: [7, 40] as Pair, grow: 0.4 },
} as const;
