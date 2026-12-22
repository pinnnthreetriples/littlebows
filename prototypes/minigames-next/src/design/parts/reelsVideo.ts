// The show of a won video in «Барабаны» (games/reels/video/), small, at its place on the reels: the clapper that turns over into a little
// window with an old film, the six seconds, the three ways out. Units of the stage 1170 wide, times in s, turns in rad, shares of the window 0..1.
// The window, its film and the dial are laid out big (gate.w) and shown `place.k` of that.
type Stops = readonly (readonly [number, string])[];

export const videoLook = {
  /** the eye's distance from the picture's plane; s to choose; from how many s left it grows hot; how much quicker a tap makes the way in */
  eye: 2400, think: 6, hot: 3.5, quick: 2.2,
  colors: { keep: 0x2f8dff, sell: 0xff2f55, blue: 0x4fb4ff, ice: 0xbfe6ff, gold: 0xffd27a, white: 0xffffff },
  /** how big the window is shown; how much room it takes over its middle (with the dial) and under it */
  place: { k: 0.45, over: 330, under: 230 },
  /** the reels go dark only a little; darker as the time runs out */
  veil: { color: 0x020824, a: 0.34, s: 0.4, hot: 0.5 },
  edge: { from: 0.6, to: 1.3, stops: [[0, "rgba(255,24,48,0)"], [1, "rgba(255,24,48,.5)"]] as Stops },
  back: { a: 0.8, k: 17, rays: { r: 620, a: 0.45, turn: 0.22 } },
  /** a blow: the flash over the field, the flare, the rings, how the reels jump */
  blow: { flash: { a: 0.4, s: 0.26 }, flare: { from: 0.5, to: 2.6, s: 0.46, turn: 0.5 }, hoop: { from: 0.3, to: 4.8, s: 0.5, lag: 0.12, a: 0.95 }, shake: { y: 34, s: 0.5 } },
  dust: { arts: ["rl_vs_flare", "rl_star", "rl_vs_flare", "rl_gear_g"], tints: [0xbfe6ff, 0xffffff, 0x7fc4ff, 0xffffff], v: 1150, up: 380, g: 560, drag: 1.7, flip: 5, flipMax: 13, sway: 60, size: 26, sizeMax: 60, life: 2.1, fade: 2 },
  /** the arch's counter */
  counter: { x: 583, y: 280, sparks: { n: 24, size: 0.8, v: 620, r: 110 }, shake: { y: 14, s: 0.3 } },

  /** the clappers of the line fly into the middle one, it lifts its arm, snaps it (`at`) */
  clap: {
    most: 4, k0: 0.464, k: 0.6, fly: 0.36, lag: 0.03, arc: 90, ghost: 0.85, pop: 0.3, popS: 0.18, turn: 0.4, snap: 0.6, at: 0.68,
    lean: -0.14, squash: 0.08, hit: { hz: 42, damp: 9 }, power: 0.32, dust: 12, arm: { ax: 0.126, ay: 0.644, x: -206, y: -155, body: 70, open: -0.3, up: -0.72 },
  },
  /** the film: `frame` one picture tall, `w` wide with the sides `col`; `open`: how far from the middle the window shows it; how it smears as it runs */
  strip: { frame: 720, w: 720, col: 80, rows: 4, lap: 5, open: 362, holes: 6, stride: 7, stretch: 0.55, thin: 0.8, blurAt: 0.34 },
  spare: { n: 5, fps: 1.4 },
  /** the clapper turns over (`turns` halves, odd) into the window; the film runs in it for `s` s from the clap, `frames` pictures, slower and
   *  slower by `pow`; under `jerkAt` pictures a s it goes pull by pull */
  run: {
    turnS: 0.62, turns: 3, thin: 0.03, hop: 150, small: 0.55, pop: 0.1, popHz: 20, popDamp: 9, lampHz: 1.6, beatS: 0.4, dustV: 0.55,
    s: 1.7, frames: 17, pow: 2.5, jerkAt: 7, pull: 0.3, settle: 0.07, settleHz: 17, settleDamp: 8, fast: 20, feel: 13, dialAt: 1.72, signsAt: 1.76, end: 2.1,
  },
  /** the gold window; its opening is 0.79 of it; its lamps clockwise from the top */
  gate: {
    w: 890, grid: 6, power: 0.4, dust: 16, flood: { a: 0.85, from: 0.2, to: 0.95, stops: [[0, "rgba(255,255,255,.46)"], [1, "rgba(255,255,255,.95)"]] as Stops },
    shade: { from: 0.5, to: 1, stops: [[0, "rgba(4,6,30,0)"], [0.5, "rgba(4,6,30,.08)"], [1, "rgba(4,6,30,.55)"]] as Stops },
    scratch: { n: 3, w: 2.5, hz: 9, seed: 43.7, often: 0.5, a: 0.3 },
    /** the projector's light over the picture; how much it jumps */
    beam: { k: 6.4, color: 0xffe9c4, a: 0.3, jump: 0.09 },
    lamps: { k: 0.42, halo: 1.7, haloA: 1.1, soft: 0.9, calm: 0xffd98a, warm: 0xff9a3a, hot: 0xff3a4a, spark: 1.6, beat: 0.35,
      at: [[0.062, -0.4477], [0.1852, -0.4477], [0.3084, -0.4477], [0.4521, -0.3084], [0.4521, -0.1852], [0.4521, -0.062], [0.4521, 0.062], [0.4521, 0.1852], [0.4521, 0.3084], [0.3084, 0.4503], [0.1852, 0.4503], [0.062, 0.4503], [-0.062, 0.4503], [-0.1852, 0.4503], [-0.3084, 0.4503], [-0.4512, 0.3084], [-0.4512, 0.1852], [-0.4512, 0.062], [-0.4512, -0.062], [-0.4512, -0.1852], [-0.4512, -0.3084], [-0.3084, -0.4477], [-0.1852, -0.4477], [-0.062, -0.4477]] as readonly (readonly [number, number])[] },
    stamp: { from: 0.2, clap: 0.78, key: 0.68, big: 1.8, ding: 0.16, clapTilt: -0.08, keyTilt: -0.6 },
  },
  /** the dial over the window: `y` over its edge */
  clock: { n: 6, k: 1.35, y: 95, s: 0.34, outS: 0.2, glow: 3.2, glowA: 0.3, ink: 0x020624, red: 0xd01030, inkDigit: 0x1c120c, redDigit: 0xc00a20, calm: 0x4fb4ff, digit: 5.4, strike: 1.5, strikeHot: 0.6, strikeS: 0.24, shake: 9, shakeHz: 55, over: 2.4, swing: -1.2, pie: { n: 36, r: 113, a: 0.42 }, hand: { w: 5 } },
  /** the medals beside the window */
  sign: { x: 312, k: 0.74, s: 0.34, outS: 0.2, glow: 3.4, hit: 150, sway: 14, hz: 4.2, near: 0.2, ding: 0.18, beat: 0.09, shrink: 0.25, away: 0.6, low: 0.35 },

  /** while the choice stands */
  hold: {
    follow: 1.05, shiver: 13, shiverHz: 52, shiverTurn: 0.0013, breath: 7, breathHz: 2.1, lift: 18, near: 0.12, pulse: 0.03, yaw: 0.0016, lean: 0.0007, jump: 26, stepS: 0.5, beatPow: 3, beat: 0.35,
    quicker: 1.6, dial: 0.08, dialFollow: 0.5, flicker: 0.07, flickerHz: 31, redLow: 0.35, bright: 1.6, colorAt: 0.2, most: 330,
  },
  /** taken: it grows, crouches and flies up into the counter */
  keep: {
    rise: 1.5, homeS: 0.32, windAt: 0.34, windS: 0.28, flyAt: 0.52, flyS: 0.52, veilS: 0.5, arc: 420, wind: 150, pop: 0.35, squeeze: 0.12, end: 0.2, turns: 1, roll: -0.3, dye: 0.45, stampFrom: 0.6,
    beat: 0.35, trail: { n: 2, size: 0.75, v: 200, r: 90 }, restS: 0.45,
  },
  /** sold: it spins like a coin, quicker and quicker, till it is a key; the key hangs in the light and flies there */
  sell: {
    homeS: 0.3, spinAt: 0.2, at: 1.05, lift: 60, pop: 0.3, small: 0.7, turns: 4, goldAt: 0.45, dye: 0.5, stampFrom: 0.6, stampOut: 0.5, power: 0.6, dust: 26,
    bornS: 0.34, over: 2.6, hold: 0.62, windS: 0.3, flyS: 0.46, k: 0.62, end: 0.3, beat: 0.03, beatHz: 9, tilt: -2.4, rest: -0.5, sway: 0.08, swayHz: 8, arc: 190, wind: 70, trail: { n: 2, size: 0.65, v: 170, r: 60 }, veilS: 0.5, restS: 0.45,
  },
  /** nobody chose: a shiver, a blink, smoke; a puff: x, y, size, how much later, which way it turns */
  gone: {
    at: 0.62, homeS: 0.2, hz: 74, shake: 26, calm: 0.25, turn: 0.0013, quick: 2.6, blinkHz: 40, nipAt: 0.5, nip: 0.16, swell: 0.3, fadeS: 0.26, pale: 0.35, paleA: 0.75, dial: 0.25, tick: 0.075,
    power: 0.42, dust: 20, dustV: 0.55, veilAt: 0.5, veilS: 0.7, end: 1.5,
    life: 1.45, inS: 0.04, a: 1, thin: 1.5, from: 0.74, grow: 0.45, up: 620, spread: 0.6, swirl: 0.8, start: 1.6, roll: 0.9, tints: [0xffffff, 0xbcd4ff, 0xe6ecff, 0x9cbcff],
    puffs: [[-335, -326, 2.0, 0.07, -0.92], [-93, -365, 1.63, 0.01, 0.73], [95, -341, 1.89, 0.0, -0.7], [320, -316, 1.79, 0.05, -0.57], [-336, -145, 1.6, 0.06, -0.89], [-78, -142, 1.68, 0.02, -0.77], [129, -139, 2.07, 0.05, 0.65], [334, -142, 1.67, 0.0, 0.91], [-338, 123, 1.95, 0.0, 0.91], [-117, 100, 1.84, 0.05, -0.63], [150, 151, 1.78, 0.03, 0.68], [351, 76, 1.62, 0.01, -0.56], [-365, 371, 1.83, 0.04, 0.89], [-146, 365, 2.0, 0.06, -0.72], [153, 322, 1.86, 0.03, -0.67], [379, 349, 1.76, 0.02, -0.9], [0, 0, 2.28, 0.13, 0.9], [-180, 120, 2.0, 0.06, 0.42], [200, -140, 2.34, 0.09, 0.63], [120, 240, 2.15, 0.06, -0.8], [-220, -200, 2.1, 0.07, -0.72], [20, -260, 2.37, 0.06, 0.59]] as readonly (readonly [number, number, number, number, number])[],
  },
} as const;
