// The look of «Лови шестерёнки» (games/reels/catch.ts, games/reels/gears/): the clockwork bursts out of the emerald, eight jewelled gears fly
// about, a fuse burns round a great ring, each catch is a blow, the sum of the percents stands in light. And the plates and the glove of
// «Завод» (wind.ts, windFx.ts). Units of the stage 1170 wide, times in s, turns in rad.
type Stops = readonly (readonly [number, string])[];
type Pair = readonly [number, number];

export const gearsLook = {
  colors: { gold: 0xffb43c, warm: 0xffd98a, white: 0xffffff, ember: 0xff8a2a, night: 0x1c0440, lilac: 0xc79bff },
  few: 0.01,
  /** when a gear leaves the emerald, s from the start: in three volleys */
  out: [0, 0.09, 0.18, 0.5, 0.6, 0.7, 1.1, 1.2],
  /** where it is thrown first: how far from the middle (-1 to 1), how high (0 the ground, 1 the roof), its gait */
  lanes: [[-0.62, 0.86, 0], [0.1, 0.97, 1], [0.78, 0.76, 0], [-0.9, 0.5, 2], [0.42, 0.62, 1], [-0.28, 0.66, 2], [0.92, 0.42, 3], [-0.66, 0.36, 3]] as readonly (readonly [number, number, number])[],
  /** how the gears fly (units a second): each its own gait, light ones hang long, heavy ones spring; how near an edge they turn */
  run: {
    wall: 135, vary: 0.12, turnBack: 0.9, settle: 1.1, roofK: 0.25, rise: 1450, most: 900,
    lob: { g: 1500, v: 330, high: [620, 1050] as Pair }, toss: { g: 2100, v: 400, high: [520, 900] as Pair },
    skip: { g: 2500, v: 520, high: [300, 520] as Pair }, float: { g: 1000, v: 380, high: [420, 760] as Pair },
    /** two that come nearer than `apart` push each other away; under `core` they cannot get */
    apart: 370, push: 6200, core: 250, coreK: 9, young: 0.35,
  },
  /** a gear: the pictures, its size (the near ones are bigger), how it sways about an axis that turns, how thick it is */
  gear: {
    art: ["rl_ct_gear0", "rl_ct_gear1"] as const, royalEvery: 4, far: 0.86, near: 1.16, grow: { from: 0.2, s: 0.32, over: 1.9 }, touch: 215,
    tilt: 0.8, tiltHz: [2.1, 3.1] as Pair, axisHz: 0.45, spin: 1.7, flips: 1, flipS: 0.85, flat: 0.16,
    rim: { n: 4, depth: 34, tint: 0x9a4a08, dark: 0x5a2204 },
    halo: { k: 3.9, a: 0.62, amp: 0.2, hz: 7, tints: [0xffa52c, 0xb46bff] },
    gleam: { at: 0.3, w: 0.16, a: 0.75 },
    tail: { ax: 0.93, k: 0.95, wide: 2.3, from: 420, full: 1300, a: 0.85 },
    /** «tap me»: a swell and a ring that runs out of it, one after another */
    call: { every: 0.95, s: 0.62, from: 0.55, to: 1.22, a: 0.75, swell: 0.07 },
    born: { streaks: 7, flash: 0.75 }, bounce: { streaks: 4 },
  },
  /** the dark over the reels; the ring with its fuse; the numbers in it */
  night: { a: 0.7, inS: 0.38, outS: 0.32 },
  ring: {
    art: "rl_ct_ring", d: 1010, y: 0.5, from: 0.35, inS: 0.55, over: 1.3, turnIn: -1.6, turn: 0.1, hot: 0.55, tint: 0xa58ad0, bright: 0xffffff, a: 0.78,
    lights: { n: 40, r: 0.432, k: 0.5, a: 0.9, off: 0.08, blow: 5, waveHz: 6, step: 0.5, hotK: 0.75 },
    head: { k: 0.46, beat: 0.18, hz: 23, glow: 2.4, every: 0.045 }, end: { s: 0.4 },
    count: { k: 1.55, from: 2.1, inS: 0.2, a: 0.62, rest: 0.16, fadeS: 0.75, tint: 0xc9a2ff, hot: 0xffffff },
  },
  fuse: { arts: ["rl_glow", "rl_fm_streak"], vMin: 120, vMax: 620, sizeMin: 34, sizeMax: 110, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 700, drag: 1.5, align: true },
  /** the last second: everything runs quicker, an amber light comes in from the edges, the eye comes nearer */
  hot: { at: 2, pace: 1.38, edge: { a: 0.85, beat: 0.35, hz: 12, from: 0.55, to: 1.35, stops: [[0, "rgba(255,140,30,0)"], [1, "rgba(255,150,40,.42)"]] as Stops } },
  camera: { run: 0.035, hot: 0.03, punch: 0.035, damp: 6, ease: 7 },

  /** the way in: light is drawn into the emerald, the plate slams, flies to the arch, the emerald bursts */
  start: { charge: { n: 5, r: 620, near: 0.5, life: 0.34, size: 150, sizeMax: 290, fade: 6 }, turn: 9, shiver: 5, shiverHz: 60, flash: 2.6, streaks: 26, coins: 14, small: 10, shake: 16, spread: 1.25 },
  plate: {
    art: "rl_bw_plate", ay: 0.526, y: 0.47, w: 830, titleY: -42, ruleY: 62, k: 1,
    hitAt: 0.34, fallS: 0.2, from: 2.5, turn: -0.09, squash: 0.09, damp: 9, hz: 24, streaks: 18, flash: 1.5,
    leaveAt: 0.92, backS: 0.12, back: 0.06, flyS: 0.26, end: 0.08, spin: 0.35,
    cogs: { x: 455, y: -88, k: 1.05, spin: 1.5, far: 0.8 },
  },
  /** a caught one: it swells white, bursts, its light flies to the counter */
  take: {
    swellS: 0.07, swell: 1.3, flash: [0.95, 1.7] as Pair, hoop: [1.5, 2.9] as Pair, streaks: [9, 22] as Pair, coins: [4, 12] as Pair, small: [4, 9] as Pair, wave: [0.35, 0.9] as Pair, lamps: [0.35, 1] as Pair,
    comet: { wait: 0.04, s: 0.44, side: 330, down: 160, pow: 1.7, head: 0.42, headEnd: 0.24, long: 1.25, wide: 2.6, spark: 0.022 },
    land: { flash: 0.95, streaks: 9, coins: 3, k: 0.7 },
  },
  /** «+5 %» that leaps up from it: the later the bigger */
  score: { gap: -34, plus: 0.8, pct: 0.78, k: [0.6, 0.86] as Pair, from: 0.2, inS: 0.2, over: 2.6, up: 90, rise: 150, s: 0.95, fade: 0.25, edge: 235, tilt: 0.09, roof: 190 },
  comet: { arts: ["rl_glow"], vMin: 0, vMax: 90, sizeMin: 60, sizeMax: 130, lifeMin: 0.16, lifeMax: 0.3, fade: 4, g: 0, drag: 0 },
  streak: { arts: ["rl_fm_streak"], vMin: 700, vMax: 2300, sizeMin: 120, sizeMax: 330, lifeMin: 0.2, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3, align: true },
  coin: { v: 520, vMax: 1500, g: 2400, drag: 0.5, flip: 7, flipMax: 16, size: 48, sizeMax: 100, life: 1.25, fade: 4 },
  small: { arts: ["rl_gear_g", "rl_star", "rl_gear_c"], v: 520, vMax: 1500, g: 2600, drag: 0.6, spin: 14, size: 40, sizeMax: 84, life: 0.95, fade: 4 },
  /** a blow: the burst, the hoop, the soft light under them */
  blow: { n: 6, s: 0.5, turn: 0.7, from: 0.35, hoopS: 0.46, hoopFrom: 0.3, hoopA: 0.95, glow: 4.6, glowA: 0.85 },
  wave: { push: 58, turn: 0.0028, speed: 2600, hz: 15, damp: 5.6, s: 1.1 },

  /** the end. Caught: the sum strikes tick by tick on the plate, rays behind it; then all of it dives into the emerald */
  fall: { hopS: 0.16, hop: 60, g: 5200, vx: 150, fadeY: 260 },
  last: {
    at: 0.42, all: 0.5, stay: 1.75, allStay: 2.05, awayS: 0.42, y: 0.46, from: 1.9, inS: 0.2,
    digits: { y: -10, k: 0.86, step: 160, plus: 160, pct: 215, tick: 0.075, wait: 0.16, punch: 0.16, punchS: 0.22, land: 0.42, landS: 0.4, lit: 0.9 },
    ribbon: { art: "rl_sc_btn2", y: 232, k: 0.92, w: 850, line1: -28, line2: 34, at: 0.3, s: 0.32, from: 0.3, over: 1.6 },
    rays: { k: 2.5, a: 0.8, turn: 0.28, inS: 0.3 }, glow: { k: 11, a: 0.6 }, burst: { k: 1.7, a: 0.7, turn: 0.4 },
    crown: { y: -262, k: 0.95, from: -760, at: 0.34, s: 0.24, ring: 0.1, ringHz: 26, ringDamp: 8 },
    streaks: 28, coins: 20, rain: { every: 0.05, n: 1.4 }, dive: { back: 0.1, spin: 0.5, end: 0.06 }, gem: { flash: 1.7, streaks: 16, turn: 6 },
  },
  /** nobody caught any: a small plate that sinks a little with a sigh, the last gear rolls away along the console */
  sigh: { at: 0.16, stay: 1.05, art: "rl_sc_btn2", k: 0.8, w: 700, y: 0.5, drop: 34, inS: 0.3, outS: 0.24, roll: { s: 1.15, y: -118, bow: 74, k: 0.7 } },

  /** «Завод»: its words on violet enamel, the glove, what a tap does (windFx.ts) */
  wind: {
    art: "rl_sc_btn2",
    /** a plate: how big, how far from the middle of the field it stands (a share of its height), the room for the word */
    plates: { hint: { k: 0.56, y: 0.27, w: 480 }, more: { k: 0.4, y: 0.3, w: 300 }, go: { k: 0.44, y: 0.3, w: 340 }, peak: { k: 1, y: -0.04, w: 830 }, lasts: { k: 0.8, y: 0.17, w: 720 } },
  },
} as const;
