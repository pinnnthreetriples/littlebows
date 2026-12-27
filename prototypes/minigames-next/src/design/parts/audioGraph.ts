// Only the lazy Web Audio module needs these controls. Keep them off the home loading path.
export const playback = {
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
  /** and one of which nothing more has come for this long is given up, ms */
  patience: 20000,
  /** a part of the effects nobody needs any more stays decoded so long (from one game to another and back), and so long once they have been
   *  turned off, ms */
  grace: 45000, keep: 3000,
  /** the phone's sound says it runs, but its clock has stood for this long: it is started anew, ms */
  stuck: 2500,
  /** how much higher or lower (a share) a sound that comes again and again is each time */
  vary: { tongue1: 0.035, tooth: 0.035, brake: 0.025, clutch: 0.035, frame: 0.025, tap: 0.03, press: 0.03, tap0: 0.04, tap1: 0.04, tap2: 0.04, stop: 0.02, slam: 0.02, hat: 0.04, gone: 0.04 },
  /** a sound stopped before its end goes out over this */
  out: 0.12,
  /** A bed of a turning wheel or drum is moved again only once it is further than this from where it goes: a share of it, and so much
   *  whatever it is (level: 0.1 dB; x, z: a degree round the head). Its speed is always exact: the loops must not drift */
  near: { level: [0.01, 0], rate: [0, 0], bright: [0.01, 0], x: [0, 0.02], y: [0, 0], z: [0, 0.02] },
  /** sounds at once at most */
  voices: 16,
  /** Leave room for a stop, award or error when pegs and counters are dense. */
  reserve: 3,
  detail: ["count", "glow", "soft0", "soft1", "soft2", "soft3", "velvet0", "velvet1", "velvet2", "velvet3", "card0", "card1", "tap", "tongue0", "tongue1", "tongue2", "tongue3", "tongue4", "tooth", "facet", "tap0", "tap1", "tap2"],
  retryMax: 30000,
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
    /** A tune is decoded piece by piece (tools/cut-sound.py), each `lead` s before it is heard; over `join` one gives way to the next, both
     *  playing the same music. `soon`: what is to start at once is asked for this much later */
    lead: 6, join: 0.01, soon: 0.01,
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
} as const;

export const mixer = {
  fatigue: { rest: 24, spins: 50, ease: 0.27, rapid: 0.16, pressure: 0.32, tick: 0.046 },
  priority: 4,
  critical: ["deny", "stop", "frame", "blast", "crown", "money", "award3", "award4"],
  bus: { ui: 0.95, mechanics: 0.91, ambience: 0.94, rewards: 0.81, cinema: 0.93, stingers: 1 },
  // A win clears a little room for the attack, then lets the scene back under the sustain.
  duck: { music: 0.76, mechanics: 0.48, ambience: 0.54, rewards: 0.78, down: 0.045, up: 0.24, hold: 0.64 },
  award: {
    stars: [10, 50, 100, 500], videos: 10, quick: 0.64, repeat: 1.35,
    lead: [0.075, 0.08, 0.105, 0.11, 0.115],
  },
  // Gears lag behind the ribbon. The case and bearing carry through the low end of the stop.
  reels: {
    air: 0.28, ribbon: 0.43, axle: 0.82, gear: 0.48, motor: 0.96,
    follow: { roll: 0.092, ribbon: 0.026, gear: 0.044, axle: 0.071, motor: 0.125, wind: 0.05 },
    coast: { roll: 0.21, ribbon: 0.085, gear: 0.13, axle: 0.24, motor: 0.34, wind: 0.3 },
    drag: 0.38, shift: 0.34, soften: 0.27,
    relief: 0.24,
    paperRate: 1.06, metalRate: 0.81, bearingRate: 0.7, caseRate: 0.88,
    low: 1400, edge: 3200, wide: 6100, side: 0.34, spinUp: 0.14,
  },
  wheel: { release: 0.037, inertia: 0.28, axle: 0.81, low: 0.56, lift: 0.62, dark: 950, open: 2150, return: 0.43, final: 0.76 },
} as const;
