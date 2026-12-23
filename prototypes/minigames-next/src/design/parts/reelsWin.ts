// The look of an ordinary win on the lines of «Барабаны» (games/reels/win/, line.ts, counter.ts, flock.ts): the beam that strikes the winners
// one after another, how each of the eight symbols lives while the sum counts, the frame of a winning place, what pours into the counter.
// Units of the stage 1170 wide, times in s, turns in rad.
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";
export const winLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffd98a, amber: 0xff8f2a, rose: 0xff9a78, white: 0xffffff },
  /** the losers and their paper as the win stands; the dark over them, under the winners: from the middle of the winners out */
  dusk: { veil: 0x12032e, a: 0.3, s: 0.28, outS: 0.2 },
  /** several lines on a board nobody spins: they stand together so long, then each of them alone, then together again; how quickly the others go into the dark; its winners begin their dance anew, one after another */
  tour: { all: 0.4, each: 1.3, last: 0.7, s: 0.2, lag: 0.06 },
  /** after a big win the winners come back to stand in their frames, all together and without a blow: when their own small dance begins, s; past which moment of a strike they stand */
  recall: { still: 1.7, past: 1.2 },
  /** how strong a win is: `least` for the smallest, 1 from `full` stars on; a prize that is not stars */
  power: { /** from here on its blow is a heavy one in the hand */ heavy: 0.8, least: 0.45, from: 5, full: 250, prize: 0.8, bend: 1.5 },
  /** when the beam strikes the 1st, 2nd .. symbol: quicker and quicker; the next line's start after the last strike and how much quicker it runs;
   *  the blow of all of them together after the last strike; the count after that */
  beat: { hits: [0.14, 0.42, 0.62, 0.76], next: 0.1, nextK: 0.62, big: 0.15, all: 0.24, count: 0.16, small: 0.3, /** the quick mode: so much of the time */ quick: 0.5, offS: 0.16, /** a tap while the beam runs: all are struck now, their blow comes so soon after */ rush: 0.06 },
  /** how long the sum counts: the smallest and the full win, its length says how big it is (`bend`: the small ones stay short); how long it stands then */
  count: { least: 0.4, full: 1.3, bend: 2, hold: 0.45, /** after a tap */ rush: 0.1, /** the quick mode: so much of the count, of the stand */ quick: 0.45, quickHold: 0.25 },
  /** the eye comes a little nearer at the blow of all */
  camera: { k: 0.024, s: 0.6 }, jolt: { y: 9, s: 0.34 },
  /** the way of a symbol out to the player: drawn in before the strike, thrown out, how near it stays; the hop of all of them; the shadow it leaves */
  jump: { /** the ones at the field's edges step in, those under the arch step down */ in: { x: 24, y: 34 }, drawS: 0.12, draw: 0.88, upS: 0.075, top: 1.5, near: 1.2, hz: 15, damp: 7.5, hop: 34, all: 0.17, allS: 0.42, liveS: 0.35, give: 0.07, giveS: 0.16,
    shadow: { k: 2.3, flat: 0.52, y: 0.4, a: 0.75, tint: 0x0c0220, up: 24 } },
  /** the light behind a winner and the turning burst in it */
  halo: { glow: { k: 3, a: 0.16, breath: 0.14, hz: 5.2 }, burst: { from: 0.35, k: 0.72, over: 0.5, a: 0.8, inS: 0.16, turn: 0.55, breath: 0.06, hz: 6.6 }, fadeS: 0.18 },
  /** a blow: the ring that runs out, the lights that fly */
  hoop: { from: 0.3, to: 1.75, s: 0.46, a: 0.9 },
  shock: { r: 190, stops: [[0, "rgba(255,190,90,0)"], [0.55, "rgba(255,170,60,.03)"], [0.8, "rgba(255,180,70,.22)"], [0.9, "rgba(255,226,150,.8)"], [0.93, "rgba(255,246,214,.95)"], [0.96, "rgba(255,190,90,.35)"], [1, "rgba(255,150,40,0)"]] as readonly (readonly [number, string])[] },
  streak: { arts: ["rl_fm_streak"], vMin: 800, vMax: 2100, sizeMin: 110, sizeMax: 290, lifeMin: 0.22, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3.2, align: true },
  /** the lights at a number's two ends: how far up and down they spread */
  fan: 0.7,
  streaks: { hit: 9, all: 5, beat: 3 },
  glint: { size: 34, grow: 5.5, life: 0.4, fade: 4, turn: 3 },
  /** a blow runs through the neighbours: each is thrown away from it and swings back */
  wave: { push: 46, all: 60, turn: 0.0026, speed: 2600, reach: 900, hz: 16, damp: 6.2, most: 6 },
  /** light that runs over a symbol's own picture: strips one in another, the way across; the flash of a strike */
  gleam: { strips: 6, rows: 9, half: 46, lean: 0.42, a: 0.3, s: 0.62, every: 1.55, flash: 0.13, flashS: 0.26 },
  /** the painted frame of a winning place, the lights that run round it */
  frame: { w: 0.99, h: 0.985, from: 1.5, s: 0.32, over: 2.2, delay: 0.03, inset: 18, /** in px of its drawing: a ruby with its bar, a crest with its bars */ corner: [128, 170], comet: { n: 2, parts: 14, lag: 0.0125, turns: 0.58, k: 0.52, thin: 0.12, a: 0.6 },
    /** the dark velvet in it, that the light burns brighter on */
    panel: { w: 292, h: 443, r: 44, a: 0.96, stops: [[0, "rgba(116,40,206,1)"], [0.35, "rgba(82,24,166,1)"], [0.7, "rgba(42,10,98,1)"], [1, "rgba(18,3,48,1)"]] as readonly (readonly [number, string])[] }, few: 6 },
  /** it turns over into what was won: when after the blow of all, the next one's lag */
  prize: { at: 0.1, lag: 0.07, s: 0.42, turns: 3, grow: 0.3, edge: 0.04, beat: 0.035, sway: 0.075, hz: 5.2, liveS: 0.6, streaks: 7, art: { video: "rl_video", sale: "rl_tag" } },
  /** what a symbol that has become a prize leaves in its place: its shape in star dust, `hold` (a share of `s`) whole, then it rises apart; under it a faint light of its picture */
  trace: { s: 1.05, inS: 0.07, hold: 0.45, lag: 0.05, ghost: { tint: 0x9d7dff, a: 0.95, grow: 1.05, off: 0.72 },
    dust: { art: "rl_glow", star: "fx_glint", /** every so many a small star, not a grain */ starEvery: 5, tints: [0xffffff, 0xcdb8ff, 0xffe2a0, 0xb79aff], size: 14, sizeMax: 36, starSize: 26, starMax: 52, vary: 0.618, late: 0.72, out: 0.1, up: 90, sway: 14, turn: 1.6, flash: 0.8, flashS: 0.24, twinkle: 0.45, hz: 2.6 } },
  /** the grid a symbol's picture is bent on */
  grid: { x: 12, y: 14 },
  /** how each symbol lives; `s`: its beat, `at`: where in it the blow falls (a share) */
  acts: {
    /** jumps and slams, its gems glitter */
    seven: { s: 1.2, at: 0.42, up: 0.26, fall: 0.3, hop: 62, lean: -0.15, grow: 0.07, squash: 0.15, damp: 8, hz: 24, jelly: 0.16, foot: 125,
      gems: [[-112, -118], [-60, -128], [10, -122], [78, -128], [122, -118], [104, -70], [60, 10], [28, 80], [14, 126], [-50, 126], [-104, 122], [-84, 60], [-40, -8], [-104, -52]] },
    /** flutters three times about its ruby, then opens wide; the tassel swings */
    fan: { s: 1.45, at: 0.66, beats: 3, shut: 0.36, wide: 0.07, pivot: [-1, 45], soft: 26, ripple: 0.045, rippleK: 7, rippleHz: 11, tilt: 0.12, lift: 12, tassel: 26, tasselHz: 7.5, stretch: 0.05 },
    /** its horn swells with the beat, the box gives under it, sound runs out of it */
    gram: { s: 0.5, at: 0, horn: [-39, -52], r: 84, soft: 0.62, swell: 0.21, weak: 0.55, damp: 5.2, squash: 0.09, floor: 146, tilt: 0.05, twist: 0.1, hoop: { from: 0.3, to: 1.15, s: 0.5, a: 0.8 } },
    /** gallops up and down its pole */
    horse: { s: 0.8, at: 0.75, rise: 29, rock: 0.12, legs: 16, /** the legs part here: nearer to the pole they swing less, so that it does not tear the hoof behind it */ split: 80, legY: 40, tail: 28, tailX: -60, head: 11, pole: 1.5, low: 0.76, hoof: [-20, 150] },
    /** turns about its own shaft like in a lock, clicks, its star flashes */
    key: { s: 1.25, at: 0.62, from: 0.12, axis: [0.617, -0.787], off: -10.7, thin: 0.2, back: 0.14, kick: 0.13, damp: 7, hz: 19, star: [50, -81], bob: 10 },
    /** opens and closes under the glass in its own light, petals of light fall */
    rose: { s: 1.5, at: 0.3, mid: [0, -63], r: 62, soft: 34, swell: 0.17, swirl: 0.17, breath: 0.02, bob: 7, petals: 5 },
    /** the merry one comes forward, then the sad one */
    masks: { s: 1.3, at: 0.12, merry: [-63.7, -10.2], sad: [54, 6], r: 92, soft: 60, grow: 0.24, tilt: 0.16, out: 17, up: 9, ribbon: 8, ribbonK: 0.03, ribbonHz: 7, sway: 0.06 },
    /** sings: the beak trills, the wing beats, the tail keeps time */
    bird: { s: 1.15, at: 0.16, trill: 6, sing: 0.7, beak: 0.58, neck: 0.32, nod: 0.13, wing: -1.25, flaps: 5, tail: -0.3, hop: 62, tilt: 0.14, gears: 1.1, mouth: [-128, -100] },
  },
  petal: { v: 260, up: 210, g: 330, drag: 1.5, size: 34, sizeMax: 58, life: 1.8, fade: 1.6, sway: 90, flip: 2.4, flipMax: 5, tints: [0xffffff, 0xffd9b0, 0xffc8c0] },
  roseGlow: { k: 1.75, a: 0.75 }, keyGlow: { k: 2.2, a: 1, s: 0.34 },
  notes: { n: 2, vx: -330, vy: -520, g: 520, size: 30, sizeMax: 52, life: 0.75 },
  /** the beam: its light, tube and heart (rgb); the width; two thin strands wound about it; what runs along it when it stands */
  line: {
    rays: [["255,140,16", "255,196,70", "255,252,230"], ["255,96,40", "255,170,96", "255,246,226"], ["196,70,255", "255,170,214", "255,240,250"]],
    tints: [0xffb52e, 0xff8d4a, 0xf08cff],
    fall: { h: 128, w: 16, glow: 0.85, power: 2.2, tube: 0.2, heart: 0.09 },
    points: 120, past: 20, bend: 62, w: 160, runOff: 0.12,
    strand: { w: 58, amp: 27, k: 0.21, k2: 0.37, hz: 15, hz2: 11, swell: 0.5 },
    /** how thin it gets where it goes into a symbol, how far from it */
    neck: { k: 0, from: 196, to: 250 },
    beat: { low: 0.82, amp: 0.18, w: 9 }, swell: { k: 0.9, s: 0.35 }, calm: 0.4, calmS: 0.16,
    runners: { n: 3, s: 1.05, sx: 1.9, sy: 0.36, core: 0.5, a: 0.8 }, head: { k: 2.5, burst: 0.5, spin: 9, offS: 0.22, tail: 0.95, tailH: 1.5 },
    /** lightning that jumps from a strike */
    fork: { n: 6, points: 9, len: [110, 235], w: 46, s: 0.34, jag: 26, hz: 26, most: 4 },
  },
  /** what flies: out of the winners into the counter while it counts, then to the wallet; the light under each */
  pour: { every: 0.052, least: 8, most: 26, s: 0.52, lift: [120, 260], side: 130, rush: 1.65, k: 0.86, end: 0.3, born: 0.42, thin: 2, spin: 4, flip: 11, coin: 88, /** the size its star is drawn at once, px of the screen */ star: 36, coins: 2, from: 128, /** of the first one's way the count waits so much, the smallest win and the full one */ lead: [0.34, 0.62], tail: 0.62, tailH: 0.8, tailA: 0.8, /** they fall in at the plate's two ends, never over its digits: how far from its middle, how far that varies */ endX: 265, vary: 50, fast: 3, /** they leave over so long at least */ leaveS: 0.12 },
  home: { /** the sum is read first, and they leave beside it */ wait: 0.2, aside: 290, /** from so many stars won: how many fly, how big, how close one behind another */ by: [[0, 7, 0.8, 0.06], [100, 12, 0.84, 0.048], [500, 16, 0.88, 0.05], [1000, 20, 0.92, 0.046]], s: 0.58, /** down to the wallet they go along the field's edge, under the back arrow */ edge: -30, vary: 190, under: 340, bow: 330, k: 1, /** they differ in size by so much */ differ: 0.15, end: 0.5, born: 0.16, thin: 1, spread: 60, rush: 1.35, sparks: { n: 2, size: 0.34, v: 190 } },
  flock: { pool: 44 },
  /** the counter: warmer and warmer as it counts, a knock at each star, the last blow */
  counter: {
    /** while the sum stands on the field the counter is empty and its wheels turn so much slower than in a count */ idle: 0.4, /** a big win's sum runs on the field: here it is repeated in this colour */ echo: 0x7c78a6,
    knock: { k: 0.05, s: 0.13, sparks: { n: 1, size: 0.55, v: 230 } }, heat: { tint: 0xffffff, tile: 0xffd98c, kx: 6.8, ky: 2.7, a: 0.3, low: 0.3, inS: 0.25, outS: 0.7, color: 0xff9a2e },
    last: { /** the ring runs out only of a win as strong as this: it says how big the prize is */ ring: 1, punch: 1.16, /** its coins jump out of the plate's two ends */ side: 270, burst: { a: 0.3, k: 1.9, s: 0.62, turn: 0.5 }, hoop: { /** round the digits, not across them */ from: 1.25, to: 3, s: 0.55 }, streaks: 12, coins: 8, power: 0.62 },
  },
  /** the arch's lamps blaze at the blows and go out softly */
  lamps: { hit: 0.35, all: 0.8, last: 1, fade: 1.9 },
  coin: { /** a blow throws them up to here at most: the counter's digits stay clear */ ceil: 400, /** out of a number's ends they go almost straight up: clear of the back arrow */ fan: 0.3, spread: 1.35, v: 620, vMax: 1450, g: 2300, drag: 0.4, flip: 7, flipMax: 15, size: 46, sizeMax: 92, life: 1.4, fade: 4 },
  wallet: { glow: { size: 230, grow: 0.7, life: 0.26, fade: 4, alpha: 0.07 }, leap: 0.1, leapS: 0.34 },
} as const, home.win);
