// The show of a won video in «Барабаны» (games/reels/video/), small, at its place on the reels: the clapper that turns over into a little
// gold window with a piece of the video, the six seconds, the three ways out. Units of the stage 1170 wide, times in s, turns in rad, shares
// of the window 0..1. The window and its dial are laid out big and shown `place.k` of that.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Stops = readonly (readonly [number, string])[];

export const videoLook = /* @__PURE__ */ skinned({
  /** the eye's distance from the picture's plane; s to choose; how what flies to the counter gathers speed, how close the lights of its tail lie; from how many s left the phone taps harder; how much quicker a tap makes the way in;
   *  how quickly the light, the dark and the red come to where they are told to go, a s; under what they are not seen */
  eye: 2400, think: 6, rush: 2.1, tailStep: 36, hot: 3.5, quick: 1.8, ease: 15, few: 0.004,
  colors: { gold: 0xffb84a, ember: 0xff8a2a, glass: 0x35105e, lilac: 0xd9b8ff, white: 0xffffff },
  /** how big the window is shown; how much room it takes over its middle (with the dial) and under it */
  place: { k: 0.48, over: 340, under: 255 },
  /** the reels go dark only a little; darker as the time runs out */
  veil: { color: 0x14043c, a: 0.3, hot: 0.5 },
  edge: { from: 0.78, to: 1.36, stops: [[0, "rgba(255,120,20,0)"], [0.45, "rgba(255,120,20,.07)"], [1, "rgba(255,120,20,.42)"]] as Stops },
  back: { a: 0.75, k: 18, rays: { r: 640, a: 0.26, turn: 0.35 }, beams: { k: 3.1, a: 0.85, turn: 0.22, breath: 0.07, hz: 5 } },
  /** a blow: the round light out of its point, the flare, the rings, how the reels jump */
  blow: { flash: { a: 0.8, s: 0.3, from: 4, k: 11 }, flare: { from: 0.6, to: 3.4, s: 0.6, turn: 0.6 }, hoop: { from: 0.3, to: 7, s: 0.6, lag: 0.1, a: 0.75 }, shake: { y: 16, s: 0.5 }, streaks: 20 },
  coin: { r: 190, /** none goes straight up, over the number: rad */ clear: 0.62, spread: 1.5, v: 700, vMax: 1750, g: 2300, drag: 0.4, flip: 7, flipMax: 15, size: 54, sizeMax: 118, life: 1.7, fade: 4 },
  /** what a blow does to the symbols round it: a wave runs through them, each is thrown away from it and swings back */
  wave: { push: 62, turn: 0.0028, speed: 2600, hz: 15, damp: 5.2 },
  /** the eye comes nearer to the reels while the pictures run and starts at a blow */
  camera: { run: 0.06, hold: 0.025, punch: 0.055, s: 0.5 },
  /** lights that fly out of a blow with a tail, and those that are drawn into what is about to happen */
  streak: { arts: ["rl_fm_streak"], vMin: 1300, vMax: 3000, sizeMin: 190, sizeMax: 460, lifeMin: 0.28, lifeMax: 0.55, fade: 5, g: 0, drag: 2.6, align: true },
  gather: { r: 620, near: 0.55, life: 0.42, size: 150, sizeMax: 280, fade: 6 },
  /** the gold catches the light, now here, now there */
  twinkle: { every: 0.24, size: 16, grow: 8, life: 0.55, fade: 3.2, turn: 2.4 },
  dust: { arts: ["rl_star", "rl_gear_g", "rl_star", "rl_star"], tints: [0xffffff, 0xffffff, 0xffe2a0, 0xffffff], v: 1000, up: 380, g: 560, drag: 1.7, flip: 5, flipMax: 13, sway: 60, size: 26, sizeMax: 60, life: 2.1, fade: 2 },
  /** the arch's counter */
  counter: { x: 583, y: 280, sparks: { n: 14, size: 0.6, v: 900, r: 190 }, shake: { y: 14, s: 0.45 }, streaks: 12, coins: 12, power: 0.7, wave: 0.7, glow: { size: 360, grow: 1.4, life: 0.42, fade: 3.4, a: 0.2 }, star: { size: 240, grow: 1.2, life: 0.34, fade: 3.4, turn: 2, a: 0.32 } },

  /** the clappers of the line fly into the middle one, it lifts its arm, snaps it (`at`) */
  clap: {
    most: 4, k0: 0.372, k: 0.62, fly: 0.42, lag: 0.04, arc: 90, ghost: 0.85, pop: 0.18, popS: 0.3, turn: 0.35, snap: 0.62, at: 0.74, gotS: 0.24, gotStreaks: 7,
    lean: -0.12, squash: 0.06, power: 0.8, dust: 14, coins: 10, charge: [0.02, 0.2, 0.38], pull: 9, shiver: 0.035, shiverHz: 62, trail: { n: 2, size: 0.4, v: 170, r: 55 }, arm: { ax: 0.126, ay: 0.644, x: -206, y: -155, body: 70, open: -0.3, up: -0.72 },
  },
  /** the pictures: `frame` one of them tall; `open`: how far from the middle the window shows them; how they smear as they run; the gold rule between them */
  strip: { frame: 732, open: 366, rows: 4, stride: 5, stretch: 0.35, rule: { h: 14, color: 0xffc64d } },
  spare: { n: 5, fps: 0.9 },
  /** the clapper turns over in `turnS` into the window; `frames` pictures run by in it for `s` s from the clap, slower and slower by `pow` */
  run: {
    turnS: 0.95, turns: 1.5, soft: 1.35, out: 2.6, thin: 0.03, hop: 90, small: 0.62, near: 0.42, swell: 0.1, back: 0.35, pop: 0.2, popS: 0.55, dustV: 0.8, s: 1.9, frames: 13, pow: 2, fast: 14, feel: 9, glow: 0.8, signsAt: 1.9, end: 2.5,
    /** it sways a little as it hangs there: rad, how quickly */
    sway: 0.2, swayHold: 0.07, swayHz: 2.6, nod: 0.6, blinks: 3, blinkS: 0.2,
  },
  /** the window: a slim gold rim with a dark groove within it (tools/make-video-frame.py) */
  gate: {
    grid: 6, power: 1, dust: 14, coins: 12, art: { w: 864, h: 864, x: 0, y: 0 },
    flood: { a: 0.45, from: 0.2, to: 0.95, stops: [[0, "rgba(255,255,255,.4)"], [1, "rgba(255,255,255,.95)"]] as Stops },
    shade: { from: 0.55, to: 1.35, stops: [[0, "rgba(20,4,50,0)"], [0.6, "rgba(20,4,50,.18)"], [1, "rgba(20,4,50,.6)"]] as Stops },
    glint: { w: 190, lean: 220, a: 0.5, s: 0.9, stops: [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,250,235,.9)"], [1, "rgba(255,255,255,0)"]] as Stops },
    /** the line of the time in the groove: the way it goes (half the side, the corner's radius), how wide its light and its heart are; the spark at its end comes up in `sparkIn` of the time; the comet: a share of the way long, rounds a s */
    line: { half: 377, corner: 95, points: 120, halo: 92, haloA: 1.1, core: 24, white: 0xffdf8c, dye: 0.6, spark: 1.1, sparkIn: 0.02, beat: 0.35, calm: 0xffb648, warm: 0xff9a3a, hot: 0xff6a1e,
      stops: [[0, "rgba(255,255,255,0)"], [0.25, "rgba(255,255,255,.12)"], [0.42, "rgba(255,255,255,.7)"], [0.5, "rgba(255,255,255,1)"], [0.58, "rgba(255,255,255,.7)"], [0.75, "rgba(255,255,255,.12)"], [1, "rgba(255,255,255,0)"]] as Stops,
      comet: { long: 0.4, wide: 60, dim: 0.25, hz: 1.1 } },
    stamp: { from: 0.15, clap: 0.78, key: 0.68, small: 0.7, ding: 0.1, clapTilt: -0.08, keyTilt: -0.6 },
  },
  /** the round on the window's upper side: `y` over its middle; its light, the number */
  clock: { n: 6, k: 1, y: 486, /** it goes in the moment of the choice, s */ outS: 0.18, glow: 3.2, glowA: 0.22, calm: 0xffc24a, hot: 0xff7a1e, cream: 0xfff3cf, hotDigit: 0xffe2b0, digit: 4.6, strike: 1.25, dim: 0.35, strikeS: 0.3 },
  /** the medals beside the window */
  sign: { x: 314, from: 0.3, over: 2, k: 0.7, s: 0.55, outS: 0.32, glow: 3.4, hit: 150, sway: 7, hz: 4.2, near: 0.2, ding: 0.12, beat: 0.05, shrink: 0.25, away: 0.6, low: 0.35 },

  /** while the choice stands. It grows warm from `warmAt` of the time; it trembles from `shiverAt`, from nothing to `shiver` units at the very end */
  hold: {
    follow: 1.05, shiver: 9, shiverAt: 0.35, shiverPow: 2, hz: 27, upright: 0.7, shiverTurn: 0.0011, breath: 7, breathHz: 2.1, lift: 18, near: 0.1, pulse: 0.022, yaw: 0.0016, lean: 0.0007,
    warmAt: 0.3, beatS: 0.7, dial: 0.06, redLow: 0.45, bright: 1.5, fan: 0.6, most: 330, fullS: 0.3,
  },
  /** chosen: it turns like a coin, quicker and quicker, and on its edge it is the clapper or the key; that hangs in the light and flies to the counter,
   *  where it goes out from `outAt` of the way */
  trade: {
    homeS: 0.4, spinAt: 0.2, at: 1.25, lift: 60, small: 0.8, turns: 1, pow: 1.7, goldAt: 0.6, power: 0.95, dust: 24, coins: 26, pull: 12, pullAt: 0.75,
    bornS: 0.5, bornK: 0.6, over: 2, hold: 0.7, windS: 0.4, flyS: 0.7, /** the light it leaves has gone by this share of the way */ lightOut: 0.5, end: 0.3, outAt: 0.86, sway: 0.05, breath: 5, breathHz: 4, wind: 60, trail: { n: 3, size: 0.45, v: 200, r: 40 }, comet: { arts: ["rl_glow"], vMin: 0, vMax: 60, sizeMin: 130, sizeMax: 200, lifeMin: 0.26, lifeMax: 0.36, fade: 3, g: 0, drag: 0 }, restS: 0.4,
    /** what it turns into */
    video: { k: 0.72, rest: -0.08, arc: -190, back: 200 }, key: { k: 0.62, rest: -0.5, arc: 190, back: 190 },
  },
  /** the symbols the clappers came from step back into their places: from how small, in s; how long after the puff */
  revive: { from: 0.8, s: 0.25, at: 0.42, /** while the choice stands those that nothing stands on are there in so much light, s after the window has stopped */ faint: 0.4, faintS: 0.5 },
  /** nobody chose: the tremble grows a little more, then smoke; a puff: x, y, size, how much later, which way it turns */
  gone: {
    at: 0.6, homeS: 0.4, shake: 13, nip: 0.12, swell: 0.22, fadeS: 0.42, paleA: 0.45, darkAt: 0.2, power: 0.6, pull: 12, dust: 20, dustV: 0.7, veilAt: 0.26, end: 1.02,
    life: 1.02, inS: 0.2, a: 1, thin: 1.5, from: 0.74, grow: 0.45, up: 560, spread: 0.4, swirl: 0.25, start: 1.6, roll: 0.9, tints: [0xffffff, 0xe2ccff, 0xf4e8ff, 0xcaa8f0],
    puffs: [[-335, -326, 2.0, 0.07, -0.92], [-93, -365, 1.63, 0.01, 0.73], [95, -341, 1.89, 0.0, -0.7], [320, -316, 1.79, 0.05, -0.57], [-336, -145, 1.6, 0.06, -0.89], [-78, -142, 1.68, 0.02, -0.77], [129, -139, 2.07, 0.05, 0.65], [334, -142, 1.67, 0.0, 0.91], [-338, 123, 1.95, 0.0, 0.91], [-117, 100, 1.84, 0.05, -0.63], [150, 151, 1.78, 0.03, 0.68], [351, 76, 1.62, 0.01, -0.56], [-365, 371, 1.83, 0.04, 0.89], [-146, 365, 2.0, 0.06, -0.72], [153, 322, 1.86, 0.03, -0.67], [379, 349, 1.76, 0.02, -0.9], [0, 0, 2.28, 0.13, 0.9], [-180, 120, 2.0, 0.06, 0.42], [200, -140, 2.34, 0.09, 0.63], [120, 240, 2.15, 0.06, -0.8], [-220, -200, 2.1, 0.07, -0.72], [20, -260, 2.37, 0.06, 0.59]] as readonly (readonly [number, number, number, number, number])[],
  },
} as const, home.video);
