// The look of «Лови шестерёнки» (games/reels/catch.ts, games/reels/gears/): eight jewelled gears fly out of the depth of a dial at the
// player's face, glide by and come again; a fuse burns round the dial, each catch is a blow, the sum of the percents stands in light. Units of the stage 1170 wide, times in s, turns in rad.
import type { BigWord } from "./reelsBig";

type Pair = readonly [number, number];
type Words = readonly BigWord[];
const bare = { x: 0, hit: 0.15, cut: [6, 2], grow: [1, 1], wave: 0, trims: [] } as const;

export const gearsLook = {
  colors: { gold: 0xffb43c, warm: 0xffd98a, white: 0xffffff, ember: 0xff8a2a, deep: 0x2a1203 },
  few: 0.01,
  /** when each gear comes out of the dial, s from the start */
  out: [0, 0.08, 0.16, 0.34, 0.42, 0.5, 0.7, 0.78],
  /** how a gear flies (gearRun.ts); sizes are shares of its working size, ways are shares of the oval round the dial (`rx`, `ry` units, `wall`: how near the field's edge) */
  flight: {
    rx: 372, ry: 570, wall: 130, /** every second one goes nearer the dial */ inner: 0.78, /** who sets off where: the eight places round the dial, one after another on opposite sides */ seats: [1, 4, 7, 2, 5, 0, 3, 6],
    /** out of the depth: how small, how long; the first time right at the player's face: how big, when, how it springs back */
    deep: 0.1, rushS: 0.4, leap: 0.3, faceS: 0.62, face: { k: 2.5, at: 0.52, over: 1.1 },
    /** the time to catch it: how long (each its own), how it grows as it comes nearer */
    glideS: [0.85, 1.35] as Pair, vary: 0.618, from: 0.84, out: 1.12, /** where it hangs then: from here to there it goes outward */ near: 0.95, far: 1.06,
    /** past the glass: how big, how far out, over which share it goes clear; so long behind the player; still caught after it has gone */
    passS: 0.26, past: 3.3, wide: 1.4, fade: 0.32, gapS: 0.06, graceS: 0.06,
    /** they all go round one way, rad a second; how they whirl out of the dial, how they bob */
    drift: 0.72, swirl: 1.5, bob: 16, bobHz: 3.1, bobY: 0.8,
    /** a blow throws them aside: how hard, how far it is felt, the spring that brings them back; how much quicker they turn, how soon that is over */
    spring: { v: 620, far: 900, k: 90, damp: 9, whirl: 9, calm: 3 },
    /** the time is over: past the player one after another, or home into the dial */
    fleeS: 0.3, fleeLag: 0.045, fleeWide: 1.75, homeS: 0.3, homeLag: 0.02,
  },
  /** a gear: the pictures, how wide its wheel stands, units, `k` of that at its working size, how it sways about an axis that turns, how thick it is */
  gear: {
    art: ["rl_wd_gear", "rl_ct_gear1"] as const, royalEvery: 4, d: 285, k: 0.62, /** on a short field they are smaller */ short: { tall: 1500, least: 0.82 }, /** a finger takes the nearest one within so much */ touch: 235, thick: 1.1,
    tilt: 0.5, tiltHz: [2.1, 3.1] as Pair, axisHz: 0.45, spin: 2.6, flat: 0.2, run: 700, /** how much quicker it turns as it comes at the glass */ rush: 3,
    /** its side: the plain edge laid so many times through its depth, a little darker at the back */
    rim: { n: 4, depth: 46, tint: 0xffffff, dark: 0xb07a48, /** the farthest is its dark outline: how much wider, its colour */ line: 1.13, ink: 0x1c0a02 },
    /** the crowned ones: the middle of their wheel in the picture, how they rock and lean the way they fly */
    royal: { ax: 0.5007, ay: 0.5586, rock: 0.2, hz: 4.2, lean: 0.16 },
    /** the lamp up on the left: the face as it looks away from it and at it; the flash on the way; deep in the dial it is dark */
    light: { x: -0.6, y: -0.8, dark: 0x9a6e40, full: 0xffffff, rest: 0.82, amp: 0.5, at: 0.3, w: 0.1, a: 0.5, deep: 0x6e4420 },
    halo: { k: 3.4, a: 0.55, amp: 0.16, hz: 7, tints: [0xffa52c, 0xffe2a0] },
    /** the light it draws behind it: only a quick one has it */
    tail: { ax: 0.93, k: 0.95, wide: 2.3, from: 620, full: 1700, a: 0.8 },
    /** «tap me», until the first is caught: a swell and a ring that runs out of it */
    call: { every: 0.95, s: 0.62, from: 0.55, to: 1.22, a: 0.6, swell: 0.07 },
  },
  /** what the reels go behind: the honey cloth, the dark at its edges, rays out of the dial (how bright in the game, as the sum stands, as nobody caught any) */
  hall: { inS: 0.3, tint: 0x94683e, rays: { k: [4.1, 4.7], a: 0.17, hot: 0.14, sum: 0.2, none: 0.12, turn: [0.16, -0.11], rate: 5 }, glow: { k: 8, tint: 0xe09a3c, a: 0.26 },
    /** dust that flies at the player out of the dial */ dust: { every: 0.035, from: 190, v: 700, vMax: 1700, size: 60, sizeMax: 190, life: 0.62, fade: 3, a: 0.5 } },
  /** the dial they come out of, its fuse; the numbers in it */
  ring: {
    art: "rl_wd_dial", d: 470, y: 0.5, from: 0.2, inS: 0.42, over: 1.5, turnIn: -2.4, tint: 0xc9a672, bright: 0xffffff, a: 0.96,
    lights: { n: 24, r: 0.428, k: 0.46, a: 0.9, off: 0.04, waveHz: 6, step: 0.5, hotK: 0.75 },
    head: { k: 0.34, beat: 0.18, hz: 23, glow: 1.7, every: 0.045 }, end: { s: 0.34 }, beat: { k: 0.12, s: 0.24 },
    count: { k: 0.86, from: 1.9, inS: 0.18, a: 1, rest: 0.5, fadeS: 0.7, tint: 0xf4dcae, hot: 0xffffff },
  },
  fuse: { arts: ["rl_glow", "rl_fm_streak"], vMin: 120, vMax: 620, sizeMin: 34, sizeMax: 110, lifeMin: 0.18, lifeMax: 0.42, fade: 5, g: 700, drag: 1.5, align: true },
  /** the last second: everything runs quicker, the heart beats */
  hot: { at: 2, pace: 1.38, beats: [2, 2.34, 2.6, 2.8], blow: { punch: 0.55, lamps: 0.6 } },
  camera: { run: 0.035, hot: 0.03, punch: 0.035, damp: 6, ease: 7 },

  /** the way in: light is drawn into the emerald, the plate slams, flies to the arch, the emerald bursts */
  start: { charge: { n: 5, r: 620, near: 0.5, life: 0.34, size: 150, sizeMax: 290, fade: 6 }, gem: { glow: 5.4, star: 1.15, tint: 0x9e6d2b, turn: 3 }, turn: 9, shiver: 5, shiverHz: 60, flash: 3, streaks: 42, coins: 22, small: 16, shake: 16, spread: 1.25 },
  /** the words that are thrown on the stage (big/title.ts), where from the field's middle; the rule under the first ones, in the small gold letters */
  title: {
    intro: [
      { ...bare, art: "rl_ct_w0", halo: "rl_ct_h0", y: -150, at: 0, k: 0.7, from: 2.3, lean: 0.12, high: 90 },
      { ...bare, art: "rl_ct_w1", halo: "rl_ct_h1", y: 26, at: 0.17, k: 1, from: 1.7, lean: -0.05, high: 70 },
    ] as Words,
    none: [
      { ...bare, art: "rl_ct_w2", halo: "rl_ct_h2", y: -92, at: 0, k: 0.6, from: 1.7, lean: 0.05, high: 90 },
      { ...bare, art: "rl_ct_w3", halo: "rl_ct_h3", y: 78, at: 0.2, k: 0.7, from: 1.6, lean: -0.05, high: 70 },
    ] as Words,
    chance: [{ ...bare, art: "rl_ct_w4", halo: "rl_ct_h4", y: 0, at: 0, k: 0.6, from: 1.5, lean: 0.04, high: 60 }] as Words,
    all: [{ ...bare, art: "rl_ct_w5", halo: "rl_ct_h5", y: 0, at: 0, k: 0.8, from: 1.7, lean: 0.05, high: 60 }] as Words,
    /** when the first ones are thrown, when the rule comes, when all of it is drawn into the dial and how long that takes */
    at: 0.08, y: 0.5, flash: 1.1, streaks: 16, shake: 10, rule: { y: [190, 282] as Pair, k: 0.56, gap: 14, /** the plus is as high as the letters */ plus: 0.52, at: 0.5, s: 0.26, from: 0.4, over: 1.8 }, leaveAt: 1.12, leaveS: 0.24,
    /** the emerald's light flies up to the dial */ beam: 0.2,
  },
  /** a caught one: it swells white, bursts, its light flies to the counter */
  take: {
    swellS: 0.1, swell: 1.45, /** a finger that finds nothing: a small spark */ miss: { streaks: 4, flash: 0.3, hoop: 0.7, whirl: 0.5 }, flash: [1, 1.6] as Pair, hoop: [1.6, 3] as Pair, streaks: [14, 26] as Pair, coins: [6, 12] as Pair, small: [3, 6] as Pair, /** how hard it throws the others aside */ shove: [0.5, 0.9] as Pair, lamps: [0.35, 1] as Pair,
    /** it goes up along the near edge and turns in at the top: past the number, not over it; the farther the longer */
    comet: { s: [0.24, 0.36] as Pair, far: 1700, edge: 40, bow: 0.2, pow: 1.45, head: 0.42, headEnd: 0.24, long: 1.25, wide: 2.6, spark: 0.022 },
    land: { flash: 0.42, streaks: 6, coins: 3, k: 0.7 },
  },
  /** «+5 %» that leaps up from it: the later the bigger */
  score: { gap: -34, plus: 0.8, pct: 0.78, k: [0.62, 0.88] as Pair, from: 0.3, inS: 0.16, over: 2.6, up: 110, aside: 150, rise: 90, s: 0.8, fade: 0.2, last: 0.1, edge: 215, tilt: 0.07, roof: 130,
    /** one that stands where a new one leaps up is pushed over it (how near they may come, how fast it goes) or, under the roof, goes out */
    w: 360, h: 206, push: 16, most: 2 },
  comet: { arts: ["rl_glow"], vMin: 0, vMax: 90, sizeMin: 60, sizeMax: 130, lifeMin: 0.16, lifeMax: 0.3, fade: 4, g: 0, drag: 0 },
  streak: { arts: ["rl_fm_streak"], vMin: 700, vMax: 2300, sizeMin: 120, sizeMax: 330, lifeMin: 0.2, lifeMax: 0.46, fade: 5.5, g: 0, drag: 3, align: true },
  coin: { v: 520, vMax: 1500, g: 2400, drag: 0.5, flip: 7, flipMax: 16, size: 48, sizeMax: 100, life: 1.25, fade: 4 },
  small: { arts: ["rl_gear_g", "rl_star", "rl_gear_c"], v: 520, vMax: 1500, g: 2600, drag: 0.6, spin: 14, size: 40, sizeMax: 84, life: 0.95, fade: 4 },
  /** a blow: the burst, the hoop, the soft light under them */
  blow: { n: 10, s: 0.5, turn: 0.7, from: 0.35, hoopS: 0.46, hoopFrom: 0.3, hoopA: 0.95, glow: 4.6, glowA: 0.85 },

  /** the end. Caught: the gears come back and mesh over the sum, each strikes more into it, rays behind it, the words under it; then all of it dives into the emerald */
  last: {
    at: 0.06, most: 8, stay: 1.75, allStay: 3.5, awayS: 0.5, y: 0.5,
    /** the caught gears over the sum (gears/train.ts), units from its middle: how wide one is at the most, the room of them all, the round of the arch, where the
     *  lowest tooth is; the teeth, how near two middles are (a share of the width); one comes in `s`, the next so much later: quicker and quicker, the last one is waited for */
    train: { d: 215, room: 1050, r: 860, foot: -128, teeth: 14, mesh: 0.925, /** how much higher every second one stands, half of it, a share of its width */ zig: 0.17, s: 0.34, lag: [0.18, 0.09] as Pair, wait: 0.13, counter: 270, from: 0.2, near: 0.5, sag: 190, wide: 1.4, turns: 5,
      /** a bite: how it springs, the kick it gives the train, how soon that is over, its light */ over: 0.2, hz: 24, damp: 9, spin: 0.55, kick: 5.5, calm: 5, hotOut: 5, flash: 0.75, hoop: 1.1, streaks: 5, blow: [0.35, 0.7] as Pair,
      /** the way into the emerald: they run faster, the last so much later, aside */ rush: 60, late: 0.5, bow: 150, end: 0.12, /** the leap to the whole: they race; the crown sits down on them: how deep, from the middle outwards, s */ race: 26, dip: 26, dipLag: 0.045, dipS: 0.3, shade: { tint: 0x3c1602, a: 0.55, x: 8, y: 20 } },
    /** the soft brown behind the numbers: warm, else the yellow under it turns green */ shade: { tint: 0x3a1802, a: 0.66, kx: 9.4, ky: 3.3 },
    digits: { k: 1.22, /** the widest it stands */ room: 965, squash: 0.055, squashHz: 25, squashDamp: 9, gap: 24, plus: 160, pct: 245, land: 0.08, landS: 0.4, lit: 0.5, breath: 0.02, hz: 5 },
    /** all eight: «+40 %» stands, trembles hotter and hotter while the light draws in and the gears race, runs up and leaps to «100 %», here and on the arch at once */
    leap: { at: 1.06, from: 0.35, shiver: 9, hz: 70, swell: 0.07, hot: 0.4, draw: 0.45, /** what it runs through, how long each stands */ run: [55, 70, 85], runS: 0.085 },
    /** the words under the sum and the line under them */
    words: { y: 250, at: 0.2, /** all eight: after the leap */ allAt: 1.5, allLine: 1.72, slam: 1.05, line: 362, lineK: 0.56, w: 980, lineAt: 0.42, s: 0.3, from: 0.3, over: 1.6 },
    /** the light is behind the gears, over the numbers */ sky: -215, tint: 0xffdfa8, rays: { k: 2.5, a: 0.56, turn: 0.28, inS: 0.07 }, glow: { k: 11, a: 0.42 }, burst: { k: 1.9, a: 0.4, turn: 0.4, /** without it its heart goes green-yellow */ tint: 0xffc48c },
    /** a blow on it: all its light bursts out from behind it, so much bigger, and settles (a s); before it only the hoop. The sum stays clean: sparks and coins fly from its two ends */
    blow: { pop: 1.15, out: 6.5, hoop: 4, side: 500 },
    crown: { /** it comes up from behind the gears and sits down on them */ y: -505, k: 1, from: -240, small: 0.5, at: 1.26, s: 0.34, over: 2.6, ring: 0.09, ringHz: 26, ringDamp: 8 },
    twinkle: { every: 0.11, w: 520, h: 230, size: 60, sizeMax: 130, life: 0.45, fade: 4, turn: 2.4 },
    streaks: 28, coins: 20, rain: 1.6, /** the coins fall at the sides, so wide */ side: 0.15, fire: { every: [0.26, 0.55] as Pair, x: 430, y: 700, k: [0.5, 1.15] as Pair, hoop: 1.5, streaks: 8 }, dive: { back: 0.1, spin: 0.5, end: 0.06 }, gem: { flash: 1.7, streaks: 16, turn: 6 },
  },
  /** the glove: where its finger tip is in the picture; a poke lasts `every` s and its shares: it hangs, drops, presses, lifts off */
  hand: { k: 1, ax: 0.012, ay: 0.985, every: 0.7, from: 0.26, hit: 0.44, deep: 0.5, lift: 0.6, free: 0.74, dx: 118, dy: -132, sink: 12, swing: 0.1, bend: 0.08, near: 0.14, squash: 0.06, over: 1.5, inS: 0.14, outS: 0.1,
    shadow: { color: 0x1c0a02, dx: 52, dy: 70, least: 0.14, a: 0.55, far: 0.25 },
    /** «Лови шестерёнки»: nobody has caught any so long after the burst: it shows how; how quickly it follows its gear */
    late: 0.95, again: 0.75, small: 0.72, follow: 22, turn: 0.52 },
  /** nobody caught any: they fly past the player, the words are thrown after them, hang and lean back into the dark */
  sigh: { at: 0.5, stay: 1.42, outS: 0.34, y: 0.47, streaks: 8, shake: 7, drop: 16, small: 0.86, sink: 40 },
} as const;
