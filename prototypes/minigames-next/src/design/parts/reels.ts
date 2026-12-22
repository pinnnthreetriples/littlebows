// The look of «Барабаны» (scenes/reels.ts, games/reels/): the arch with the counter, four paper reels, the gold console with the
// emerald. Sizes are units of a stage 1170 wide (three to a CSS px of a 390 px phone), the console's own ones of a drawing 2000 wide
// (`console.k` of a stage unit each), times in seconds, turns in radians.
import type { ArtName } from "../art";
import { ease } from "../tokens";

/** the eight symbols, in the order of nothing in particular */
export const SYMBOLS = ["bird", "seven", "fan", "gram", "horse", "key", "rose", "masks"] as const;
export type Sym = (typeof SYMBOLS)[number];
/** [time in the call, value]: read by fx/curves.ts `keyed` */
type Keys = readonly (readonly [number, number])[];

/** How big each picture stands on the stage at scale 1, units. */
const size: Partial<Record<ArtName, readonly [number, number]>> = {
  rl_top: [1170, 352], rl_cell: [96, 108], rl_dw: [1400, 130], rl_paper: [292, 32], rl_shade: [128, 128], rl_glow: [128, 128],
  rl_base: [2000, 797], rl_gem: [450, 450], rl_ring: [580, 580], rl_arrow: [240, 255], rl_plate: [302, 146], rl_star: [114, 116], rl_ticket: [124, 112], rl_smoke: [256, 256], rb_star: [240, 226], ic_discount: [251, 260],
  rl_btn_minus: [186, 186], rl_btn_plus: [186, 186], rl_btn_fast: [344, 191], rl_btn_auto: [287, 191],
  rl_i_minus: [106, 34], rl_i_plus: [103, 102], rl_i_fast: [89, 125], rl_i_auto: [149, 147], rl_dl: [1000, 130],
  rl_s_bird: [520, 546], rl_s_seven: [267, 283], rl_s_fan: [281, 276], rl_s_gram: [259, 299], rl_s_horse: [271, 331], rl_s_key: [255, 293], rl_s_rose: [244, 387], rl_s_masks: [283, 265],
  rl_s_bird_b: [255, 378], rl_s_seven_b: [267, 393], rl_s_fan_b: [281, 386], rl_s_gram_b: [259, 409], rl_s_horse_b: [271, 441], rl_s_key_b: [255, 403], rl_s_rose_b: [244, 497], rl_s_masks_b: [283, 375],
  rl_tail: [205, 241], rl_leg_b: [144, 184], rl_leg_f: [155, 197], rl_wkey: [167, 199], rl_body: [365, 395], rl_gear_g: [83, 83], rl_gear_c: [52, 52], rl_wing: [232, 195],
  rl_big_g: [220, 220], rl_big_c: [220, 220],
  rl_head: [175, 172], rl_beak_l: [88, 35], rl_beak_u: [86, 64], rl_velvet: [600, 1200],
  rl_frag0: [400, 250], rl_frag1: [400, 250], rl_frag2: [400, 250], rl_frag3: [400, 250], rl_frag4: [400, 250],
  rl_curtain: [221, 820], rl_podium: [700, 146], rl_lamp: [130, 180], rl_beam: [128, 256], rl_rim: [400, 201],
  ch_box: [400, 272], ch_lid: [400, 179], ch_crown: [120, 108], lk_body: [79, 80], lk_shackle: [40, 52], lk_hole: [31, 32],
  ic_video: [260, 255], nt_key: [240, 126], cx_base: [110, 112], cx_x: [88, 87], hd_hand: [112, 140],
};

