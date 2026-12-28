// Scene cues. Mixer and music controls load later with the engine (audioGraph.ts).
// Times in seconds unless marked otherwise. Gains are relative to the encoded bank.
export const soundLook = {
  /** Effect, gain, rate, minimum spacing in ms. Keep surface motion behind button attacks. */
  accents: {
    felt: ["felt", 0.8, 0.86, 85], draw: ["tap0", 0.53, 0.78, 180],
    lift: ["tap1", 0.36, 1.12, 120], fall: ["tap0", 0.27, 0.88, 120],
    page: ["tap2", 0.3, 1.22, 90], back: ["tap2", 0.3, 0.92, 90],
    wood: ["tooth", 0.65, 0.85, 60], clasp: ["brake", 0.68, 1, 85],
    curtain: ["leaves", 0.46, 1.12, 200], sign: ["frame", 0.74, 0.91, 140],
    debit: ["money", 0.68, 0.79, 150], price: ["stamp", 0.92, 1.09, 120], coin: ["money", 0.78, 1, 150],
    blade: ["tooth", 0.48, 1.28, 52], tally: ["count", 0.96, 1, 55],
    open: ["chest", 0.67, 1.08, 110], sparkle: ["facet", 0.66, 1, 90],
    light: ["line", 0.78, 1, 170], collect: ["take", 0.76, 1.08, 90],
    knock: ["brake", 0.32, 0.89, 260], settle: ["slam", 0.62, 1, 140],
  },
  sale: { pan: 0.42, pitch: 0.07 },
  slider: { low: 0.85, span: 0.5 },
  wheel: { thrown: 0.12 },
  /** The window of a prize. `slam`: how loud the last blow is, on the number, by the prize's rank; `late`: a window that came this much later
   *  has its sound told again; `again`: the music waits this long for the next spin before it comes up; `rises`: so long after the last
   *  blow the music answers it, under the paper and the lights; `stars`: a win of stars of the highest rank is as loud as it is big (from so
   *  many stars); `salvo`: the fireworks' heights; `tick`: the number runs up, not oftener than `every` s, `higher` by its end */
  win: { slam: [0.9, 1, 0.8, 1], late: 0.06, again: 2.5, stars: [[500, 1], [200, 0.85], [0, 0.75]], rises: 0.1, salvo: [1, 1.12, 0.92, 1.06], tick: { every: 0.065, level: 1.18, higher: 0.4 } },
} as const;
