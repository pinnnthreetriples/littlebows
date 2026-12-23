// The spin itself in «Барабаны» (games/reels/reel.ts, spinFx.ts, tenseFx.ts, fire.ts): the emerald's charge, the kick, the run, the four blows,
// the symbols that may make a line, the wait for the fourth reel. Units of the stage 1170 wide, cells for the way of a reel, times in s, turns in rad.
type Stops = readonly (readonly [number, string])[];

export const spinLook = {
  colors: { gold: 0xffb52e, ember: 0xff7a1e, white: 0xfff4d6, emerald: 0x7dffae, mint: 0xd2ffe0, night: 0x14043c },

  /** how a reel moves */
  reel: {
    /** it draws back, trembles as it is charged, and is thrown: the speed goes `surge` past its own and comes to it at `calm` a s */
    pull: 0.36, pullS: 0.13, holdS: 0.05, shiver: 0.014, shiverHz: 95, upS: 0.13, surge: 0.42, calm: 6.5,
    /** the symbols are pressed as it draws back, drawn out as it is thrown */
    crouch: 0.07,
    /** the brake: s to the blow, the share of its speed it strikes with; the spring it hangs on after it: rad/s, how soon it rings out, how long */
    brakeS: 0.17, strike: 0.5, spring: { w: 34, damp: 13, s: 0.36 },
    /** the smear: from this speed (cells a s) to that one the sharp picture gives way to the smeared one; how much it is drawn out by the end */
    smear: { from: 8, to: 19, stretch: 1.25, reach: 34, thin: 0.12 },
    /** the blow flattens the symbols on the same spring */
    dent: { x: 0.1, y: 0.15, w: 27, damp: 9.5 },
    /** the wait's last way: how long the reel creeps (s), the least way (cells), the speed it all but stops at; how far over its place it hangs, how hard it drops */
    creep: { s: 1.2, quick: 0.45, way: 5, v: 1.15, hang: 0.44, drop: 95, soft: 1 },
  },
  /** seconds between the starts of neighbours */
  gap: { normal: 0.09, quick: 0.03 },

  /** the press: light swells in the stone, a ring leaves it, a bolt goes from it to the foot of every reel and throws it */
  press: {
    core: { k: 3.4, a: 1, s: 0.42 }, star: { k: 1.7, from: 0.6, a: 0.6, s: 0.36, turn: 0.7 }, ring: { from: 0.9, to: 3.3, a: 0.9, s: 0.4 },
    bolt: { head: 1.5, tail: [0.62, 1.15], bow: 150, sparks: { n: 2, size: 0.45, v: 130, r: 14 } }, sparks: { n: 14, size: 0.6, v: 760, r: 40 },
  },
  /** the foot of the reels over the console's edge: [x of the stage, units under the console's top] */
  foot: [104, 44, 44, 104],
  /** light that runs up a gold hoop: its size, how long, its tail */
  rail: { w: 0.62, h: 3.4, s: 0.42, a: 1, heart: 0.42 },
  /** lines of speed: how many a reel, their size, how much quicker than the reel they fall */
  rush: { n: 7, w: 9, h: 340, wide: 2.1, v: 105, vary: 0.5, a: 0.8, gold: 1, from: 13, to: 26, edge: 30, up: 220 },
  /** a running drum is in the dusk, a standing one in the light */
  dusk: { a: 1, stops: [[0, "rgba(24,4,48,.96)"], [0.2, "rgba(50,12,92,.9)"], [0.5, "rgba(84,28,140,.8)"], [0.8, "rgba(50,12,92,.9)"], [1, "rgba(24,4,48,.96)"]] as Stops },
  rushStops: [[0, "rgba(255,255,255,0)"], [0.7, "rgba(255,255,255,.75)"], [0.92, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]] as Stops,

  /** a blow, one reel after another stronger: the gold that shoots up the paper, the flash along the foot, sparks and dust to the sides */
  blow: {
    power: [0.7, 0.8, 0.92, 1.25], quick: 0.6,
    wash: { h: 1700, a: 1, s: 0.55, from: 0.55, stops: [[0, "rgba(255,170,20,0)"], [0.45, "rgba(255,170,30,.28)"], [0.8, "rgba(255,160,20,.75)"], [1, "rgba(255,236,170,1)"]] as Stops },
    line: { w: 3.4, h: 0.8, heart: [3, 0.16], s: 0.38, a: 1 }, star: { k: 1.55, s: 0.3, a: 0.9, turn: 0.4 },
    streaks: { n: 10, arts: ["rl_fm_streak"], vMin: 900, vMax: 2300, sizeMin: 110, sizeMax: 290, lifeMin: 0.2, lifeMax: 0.42, fade: 6, g: 2600, drag: 2.2, align: true, spread: 0.75, side: 0.3 },
    dust: { n: 7, size: 150, sizeMax: 290, v: 520, up: 110, life: 0.7, fade: 1.8, drag: 3.4, grow: 0.9, a: 0.7, tint: 0xd8a45c },
    jolt: { y: 15, s: 0.05 }, lamps: { a: 0.95, s: 0.5 },
  },
  /** symbols that may make a line: gold behind them, rays that turn, a leap */
  hope: {
    most: 10, halo: 4.8, rays: 0.95, turn: 0.9, a: 0.95, dark: { w: 262, h: 1.06, halo: 0.62,
      up: [[0, "rgba(60,16,104,0)"], [0.16, "rgba(60,16,104,.92)"], [0.84, "rgba(60,16,104,.92)"], [1, "rgba(60,16,104,0)"]] as Stops,
      across: [[0, "rgba(28,4,56,1)"], [0.5, "rgba(104,40,170,1)"], [1, "rgba(28,4,56,1)"]] as Stops }, pair: 0.8, pairS: 0.95, rate: 9, inS: 0.12, outS: 0.28, breath: 0.09,
    leap: { at: 0.07, s: 0.46, up: 58, upMore: 30, k: 0.16, kMore: 0.08, squash: 0.12, down: 0.72, lag: 0.05 }, glint: { k: 1.1, s: 0.34 },
  },

  /** three alike stand and the last reel still runs */
  tense: {
    /** how dark the other reels go; how soon */
    others: 1, hurry: 2.1, dimS: 0.3, spotS: 0.35, lead: { s: 0.5, quick: 0.16 }, veil: { a: 0.44, inS: 0.28, outS: 0.3 },
    /** the gold frame of the video's window cut to the reel: its bar, how far it stands from the edges, how it slams on; cuts of the drawing, px of 668x892 */
    frame: {
      k: 0.36, x: [872, 1147], top: 10, foot: 176, from: 1.35, inS: 0.2, art: [668, 892], unit: 1.5,
      side: [10, 283, 88, 433], corner: [0, 170, 112, 116], low: [0, 716, 112, 116], cx: 53, cy: 46, rows: 9, lamps: 5, hid: 120, out: 1.3, outY: 1.07, outS: 0.32,
    },
    /** the fire on it: how far the flames reach (units), how quickly they climb, how it swells to the end; at its lighting, at the blow */
    fire: { pad: 150, inner: 130, reach: 66, more: 62, climb: 1.5, faster: 1.6, inS: 0.16, flare: 1.1, flareS: 0.35, tick: 0.35, tickS: 0.22, winS: 0.5, winK: 2, missS: 0.7, pulse: 0.0052, run: 9, bolt: 7 },
    /** the eye comes nearer: the point that stays, how much, by the end; a tick of the reel; the push at a win; how it goes back */
    camera: { x: 1170, k: 0.075, tick: 0.004, win: 0.035, rate: 5, back: 11 },
    sparks: { every: 0.045, size: 0.42, sizeMax: 0.95, v: 260, vMax: 720, life: 0.9, sway: 60, drag: 0.7 },
    lamps: { hz: 7, faster: 13, waves: 3, a: 0.95 }, pulse: 0.075, beat: { from: 2.2, to: 5.5 }, tail: 1.6,
    /** the blow that ends it well: a burst, two rings, light over the field, sparks, coins */
    win: { flash: 0.32, flashS: 0.32, burst: [0.7, 4.2], burstS: 0.62, turn: 0.7, ring: [0.3, 4.4], ringS: 0.62, lag: 0.1, jolt: 20, streaks: 30, coins: 22,
      hoop: { r: 220, stops: [[0, "rgba(255,150,30,0)"], [0.55, "rgba(255,130,20,.05)"], [0.8, "rgba(255,160,40,.4)"], [0.9, "rgba(255,240,190,.95)"], [0.94, "rgba(255,190,80,.5)"], [1, "rgba(255,120,20,0)"]] as Stops },
      streak: { arts: ["rl_fm_streak"], vMin: 1100, vMax: 2800, sizeMin: 170, sizeMax: 420, lifeMin: 0.28, lifeMax: 0.55, fade: 5, g: 600, drag: 2.6, align: true },
      coin: { arts: ["fx_coin", "rl_star"], vMin: 1100, vMax: 3000, sizeMin: 64, sizeMax: 130, lifeMin: 0.6, lifeMax: 1, fade: 5, g: 4600, drag: 0.6, aMin: -2.9, aMax: -0.9 } },
  },
} as const;