/** One part of the nightingale: its picture, its corner on the drawing, the point it turns about. */
const bird = {
  /** the middle of the drawing: where the whole symbol's picture has its own */
  pivot: [305, 307],
  tail: ["rl_tail", 356, 335, 385, 362], legB: ["rl_leg_b", 77, 353, 200, 370], legF: ["rl_leg_f", 151, 363, 285, 385],
  stem: { at: [322, 238], turn: 0.6, pic: ["rl_wkey", 293, 56, 322, 238] },
  body: ["rl_body", 73, 50, 255, 430], g1: ["rl_gear_g", 195, 219, 236.5, 260.5], g2: ["rl_gear_c", 241, 282, 267, 308], wing: ["rl_wing", 270, 220, 306, 256],
  neck: [190, 185], head: ["rl_head", 92, 38, 179, 124], low: ["rl_beak_l", 49, 103, 130, 116], up: ["rl_beak_u", 53, 59, 130, 100],
  /** the beak shut */
  shut: { low: 0.28, up: -0.2 },
  /** the small gear turns so much faster than the big one */
  gearK: 1.6,
  /** at rest one of them looks round and flutters now and then */
  twitch: {
    time: 1.3, every: 3.2,
    neck: [[0, 0], [0.1, 0], [0.32, -0.1], [0.55, -0.1], [0.8, 0.1], [1, 0.1], [1.25, 0], [1.3, 0]] as Keys, wing: [[0, 0], [0.5, 0], [0.64, -0.28], [0.88, 0], [1.3, 0]] as Keys,
    tail: [[0, 0], [0.3, 0], [0.42, -0.09], [0.54, 0], [0.66, -0.09], [0.78, 0], [1.3, 0]] as Keys,
  },
  /** how many can be awake at once */
  most: 3,
} as const;

/** a gold pill and its glass: [offset, colour] from the top down */
type Stops = readonly (readonly [number, string])[];
const tones = {
  green: [[0, "#37e07a"], [0.5, "#0c9a47"], [1, "#046030"]], ruby: [[0, "#e0465c"], [0.5, "#a01230"], [1, "#5c081c"]], dark: [[0, "#3a1424"], [1, "#1c0712"]],
} as const satisfies Record<string, Stops>;
export type Tone = keyof typeof tones;

/** a handful of small lights: `r` how far they start from the point */
export interface Burst { readonly n: number; readonly size: number; readonly v: number; readonly r?: number }

/** a thing at its own size: where every pop, press and leap ends */
export const ONE = { x: 1, y: 1 } as const;

