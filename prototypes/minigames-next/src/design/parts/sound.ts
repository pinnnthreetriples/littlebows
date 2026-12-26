// How the game sounds: levels, the music's changes, the wheel's wind and clicks (src/audio/ plays it by these; the files themselves
// are cut and levelled by tools/build-sound.py). Times in seconds, levels as gain (1: as the file is).
export const soundLook = {
  /** a sound is heard this much after it is asked for when the browser does not say (its own number is taken up to `most`: wireless
   *  headphones); what is known ahead is asked for that much earlier */
  latency: { unknown: 0.05, most: 0.25 },
  /** no click at a sound's cut start or end */
  edge: 0.004,
  /** what is asked for now has its blow this much later: started right on it, the rise from nothing would eat it */
  head: 0.008,
  /** the first touch wakes the sound up: what it asked for is still played if that took no more than this, ms */
  wakes: 300,
  /** a file that did not come is asked for again after this, then after twice as long, and so on, ms */
  again: 2000,
  /** how much higher or lower (a share) a sound that comes again and again is each time */
  vary: { tongue1: 0.035, tooth: 0.035, brake: 0.025, clutch: 0.035, frame: 0.025, tap: 0.03, press: 0.03, tap0: 0.04, tap1: 0.04, tap2: 0.04, stop: 0.02, slam: 0.02, hat: 0.04, gone: 0.04 },
  /** a sound stopped before its end goes out over this */
  out: 0.12,
  /** sounds at once at most */
  voices: 16,
  /** Leave room for a stop, award or error when pegs and counters are dense. */
  reserve: 3,
  detail: ["count", "glow", "soft0", "velvet0", "card0", "tap", "tongue0", "tongue1", "tongue2", "tongue3", "tongue4", "tooth", "facet", "tap0", "tap1", "tap2"],
  retryMax: 30000,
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
  /** only for what is too loud together: a limiter that works all the time makes the small as loud as the big. `looks`: it holds
   *  everything back so long, to look ahead (the Web Audio standard's own number) */
  limiter: { threshold: -3, knee: 2, ratio: 20, attack: 0.002, release: 0.12, looks: 0.006 },
  /** a peak over `from` is rounded off, none goes over `to` (1: the phone's full scale) */
  peaks: { from: 0.6, to: 0.82 },
  /** Codec overshoot reaches +0.9 dBTP on isolated bursts. Leave room before the shared limiter. */
  effects: 0.82,
  /** Even a decoded silent boundary can have a few samples of pre-echo. */
  boundary: 0.0006,
  music: {
    level: 0.85,
    /** the first tune, and one that came late, comes in over `first`. Every tune comes to a rest of its own about `over` s before its end
     *  (tools/build-sound.py): the next one comes in there, over `change`, under the last chord. It is read `readAhead` s before its
     *  moment and given to the phone `sure` s before it */
    first: 2.5, change: 1.1, over: 2.25, readAhead: 18, sure: 3,
    /** Integrated level of Magic Escape Room is -15 LUFS, the others -20. */
    magicGain: 10 ** (-5 / 20),
    /** Seconds after the incoming cue before damping the previous tail, then its time constant.
     *  Maestro already falls away very quickly. Carnivale holds almost to the cut. */
    tail: { normal: 0.85, held: 0.38, fall: 0.72 },
    /** If the next file is still unavailable, reuse the current buffer before its tail runs out. */
    fallback: 1.1,
    /** how loud it stays under what happens over it, and how fast it goes there. It steps back and never goes: over the game's sounds a
     *  third of it (-10 dB) is already heard as no music at all, and a quick step as a fault */
    under: { rest: 1, room: 0.75, spin: 0.7, bed: 0.75, still: 0.5, show: 0.5, win: 1 },
    move: { rest: 0.9, room: 0.9, spin: 0.5, bed: 0.8, still: 0.3, show: 0.3, win: 0.5 },
  },
  /** the page is left and come back to: all the sound goes and comes over these, s */
  sleep: 0.15, wake: 0.5,
  wheel: {
    /** the speed (rad/s) taken as full */
    full: 26,
    /** a click for each peg that meets the pointer: quieter the faster they come; looked for this far ahead of what is heard */
    peg: { slow: 0.98, fast: 0.235, ahead: 0.07, sweep: 0.28, jump: 12 },
    /** thrown by the finger: it flies up at once, its blow so much later */
    thrown: 0.12,
    /** the wheel runs out, slower than `below` (rad/s): every next click is heavier and a little lower, down to these at the stop */
    last: { below: 5, level: 1.26, rate: 0.82 },
    /** stopped on a border, the pointer trembles there before it falls to one side: it clicks with it, from `first` s after the stop, quiet
     *  and each a little louder; known `ahead` s before */
    near: { first: 0.03, clicks: 5, level: 0.35, louder: 0.06, rate: 1.12, ahead: 0.05 },
    /** the music steps back this long before the prize lights up (the wind has died down with the wheel) */
    still: 0.8,
    /** the wind flies round the head: louder, brighter and faster with the wheel. `turns` a second: by the meter, not by the speed (the
     *  speed stops growing after the fifth tap), so every tap is heard; `near`: how much louder it is in front */
    wind: { level: 0.9, power: 0.8, rate: [0.8, 1.5], bright: [500, 9000], turns: [0.5, 2.4], turbo: 3.2, near: 0.5, radius: 1.1, ear: 0.25,
      /** it steps back for a tap and comes again `over` so many seconds; for the turbo further, until `held` s after its blow */
      back: { tap: 0.5, turbo: 0.85, over: 0.09, held: 0.3 },
      /** the wind makes room where the clicks sound */
      dip: { hz: 950, q: 0.7, db: -7 } },
    /** a tap: higher as the meter fills, from side to side */
    tap: { rate: [1, 1.35], level: [0.75, 1], hot: 1, side: 0.55 },
  },
  /** The window of a prize. `slam`: how loud the last blow is, on the number, by the prize's rank; `late`: a window that came this much later
   *  has its sound told again; `again`: the music waits this long for the next spin before it comes up; `rises`: so long after the last
   *  blow the music answers it, under the paper and the lights; `stars`: a win of stars of the highest rank is as loud as it is big (from so
   *  many stars); `salvo`: the fireworks' heights; `tick`: the number runs up, not oftener than `every` s, `higher` by its end */
  win: { slam: [0.9, 1, 0.8, 1], late: 0.06, again: 2.5, stars: [[500, 1], [200, 0.85], [0, 0.75]], rises: 0.1, salvo: [1, 1.12, 0.92, 1.06], tick: { every: 0.065, level: 1.18, higher: 0.4 } },
} as const;