export const reelsLook = {
  size, bird,
  stage: {
    w: 1170,
    /** the stage is as wide as the screen, or this share of its height */
    ratio: 0.64,
    /** the background over the arch and at the sides: the colour of the arch's own top */
    back: 0x1d0126,
    /** under the console on a phone with a round bottom: as much of the safe area as this, px, is left to the console's foot */
    foot: 12, footColor: 0x5a2a08,
    /** the pictures drawn by code are this fine: units to a CSS px of the bake */
    bake: 3,
  },
  /** the middles of the reels, their edges */
  cols: [146, 441, 731, 1024], edges: [0, 291, 586, 876, 1170],
  top: 330,
  paper: { above: 60, /** the light on the round of the drums, from the top down */
    shade: [[0, "rgba(28,6,24,.92)"], [0.07, "rgba(40,12,26,.66)"], [0.17, "rgba(66,28,20,.26)"], [0.3, "rgba(80,40,20,0)"], [0.36, "rgba(255,250,232,.1)"], [0.43, "rgba(255,252,240,.16)"], [0.5, "rgba(255,250,232,.07)"], [0.6, "rgba(80,40,20,0)"], [0.78, "rgba(66,28,20,.24)"], [0.92, "rgba(40,12,20,.62)"], [1, "rgba(28,6,16,.85)"]] as Stops,
    /** between two drums: their gold hoops and the dark slit */
    slit: { w: 54, stops: [[0, "rgba(60,24,10,0)"], [0.2, "rgba(60,24,10,.4)"], [0.21, "#7a4310"], [0.26, "#ffe08a"], [0.33, "#d08a22"], [0.4, "#6a3208"], [0.41, "#160409"], [0.59, "#160409"], [0.6, "#8a4a10"], [0.66, "#ffe9a4"], [0.73, "#d9952c"], [0.79, "#7a4310"], [0.8, "rgba(60,24,10,.4)"], [1, "rgba(60,24,10,0)"]] as Stops }, shadeUp: 10, shadeDown: 165, shadeH: 256,
    /** the silk's woven pattern, one square of it a row; a gold thread with a bead parts the rows */
    silk: { h: 290, ink: "rgba(150,88,30,.2)", fill: "rgba(170,104,40,.1)", light: "rgba(255,250,232,.5)", line: 3, waist: 0.2, inner: 0.72, leaf: 0.2,
      thread: [[0, "rgba(178,112,34,0)"], [0.2, "rgba(178,112,34,.55)"], [0.5, "rgba(214,150,52,.9)"], [0.8, "rgba(178,112,34,.55)"], [1, "rgba(178,112,34,0)"]] as Stops, threadH: 3, bead: 9, beadRim: "#8a4f12", beadGold: "#ffd873", studs: 4, studX: 30, stud: 5 } },
  symbol: { w: 268, h: 0.84, k: 0.94, shadeX: 6, shadeY: 0.43, shadeW: 118, dim: 0x625a80 },
  reel: {
    /** seconds between the starts of neighbours; the pull back, cells and s; the run up; the way the brake takes (s of the run's speed), its overshoot */
    gap: { normal: 0.08, quick: 0.03 }, pull: 0.34, pullS: 0.17, upS: 0.22, smearFrom: 0.8, brakeS: 0.52, brakeK: 4.7, over: 1.7, least: 0.4,
    /** the drum: how far a cell turns it, rad; where it is out of sight; how much a symbol turned away narrows; the silk while it runs */
    drum: { turn: 0.42, edge: 1.35, narrow: 0.3, smear: 0.35 },
    /** the result crossed for the first time (a share of the brake): the blow; the symbols flatten under it and come back */
    hit: 0.3704, squash: { x: 0.09, y: 0.13, s: 0.22 },
    /** the smeared picture is drawn out by the speed: from `from` cells a second to `to` */
    stretch: { from: 10, to: 36, k: 0.85 },
    /** the result is written into the strip this many cells above the picture */
    ahead: 5.5,
    /** a blaze runs down the drum that has struck */
    blaze: { w: 2.3, h: 0.011, a: 0.75, s: 0.45, tint: 0xffc766 },
    thud: { y: 13, last: 22, s: 0.3 }, thudSparks: { n: 8, size: 0.5, v: 190, r: 120 }, thudUp: 70,
  },
  /** «Завод»: taps on the turning reels wind the theatre up. A tap clicks the gear, lights the next pair of the 24 lamps (from the emerald out
   *  along the console, then up the arch to the ruby) and speeds the reels; the twelfth is «ПОЛНЫЙ ЗАВОД!». The result does not depend on it. */
  wind: {
    full: 12, stages: [4, 8], quiet: 0.6, drain: 3, base: 25, perTap: 1.25, top: 36, peak: 40, wound: 34, fadeAfter: 0.3, fade: 4,
    /** when the first reel brakes (s from the start) and the gap to the next ones: a spin of its own, a plain one of a row, a wound row, the quick mode */
    first: 2.1, plain: 1.15, gap: 0.41, woundFirst: 0.67, woundGap: 0.28, quickFirst: 0.52, quickGap: 0.09,
    /** the result has not come from the server yet: the reels run at least so long after it */
    grace: 0.35,
    /** three alike stand on a line: the fourth reel runs on, slower, and everything looks at it */
    tense: { s: 0.95, seven: 1.35, quick: 0.35, v: 14, rate: 5, others: 0.62, beam: { w: 2.5, h: 0.011, tint: 0xffb347, low: 0.35, high: 0.6, hz: 15, fade: 6 }, pulse: 0.07, tickFrom: 0.17, tickTo: 0.07 },
    keep: 1, latest: 5, show: 0.85, hintAt: 0.5, hintLeast: 1.5, hintMost: 6, lazy: 3, minTap: 0.08, lockAt: 0.25, end: 0.15,
    tick: 0.25, follow: 12, ringRate: 22, darkRate: 9, onRate: 22, offRate: 10, glowRate: 8, glow: 0.5, dim: 0.35, lamp: 0.8,
    /** the emerald in a row ends it, but not right after the start nor when a finger slipped off the reels; no new spin and no window under a drumming finger */
    guard: { start: 0.5, slip: 0.35, again: 0.6, hands: 0.5, handsMost: 1.5 }, rowPause: 0.5,
    cover: { archR: 13, deskR: 21, color: "rgba(42,8,6,.85)", shine: "rgba(255,217,160,.35)", sx: -0.3, sy: -0.35, sr: 0.22 },
    emerald: { k: 5, tint: 0x5dff9a }, zoneFoot: 120, wave: { s: 0.35, span: 13, k: 0.5 },
    streak: { x: [295, 586, 876], w: 0.75, h: 0.01, tint: 0xffc040, stage: 0.9, rest: 0.18, stageS: 0.5, full: 0.55, fullS: 0.6, offS: 0.3 },
    ring: { n: 6, r: 100, line: 12, pad: 8, color: "#ffe9a8", from: 0.4, to: 1.25, s: 0.32, a: 0.9 },
    tap: { sparks: { n: 4, size: 0.6, v: 190 }, y: 4, s: 0.12 }, stageSparks: { n: 5, size: 0.6, v: 170 }, fullSparks: { n: 8, size: 0.9, v: 340 },
    hit: { back: 2, backS: 0.15, press: 0.92, pressS: 0.13, up: ease.spring, upS: 0.5, y: 9, s: 0.3, turns: 2, turnS: 1.2, flash: 1, flashS: 0.8 },
    plates: { hint: [760, 124, -150], more: [320, 116, 0], go: [400, 116, 0], peak: [1000, 176, 0], lasts: [900, 108, 170] }, pad: 110,
    showS: 0.25, from: 0.5, peakFrom: 0.3, hideS: 0.15, stageHold: 0.5, peakHold: 0.72, rowHold: 1.05, blink: 0.08,
    hand: { k: 1.36, x: 700, y: 150, toX: 610, toY: 60, inS: 0.2, press: 0.82, pressS: 0.07, upS: 0.14, awayX: 660, awayY: 110, awayS: 0.16, pokeX: 600 },
  },
  arch: {
    counter: { x: 583.5, y: 270, most: 6, step: 103, digit: 0.78, roll: 108, dy: 1, h: 108, open: 0.42, shut: 0.22, gear: 0.56, gearX: 24, gearY: 3, gearR: 24, spin: 110, openEase: ease.pop, icon: 78, dropS: 0.45, dropGap: 0.1, minOpen: 0.02 },
    openSparks: { n: 4, size: 0.45, v: 110 }, doneSparks: { n: 14, size: 0.8, v: 230 }, doneW: 610,
    bulbs: [[48, 229], [125, 195], [208, 171], [296, 153], [868, 152], [956, 173], [1044, 196], [1121, 229]], bulb: 0.95,
  },
  /** the digit strips: one digit's box; the signs after 9 on the counter's one */
  digit: { w: 100, h: 130, signs: "−%+×" },
  bulbs: { base: 0.12, amp: 0.75, power: 3, speed: 2, step: 0.8, calm: 1.6, spin: 5, win: 9 },
  console: {
    k: 0.585, h: 857, baseY: 60, over: 72,
    bulbs: [[244, 203], [323, 197], [408, 187], [494, 169], [574, 143], [651, 101], [732, 64], [822, 44]], bulbK: 1.066, bulb: 1.5,
    /** a number: its middle when it has one digit, how much room it has in digits, its window */
    drums: {
      stars: { left: 224, y: 443, fit: 3.5, n: 6, step: 61, digit: 0.98, from: 342, to: 540 },
      bet: { left: 350, y: 696, fit: 2.3, n: 3, step: 62, digit: 0.92, from: 594, to: 794 },
      tickets: { left: 1589, y: 443, fit: 2.6, n: 3, step: 61, digit: 0.98, from: 342, to: 540 },
    },
    roll: 170, rollS: { stars: 0.8, bet: 0.35, tickets: 0.35 },
    icons: { star: [134, 442, 1], bet: [286, 696, 0.8], ticket: [1490, 442, 1] },
    gem: { x: 1000, y: 466, r: 285, hitY: 450, down: 0.93, downS: 0.07, upS: 0.3 },
    arrow: { x: 1000, y: 462, k: 1.08, ax: 0.54, ay: 0.504, s: 0.9 },
    teeth: 30,
    flash: { x: 1000, y: 440, k: 4.6, tint: 0x8dffb0, press: 0.75, pressS: 0.5, idle: 0.35, idleS: 1.1 },
    plate: { x: 1000, y: 749 },
    lamps: { n: 10, row: 5, dx: 46, dy: 44, one: 1.5, size: 34, glow: 0.62, offS: 0.3, popS: 0.35, rim: "#8a4a12", off: "#2c0d10", on: ["#fff6d0", "#ffd45c", "#f0a01e"] },
    /** picture, sign, the sign's shift, place, the touch zone (x, y to x, y) */
    buttons: {
      minus: { art: "rl_btn_minus", sign: "rl_i_minus", dx: 0, x: 151, y: 695, zone: [0, 574, 300, 857] },
      plusB: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, x: 590, y: 695, zone: [442, 574, 752, 857] },
      plusS: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, x: 558, y: 441, zone: [12, 318, 672, 566] },
      plusT: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, x: 1852, y: 441, zone: [1328, 318, 1988, 566] },
      fast: { art: "rl_btn_fast", sign: "rl_i_fast", dx: 24, x: 1454, y: 694.5, zone: [1255, 574, 1640, 857] },
      auto: { art: "rl_btn_auto", sign: "rl_i_auto", dx: 0, x: 1792.5, y: 694.5, zone: [1640, 574, 2000, 857] },
    },
    button: { down: 0.92, downS: 0.06, upS: 0.32, up: ease.popStrong, tint: 0xd8b890, lampW: 1.5, lampH: 1.7, lit: 0.95, rest: 0.5, breath: 0.8, offS: 0.25, call: 0.9, callS: 1.4, autoTurnS: 3 },
    hop: { k: 1.35, s: 0.5, ease: ease.spring },
    /** the console behind a stage or a video */
    asleep: 0x8c8088, asleepS: 0.5,
  },
  /** the strip of the reels' field over the console and under it: how far the papers and the shade go */
  field: { down: 160, floor: 70 },
  /** spins in a row to choose from, one ticket each */
  packs: [1, 5, 10],
  flow: { clearS: 0.4, next: 0.7, nextQuick: 0.25, rest: 0.5, winS: 1.7, bigS: 3.6, big: 500, hold: 0.7, bigHold: 1.3, sale: 1.4, video: 0.5,
    /** the counter speaks when the light has come this far; a big win shows its line first; how fast a win goes */
    say: 1.25, bigLine: 1.7, offS: 0.2 },
  win: {
    glow: { tint: 0xff9d1c, w: 3.1, h: 3.4, cell: 420, high: 0.95, low: 0.5, inS: 0.3, breath: 0.5 },
    lines: 3, most: 16, sparks: { n: 9, size: 0.75, v: 330 }, shown: { n: 7, size: 0.6, v: 240 }, dusk: 0x1a0618, paper: 0x5a4886, duskS: 0.3,
    /** a winning symbol turns over (an odd number of half turns) and shows what was won, as big as `k` of its place; then it breathes */
    flip: { s: 0.85, turns: 5, k: 0.92, grow: 0.22, up: 34, edge: 0.05, beat: 0.035, sway: 0.07, w: 5 },
    prize: { stars: "rb_star", video: "ic_video", sale: "ic_discount" } satisfies Record<string, ArtName>,
    /** the gold frame round a winning place */
    frame: { w: 256, h: 360, r: 40, pad: 22, lines: [[20, "rgba(255,170,40,.28)"], [11, "#7a3d08"], [7, "#ffd35e"], [2.5, "#fffbe0"]] as readonly (readonly [number, string])[], k: 1, from: 1.4, s: 0.35, low: 0.65, high: 0.35, w0: 6 },
  },
  /** a big win has the screen to itself: a dark veil, rays, a title that slams in at each step of the sum, big digits, salvos from the sides */
  big: {
    veil: 0x12041a, veilA: 0.78, inS: 0.25, outS: 0.25, tiers: [0, 500, 1000], title: { y: -250, w: 1040, k: 1.5 }, digit: { y: 10, k: 2.1, most: 6, gap: -6, star: 1.7, starGap: 26 },
    /** the way to each step of the sum and the breath after it */
    stepS: 1.05, pauseS: 0.4, slam: { from: 1.9, s: 0.3, over: 2.4, fadeS: 0.08 }, kick: 0.16, kickS: 0.35, beat: 0.02, beatHz: 7,
    rays: { r: 1150, a: 0.55, turn: 0.35 }, light: { k: 11, tint: 0xff9a2c, a: 0.75 }, flash: { tint: 0xffc860, a: 0.3, s: 0.25 }, shake: { y: 18, s: 0.4 },
    salvo: { n: 16, side: 60, up: 480, vx: 900, vy: 1750, g: 1900, k: 105, life: 1.7 }, bangs: { n: 22, size: 1.1, v: 620 },
  },
  /** the won stars fly to the wallet */
  flock: { n: 10, s: 0.55, lag: 0.045, k: 0.95, end: 0.55, spread: 150, bow: 260, turn: 5, sparks: { n: 2, size: 0.5, v: 130 } },
  /** «Лови шестерёнки»: eight gears jump out of the machine, three seconds to tap them; each makes a prize of the next spin more likely */
  catch: {
    n: 8, percent: 5, ready: 1, time: 3, every: 0.245, k: 0.93, touch: 135, clockK: 12, veilA: 0.66, inS: 0.25,
    cols: [165, 585, 1005], topGap: 150, footGap: 140, over: 60, jitter: 25,
    jump: { s: 0.24, side: 160, up: 60, upMid: 260, over: 2.6, from: 0.5, growS: 0.3, growOver: 2.4 }, bob: { y: 7, w: 8, lag: 1.7 }, spin: 3.2, spinFast: 14,
    fly: { x: 585, y: 262, popS: 0.07, pop: 1.25, s: 0.33, end: 0.32 }, fall: { hopS: 0.16, hop: 50, g: 5200, vx: 130 },
    halo: { k: 3.4, tint: 0xffa52c, low: 0.5, amp: 0.25, w: 9 }, hub: { r: 30, rim: "#5a2508", glass: "#c4142e", glassR: 25, shine: "rgba(255,176,176,.9)", at: -8, shineR: 9 },
    plus: { edge: 130, up: 60, rise: 130, s: 0.6, fade: 0.2 }, sparks: { n: 9, size: 0.8, v: 330 }, arrive: { n: 6, size: 0.7, v: 220 }, arriveW: 260, all: { n: 30, size: 0.9, v: 420 },
    plates: { intro: [1060, 236, "ruby"], chance: [1060, 236, "ruby"], all: [1060, 236, "green"], none: [900, 150, "ruby"] }, line1: -30, line2: 52, pad: 110, digit: 0.62, step: 58, gap: 20,
    popS: 0.35, popFrom: 0.4, outS: 0.15, sayAt: { some: 0.45, none: 0.2 }, stay: { all: 1.9, some: 1.7, none: 1 }, awayS: 0.25,
  },
  /** the winning line: a ray of light with a white-hot heart; it whips through the symbols, then lights run along it */
  line: {
    /** the outer light, the tube, its heart */
    rays: [["255,150,20", "255,206,84", "255,252,226"], ["40,140,255", "120,214,255", "240,252,255"], ["214,60,255", "240,150,255", "255,240,255"]],
    tints: [0xffb52e, 0x5fb8ff, 0xe07bff],
    /** how the light falls off from the heart: [distance, share] */
    fall: { h: 128, w: 16, glow: 0.8, power: 2, tube: 0.17, heart: 0.08 },
    /** points along it; how far it comes past the edges; the bends' radius; its width; a line's run and the wait before the next one's */
    points: 96, past: 20, bend: 56, w: 150, run: 0.5, gap: 0.42,
    beat: { low: 0.78, amp: 0.22, w: 9 }, swell: { k: 1.1, s: 0.35 },
    runners: { n: 4, s: 1.15, sx: 1.7, sy: 0.34, core: 0.5, a: 0.95 }, head: 3.4, headS: 0.25,
    trail: { every: 0.016, burst: { n: 2, size: 0.6, v: 170 } },
  },
  /** sparks: the glow thrown about (units a second), the coins of a big win */
  spark: { art: "rl_glow", unit: 128, sizeMin: 0.6, sizeMax: 1.3, lifeMin: 0.4, lifeMax: 0.8, g: 160, lift: 0.6, fade: 3, drag: 1.6 },
  coins: { n: 46, k: 114, sizeMin: 0.5, sizeMax: 1.25, side: 60, vxMin: 80, vxMax: 560, vyMin: 1500, vyMax: 2500, g: 2100, flipMin: 9, flipMax: 16, life: 2.6, up: 330, fade: 4 },
  tones,
  /** a pill: shadow, gold rim, a dark groove, glass, a sheen on it */
  pill: { pad: 12, shadowDy: 8, shadow: "rgba(18,4,8,.55)", gold: [[0, "#ffeb9a"], [0.3, "#f2b233"], [0.7, "#b86c12"], [1, "#f0b840"]] as Stops, rim: 6, groove: "#5e2c0a", glass: 11, sheenX: 26, sheenY: 17, sheenH: 0.26, sheen: "rgba(255,255,255,.2)" },
  /** the won video plays in its own cell, a little nearer, for six seconds: led left it is taken, right it
   *  is sold for a key; nobody chose, it vanishes like a conjurer's card */
  film: {
    think: 6, w: 400, h: 264, rim: 26, reach: 62, side: 112, topGap: 48, floorGap: 20, foot: 70,
    frame: { gold: [[0, "#fff0a8"], [0.25, "#f4b838"], [0.7, "#b5680f"], [1, "#f2bd48"]] as Stops, r: 40, band: "#7a1226", bandIn: 6, bandR: 34, line: "#f0b43a", lineIn: 20, lineR: 24, holeR: 18, lamps: 20, lampR: 6, lampOff: 13, lamp: "#fff0b8", lampGlow: "rgba(255,190,80,.55)", glowR: 13 },
    clock: { r: 44, pad: 8, dy: 4, shadow: "rgba(26,5,8,.5)", gold: [[0, "#fff0a8"], [0.4, "#f0b034"], [1, "#a85c0c"]] as Stops, hole: 35, face: "#5a0c1e", digit: 0.52, tick: 1.18, hot: 1.4, hotAt: 2, hotTint: 0xff8a6a, tickS: 0.3 },
    halo: { tint: 0xffb040, a: 0.7, w: 8, h: 6.2, from: 3 },
    from: 246, flat: 0.02, openS: 0.26, comeAt: 0.34, comeS: 0.42, sideAt: 0.5, sideS: 0.32, ready: 0.82,
    /** the pieces of the video, cut one after another: how long each is on, how much bigger than the screen it is and grows, how far it slides, the flash of a cut */
    cut: { n: 5, s: 0.95, zoom: 1.12, grow: 0.22, slide: 0.03, flash: 0.5, flashS: 0.22 },
    /** the swipe: how far it counts, a flick (units a ms, at least so far, the finger still moving), where a touch belongs to the phone */
    swipe: { far: 110, flick: 1, flickMin: 40, flickMs: 90, edge: 72, turn: 0.0006, near: 0.32, away: 0.14, fade: 0.42, arrow: 16, backS: 0.35, tap: 24 },
    medal: { r: 82, shadeK: 2.9, shadeA: 0.85, pad: 14, dy: 8, shadow: "rgba(18,4,8,.5)", gold: [[0, "#fff0a8"], [0.35, "#f2b233"], [0.7, "#b0640f"], [1, "#f0b840"]] as Stops, groove: "#5e2c0a", grooveIn: 9, glassIn: 13,
      keep: [[0, "#3fd184"], [1, "#07582f"]] as Stops, sell: [[0, "#e04a63"], [1, "#740a22"]] as Stops, glow: 2.4, keepTint: 0x50ffa0, sellTint: 0xff7080, video: 0.323, key: 0.467, keyTurn: -0.6, hit: 200,
      tick: { x: 44, y: 44, r: 25, in: 20, gold: "#f2b233", green: "#0b7a43", line: 7 }, arrow: { x: 14, h: 20, w: 18, line: 9, edge: 17, color: "#ffdf7a", dark: "#4a0a12", pad: 14 } },
    hand: { k: 1.07, ax: 0.3, ay: 0.05, y: 34, reach: 78, go: 0.42, stay: 0.16, home: 0.32, rest: 0.35, wait: 0.15, lead: 1.7, fadeS: 0.15 },
    leaveS: 0.15, haloS: 0.3, into: { leanS: 0.09, at: 0.1, s: 0.3, turn: 0.3, k: 0.1, pop: 1.7, stay: 1.25 }, keep: { x: -160, turn: -0.5, s: 0.38, at: 0.3, stay: 0.15 },
    sell: { from: 0.42, key: 1.04, inS: 0.32, turn: -0.6, x: 583, y: 280, s: 0.4, at: 0.42, k: 0.3, stay: 0.6 },
    /** the card's back */
    back: { velvet: [[0, "#6a3fd0"], [0.5, "#3a1690"], [1, "#1c0854"]] as Stops, line: 5, r: 92, ring: "#f0b43a", star: 1.15, edge: 0.04 },
    /** nobody chose: a conjurer's trick. The card draws in its breath, turns over quicker and quicker as it shrinks, and is gone in a flash, a ring and a puff of smoke */
    trick: {
      breath: 0.16, swell: 0.1, s: 0.62, turns: 3, power: 1.8, k: 0.1, up: 34, tilt: 0.25,
      flash: { k: 9, from: 2, s: 0.34, tint: 0xfff0c8 }, ring: { from: 0.4, to: 4.2, s: 0.45, a: 0.95 },
      smoke: { n: 22, art: "rl_smoke", colors: [0xffffff, 0xe6d8ff, 0xfff1dc], size: 300, sizeMax: 520, v: 720, up: 90, drag: 3.4, g: -90, turn: 1.4, life: 1.3, grow: 0.9, alpha: 0.85, fade: 1.5 },
      stars: { n: 12, art: "rl_star", size: 26, sizeMax: 52, v: 760, lift: 260, g: 1100, life: 0.95 }, sparks: { n: 26, size: 0.9, v: 620 }, stay: 1.05,
    },
    bangs: { open: { n: 9, size: 0.7, v: 240 }, into: { n: 14, size: 0.8, v: 280 } }, backS: 0.25,
  },
  /** the discount: a curtain closes over the reels, behind it three chests with videos at the won price */
  sale: {
    n: 3, floor: 40, low: 150, back: [[0, "#12061f"], [0.5, "#3a1024"], [1, "#1a0712"]] as Stops, base: 0.665, tallAt: 1330,
    rays: { r: 1500, turnS: 60, a: 0.5 }, light: { k: 15, tint: 0xff8a4a, a: 0.6 }, dim: 0.12, dimS: 0.4,
    drape: { over: 140, h: 820, w: 0.62, x: 24, up: 40 }, lamp: { x: 470, y: 250, k: 0.95, beamA: 0.32, beamDx: 26, beamDy: 60, turn: 0.42, w: 3.4, h: 261 },
    podium: { k: 1.58, dy: 34 }, bulbs: { n: 13, x: 520, y: 48, dy: 60, from: 0.06, span: 0.88, k: 1 },
    chest: { dx: 372, mid: 0.94, side: 0.84, midY: 14, sideY: -6, least: 0.86, hit: [-190, -430, 380, 430], drop: 60, shade: [3.1, 0.55, -4] },
    /** the lid shut lies on the box and hides its inside; lifted over `behind` it goes behind the box */
    parts: { lid: -178, behind: -262, crown: -340, film: -270, filmK: 0.95, lock: -250, shackle: -26, body: 10, hole: 36, glowY: -230, glow: 6.4 },
    look: { lid: -282, lidTurn: -0.05, s: 0.3, glow: 0.9, w: 300, h: 204, screenW: 276, screenH: 180, r: 26, hole: 18, y: -470, from: -260, inS: 0.42, outS: 0.22 },
    take: { lid: -262, lidY: 0.72, crown: -520, filmFrom: -230, film: -400, rest: -360, k0: 0.6, k: 1.15, s: 0.5, lagS: 0.18, glow: 0.45, wait: 0.9 },
    sign: { y: 118, w: 770, h: 144, r: 34, glass: [[0, "#b3172e"], [0.5, "#7c0c22"], [1, "#450613"]] as Stops, rimW: 396, rimH: 168, digit: 1.02, step: 78, gap: 22, from: 420, inS: 0.7 },
    now: { y: 256, only: 82, w: 560, h: 84, beat: 1.045, beatS: 0.6 }, cross: { x: 1098, y: 88, base: 0.95, x0: 0.48, hit: 130, flipS: 0.5, flipEvery: 2.6 },
    tag: { y: 124, mid: 24, w: 280, h: 104, hit: 124 }, bar: { y: 128, h: 126, gap: 26, most: 1110, all: 860, more: 500, back: 520, alone: 640, stay: 520, close: 480, from: 50, inS: 0.35, outS: 0.15 },
    price: { digit: 0.62, big: 0.62, step: 44, star: 0.58, gap: 8, bar: "#ff3348", barH: 10, turn: -0.07, strikeS: 0.3, fadeS: 0.2, old: 0.5, fall: 26, fallAt: 0.62, nowAt: 0.78, nowS: 0.34, from: 1.9, wordGap: 26 },
    /** the curtain's net; how the hem hangs after the rail (a spring); the waves on its folds */
    curtain: { over: 18, net: [25, 13], hang: 1.4, half: 0.96, folds: 21, slant: 3.2, hz: 5.5, waveMost: 34, wave: 15, idle: 3, scallop: 14, lift: 34, liftMost: 90, hemMost: 1.03, pull: 95, drag: 9, tick: 0.008, most: 0.05, gone: 0.004,
      shade: { a: 0.6, w: 190, h: 1.5 }, dust: { rows: 7, burst: { n: 4, size: 0.7, v: 260 } }, shutS: 0.85, openS: 1.15, endS: 0.75, awayS: 1.05, pause: 0.32 },
    enter: { chest: 0.3, chestGap: 0.14, chestS: 0.4, now: 0.55, bar: 1, tag: 0.95, tagGap: 0.08, tagS: 0.2, strike: 1.2, strikeGap: 0.12, all: 1.3, ready: 2.1 },
    burn: { turn: 0.16, turnS: 0.25, fall: 2400, fallTurn: 0.6, fallS: 0.75, at: 0.6 }, bangs: { n: 9, size: 0.8, v: 290 }, bangY: 220,
  },
} as const;
