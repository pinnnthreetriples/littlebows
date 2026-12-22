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
/** of the pieces whose size the scene counts with */
const counted = { rl_sc_podium: [1354, 547], rl_sc_sign: [1511, 484], rl_sc_btn: [1484, 302], rl_sc_btn2: [1064, 196], rl_sc_wheel: [1217, 1197] } as const satisfies Partial<Record<ArtName, readonly [number, number]>>;
const size: Partial<Record<ArtName, readonly [number, number]>> & typeof counted = {
  ...counted,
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
  rl_sc_arch: [1170, 352], rl_sc_box: [661, 369], rl_sc_lid: [695, 305], rl_sc_open: [664, 444], rl_sc_lock: [400, 395], rl_sc_back: [964, 855], rl_sc_floor: [964, 325],
  rl_beam: [128, 256], rl_sc_video: [570, 560],
  rl_vs_tape: [900, 746], rl_vs_tape_b: [900, 746], rl_vs_film: [207, 250], rl_vs_window: [560, 499], rl_vs_dial: [400, 400], rl_vs_keep: [500, 500], rl_vs_sell: [500, 500], rl_vs_gear: [500, 500], rl_vs_clamp: [500, 473], rl_vs_flare: [560, 560], rl_vd_burst: [560, 560],
  pc_play: [180, 215], rl_vd_smoke0: [256, 256], rl_vd_smoke1: [256, 256], rl_vd_smoke2: [256, 256], rl_vd_smoke3: [256, 256],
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
    tick: 0.25, follow: 12, darkRate: 9, onRate: 22, offRate: 10, glowRate: 8, glow: 0.5, dim: 0.35, lamp: 0.8,
    /** the emerald in a row ends it, but not right after the start nor when a finger slipped off the reels; no new spin and no window under a drumming finger */
    guard: { start: 0.5, slip: 0.35, again: 0.6, hands: 0.5, handsMost: 1.5 }, rowPause: 0.5,
    cover: { archR: 13, deskR: 21, color: "rgba(42,8,6,.85)", shine: "rgba(255,217,160,.35)", sx: -0.3, sy: -0.35, sr: 0.22 },
    emerald: { k: 5, tint: 0x5dff9a }, zoneFoot: 120, wave: { s: 0.35, span: 13, k: 0.5 },
    streak: { x: [295, 586, 876], w: 0.75, h: 0.01, tint: 0xffc040, stage: 0.9, rest: 0.18, stageS: 0.5, full: 0.55, fullS: 0.6, offS: 0.3 },
    ring: { n: 6, r: 100, line: 12, pad: 8, color: "#ffe9a8", from: 0.4, to: 1.25, s: 0.32, a: 0.9 },
    /** a tap: the field jolts, the reels leap forward `surge` cells a second, the gear ring jumps `teeth` teeth on its spring, the emerald is punched */
    tap: { y: 12, s: 0.18, surge: 4.5, teeth: 2.4, punch: 0.13, punchS: 0.26 }, tickTeeth: 0.5, spring: { stiff: 520, damp: 17 },
    hit: { back: 5, backS: 0.24, press: 0.84, pressS: 0.2, upK: 0.24, upS: 0.55, y: 26, s: 0.42, turns: 2, turnS: 1.2, flash: 1, flashS: 0.8 },
    /** a plate: width, height, how far from the middle of the field it stands (a share of the field's height) */
    plates: { hint: [760, 124, 0.02], more: [380, 130, 0.3], go: [460, 130, 0.3], peak: [1010, 196, -0.02], lasts: [900, 108, 0.2] }, pad: 110,
    showS: 0.3, from: 0.4, peakFrom: 1.6, hideS: 0.15, stageHold: 0.5, peakHold: 0.72, rowHold: 1.05, blink: 0.08,
    /** what a tap and the winding look like (games/reels/windFx.ts) */
    fx: {
      /** under the finger: a cog stamped into the paper, the winding key twisting on it, a gold ring running out, small gears and stars thrown */
      stamp: { n: 5, s: 0.3, k: 1.05, small: 0.55, from: 0.45, over: 1.22, inS: 0.1, turn: 1.5, keyK: 0.95, keyTwist: 16, shadow: 0x3a1208, shadowA: 0.42, shadowDy: 16, out: 0.45 },
      shock: { r: 100, line: 16, edge: 6, pad: 10, gold: "#ffd34d", rim: "#7a1226", from: 0.55, to: 1.75, s: 0.26 },
      shard: { arts: ["rl_star", "rl_gear_g", "rl_star", "rl_gear_c"], n: 6, vMin: 480, vMax: 920, sizeMin: 66, sizeMax: 108, lifeMin: 0.34, lifeMax: 0.55, g: 2300, drag: 1.4, spin: 9, fade: 4, lift: 320 },
      /** a star flies from the finger to each of the two lamps the tap lights: its arc, its trail; the lamp bursts when it lands */
      fly: { n: 8, s: 0.22, arc: 240, k: 0.7, spin: 9, trail: 2.2, trailA: 0.85, tint: 0xffb52e },
      pop: { n: 8, s: 0.3, glow: 2.6, star: 1.15, tint: 0xffc445 },
      /** the crown round the emerald: a jewel a tap, gold, then amber, then ruby; the 4th, 8th and 12th are bigger (console units) */
      crown: { r: 322, from: 194, to: 346, size: 68, big: 1.32, pop: 1.1, popS: 0.3, rate: 10, beat: 0.1, beatHz: 3.2, rim: "#6b3306", gold: "#ffd873",
        off: ["#4a1c22", "#22070d"], on: [["#fffbd0", "#ffcc22", "#c77a00"], ["#fff0c0", "#ff8a1e", "#b43c00"], ["#ffd9d0", "#ff2f4e", "#8a0420"]] },
      /** two pairs of cogs rise from behind the console, higher and faster with each stage (none, a tap, 4, 8, full), and sink as the reels brake */
      cogs: { rise: [-200, 30, 80, 125, 170], speed: [0.6, 1.4, 2.4, 3.8, 9], x: 66, y: 70, k: 1.25, smallX: 222, smallY: 96, smallK: 0.78, kick: 7, damp: 4.5, stiff: 210, ease: 16, shadow: 0x2a0c14, shadowA: 0.5, dx: 10, dy: 14 },
      /** at a stage a band of light runs up the reels */
      sweep: { s: 0.42, h: 2.4, w: 12, a: 0.85, tint: 0xfff0b0 },
      /** the climax: the reels dim while the theatre draws breath, then a flash, a ring from the emerald, a fountain, rays behind the words */
      veil: { color: 0x1a0612, a: 0.5, inS: 0.2, outS: 0.14 }, flash: { color: 0xfff2c8, a: 0.45, s: 0.22 }, blast: { from: 1, to: 5.2, s: 0.36, a: 0.85 },
      fountain: { n: 26, vMin: 900, vMax: 1900, spread: 1.05, sizeMin: 70, sizeMax: 130, life: 0.85, g: 2600 },
      rays: { r: 360, n: 14, k: 1.55, turn: 0.9, color: "rgba(255,206,84,.95)", edge: "rgba(255,150,40,0)" },
      peak: { cogX: 470, cogK: 1.05, keyY: -168, keyK: 1.15, twist: 9, spin: 3.4 },
    },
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
  /** the console sinks out of sight under the discount */
  sink: { s: 0.42, wait: 0.42, more: 120 },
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
    n: 8, percent: 5, ready: 1, time: 3, every: 0.2, k: 0.93, touch: 150, clockK: 12, veilA: 0.66, inS: 0.25,
    topGap: 150, footGap: 140, over: 60, jitter: 25,
    jump: { side: 160, from: 0.5, growS: 0.3, growOver: 2.4 }, spin: 1.6, spinFast: 14,
    /** how the loose gears run (units a second): how near an edge they turn, how far outside they start, how much their pace differs */
    run: {
      wall: 105, out: 130, vary: 0.15, rim: 130,
      hop: { v: 430, g: 3400, high: [380, 700] }, roll: { v: 760, hop: 34, w: 9 }, wave: { v: 520, h: 190, w: 5.2, k: 14 },
      dart: { first: 260, far: [400, 600], every: [0.5, 0.75], k: 6.5, climb: 340 },
    },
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
    /** the gold of the little frame over a chest of the discount */
    frame: { gold: [[0, "#fff0a8"], [0.25, "#f4b838"], [0.7, "#b5680f"], [1, "#f2bd48"]] as Stops },
    /** the way everything is laid out for: the field's height; how far under its middle the video stands; a tap makes the way in so much quicker */
    think: 6, tall: 1280, down: 26, hurry: 3,
    /** the pieces of the video, cut one after another: how long each is on, how much bigger than the screen it is and grows, how far it slides, the flash of a cut */
    cut: { n: 5, s: 0.95, zoom: 1.12, grow: 0.22, slide: 0.03, flash: 0.5, flashS: 0.22 },
    /** the film window: the picture's square, the film under its holes, the lights that run down behind them, the jump between two pieces, the ▶ */
    card: {
      w: 560, h: 499, peek: 424, low: 11, base: "#0a2a86", baseIn: 18, baseR: 30, hole: 244, edge: 0.04, far: 205,
      run: { n: 3, w: 0.44, h: 1.1, speed: 0.55, tint: 0x5fd0ff, a: 1 }, jump: 14, flash: 0.55, flashTint: 0xbfe6ff,
      play: { x: 152, y: -142, k: 0.42, beat: 0.1, hz: 5 },
      back: { fill: [[0, "#1d4fd0"], [0.5, "#0f2f96"], [1, "#071a5c"]] as Stops, ring: "#f0b43a", line: 5, inset: 22, corner: 26, r: 96, star: 1.2 },
      wash: { k: 4.6, a: 0.55 },
    },
    /** the white light everything blue is tinted from (the reels' own glow is gold) */
    light: { r: 64, stops: [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,.62)"], [0.6, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]] as Stops },
    colors: { keep: 0x3f9bff, sell: 0xff4a63, blue: 0x4fb4ff, ice: 0xbfe6ff, gold: 0xffd27a, white: 0xffffff },
    /** the clock: a dial over the window, a lamp out every half a second */
    dial: { y: -262, k: 0.42, digit: 0.66, lamps: 12, r: 176, lamp: 0.62, inS: 0.34, tick: 1.12, hot: 1.3, hotAt: 2, hotTint: 0xff8a7a, tickS: 0.3 },
    /** the film that lies across the field behind the window: it goes with the finger, the holes and all */
    track: { k: 1.3, tile: 207, n: 7, inS: 0.42, from: 1500, tint: 0xb8c8ff, more: 1.5 },
    /** the two plaques: they beckon in turn */
    plaque: { x: 447, k: 0.48, icon: 0.95, key: 1.3, keyTurn: -0.6, hit: 260, glow: 6, shade: [5, 5], shadeA: 0.8, inS: 0.4, lag: 0.06, beckon: 0.08, hz: 4.2,
      tick: { x: 112, y: 112, r: 62, in: 50, gold: "#f2b233", blue: "#1663e8", line: 17 } },
    /** the swipe: how far it counts, a flick (units a ms, at least so far, the finger still moving), where a touch belongs to the phone */
    swipe: { far: 120, flick: 1, flickMin: 40, flickMs: 90, edge: 72, turn: 0.00055, lean: 0.0005, near: 0.42, away: 0.2, fade: 0.55, backS: 0.45, tap: 24, caught: 0.16, caughtS: 0.22 },
    hand: { k: 1.07, ax: 0.3, ay: 0.05, y: 60, reach: 105, go: 0.46, stay: 0.2, home: 0.34, rest: 0.35, wait: 0.35, lead: 1.5, fadeS: 0.15 },
    choice: { k: 1.16, light: 0.42, ready: 0.3, leaveS: 0.16 },
    veil: { color: 0x020824, a: 0.86, inS: 0.35, rest: 0.74, outS: 0.45 },
    rays: { r: 1050, a: 0.5, turn: 0.22 },
    back: { k: 2.1, a: 0.85, turn: -0.12 },
    /** a blow: the flash over the field, the flare, the rings, how the reels jump */
    blow: { flash: { a: 0.55, s: 0.24 }, flare: { from: 0.5, to: 2.5, s: 0.46, turn: 0.5 }, hoop: { from: 0.3, to: 4.6, s: 0.5, lag: 0.12, a: 0.95 }, shake: { y: 34, s: 0.5 } },
    dust: { arts: ["rl_vs_flare", "rl_star", "rl_vs_flare", "rl_gear_g"], tints: [0xbfe6ff, 0xffffff, 0x7fc4ff, 0xffffff], v: 1150, up: 380, g: 560, drag: 1.7, flip: 5, flipMax: 13, sway: 60, size: 26, sizeMax: 60, life: 2.1, fade: 2 },
    smoke: { up: 60, g: -90, drag: 3.2, turn: 1.6, size: 260, sizeMax: 480, life: 1.5, grow: 0.8, alpha: 0.75, fade: 1.3, tints: [0x9cc8ff, 0xffffff, 0x5f9cff] },
    /** the way in: the won pictures leap up out of the field; a film runs down over it like a fifth reel, brakes, hangs on the last frame's edge, falls into it; the
     *  window is stamped over the frame, the film tears off above and below */
    show: {
      icons: { n: 4, lag: 0.06, hopS: 0.2, hop: 1.35, s: 0.3, up: 1500, k: 0.85, sparks: { n: 2, size: 0.6, v: 160 } },
      tape: { w: 900, pitch: 746, drum: 0.51, bend: 1.4, narrow: 0.3, shade: { color: "6,10,40", a: 0.88, mid: 0.24 }, rows: 6, slots: 4, first: -1.35, stop: 11, picture: 1.14, smearV: 5.5, smearA: 0.85 },
      at: { run: 0.38, runS: 0.75, brakeS: 0.95, hang: 0.4, hangS: 0.24, fallS: 0.13, creep: 0.05, shiver: 0.006, shiverHz: 70 },
      gears: { x: 545, k: 0.86, from: 420, inS: 0.35, outS: 0.3, r: 215, sparks: { n: 2, size: 0.6, v: 380 } },
      lines: { n: 10, w: 0.16, h: 6, v: 3400, a: 0.55, gap: 500, xs: [40, 1120, 90, 1078, 16, 1150, 130, 1040, 66, 1100] },
      stamp: { s: 0.15, from: 2.5, k: 1.5, ring: 0.07, freq: 26, damp: 7 },
      clamps: { k: 0.9, from: 520, grip: 66, s: 0.13, stay: 0.55, outS: 0.25 },
      tear: { at: 0.05, s: 0.42, far: 1500 },
      title: { w: 900, k: 1.5, y: 545, at: 0.16, s: 0.26, from: 2.4, over: 2, sparks: { n: 16, size: 0.8, v: 380 } },
      stars: 34, sparks: { n: 40, size: 1.1, v: 1050 }, hero: 1.15, breath: 0.012, hz: 5, homeS: 0.46, dip: -0.12,
      land: { sparks: { n: 16, size: 0.8, v: 420 }, w: 420, y: 235, shake: 12, s: 0.25 },
    },
    /** both choices: it draws back, shoots into its plaque, the plaque takes the blow */
    into: { back: 46, backS: 0.13, s: 0.2, k: 0.16, spin: 0.35, pop: 1.75, popS: 0.3, power: 0.5, power2: 0.7, trackS: 0.42, track: 1700, sparks: { n: 22, size: 0.9, v: 620 }, stars: 10 },
    /** kept: the plaque turns over like a coin, coming to the middle, and flies off to the chat */
    keep: { x: 440, up: 90, s: 0.5, turns: 2, k: 1.9, hold: 0.24, goS: 0.4, pull: 90, toX: -330, drop: -320, end: 0.6, stay: 0.2, trail: { n: 3, size: 0.9, v: 160, r: 40 } },
    /** sold: the film winds itself round the plaque into a coil, tighter and tighter, and leaves a key */
    sell: {
      coil: { tiles: 72, cut: 2, w: 104, turns: 2.6, r: 400, rIn: 90, growS: 0.3, holdS: 0.12, tightS: 0.36, spin: 9, thin: 0.35, wave: 2 }, moveS: 0.4, shrink: 0.6, light: 0.8,
      key: 1.85, bornS: 0.36, over: 2.6, tilt: -2.4, sway: 0.09, swayHz: 9, hold: 0.62, flyS: 0.42, toX: 583, toY: 280, arc: 170, end: 0.3, whirl: 6.283, stay: 0.5,
      sparks: { n: 26, size: 1, v: 760 }, stars: 14, trail: { n: 2, size: 0.8, v: 130, r: 24 }, land: { n: 18, size: 0.9, v: 380 },
    },
    /** nobody chose: the lights go out, it turns faster and faster into a line of light, the line shuts into a point and there is only smoke */
    gone: { partS: 0.32, part: 520, spinS: 0.8, turns: 4, power: 2.4, k: 0.72, dark: 0x4a62b8, line: { w: 0.5, h: 7.5, s: 0.2, tint: 0xbfe6ff }, power2: 0.55, smoke: { n: 20, v: 900, r: 50 }, stars: 26, sparks: { n: 24, size: 0.9, v: 700 }, stay: 0.75 },
  },
  /** the discount: a curtain closes over the reels, behind it a small theatre with three chests of videos at the won price */
  sale: {
    n: 3, low: 220,
    /** the height it was laid out for; how much of a shorter phone the things give (the rest the gaps); how big they get at most */
    tallAt: 2202, give: 0.6, most: 1.04,
    /** the chests' feet under the arch; the floor's far edge over them */
    base: 1330, horizon: 130, back: { w: 964, h: 855, over: 40 }, dim: 0.15, dimS: 0.4,
    light: { k: 12, tint: 0x8a5cff, a: 0.75, breath: 0.25, w0: 1.6 },
    wheel: { y: 510, k: 0.84, pivot: [0.4995, 0.4879], tint: 0x8d78c8, turnS: 40 },
    beam: { x: 430, up: 60, w: 3.4, h: 256, a: 0.24, turn: 0.4, sway: 0.08, w0: 0.7, tint: 0xffdf9e }, motes: { n: 16, s: 9, k: 0.15, a: 0.85, sway: 26, tint: 0xffd98a },
    /** the round podium, in the pixels of its drawing: where the chests stand on it, its window (the video's picture and the price), its lamps */
    podium: { k: 0.82, surface: 97, window: 334, icon: [-252, 0.5], price: 62, priceK: 1.35, room: 470, mirror: 0.45, mirrorA: 0.2, lampK: 0.75,
      lamps: [[25, 121], [54, 141], [120, 158], [207, 172], [305, 183], [420, 190], [934, 189], [1048, 181], [1147, 171], [1233, 157], [1300, 138], [1329, 120]] as readonly (readonly [number, number])[] },
    /** a chest, in the pixels of its drawing, its foot at 0 */
    chest: { dx: 374, mid: 0.66, side: 0.55, midY: 34, sideY: -16, hit: [-340, -560, 680, 570], drop: 620, dustW: 260, wideK: 1.12, flatK: 0.82, shade: [5.4, 0.7, -8] },
    /** the lid turns by `swing`, rad: over a quarter its lining is seen */
    parts: { lid: -236, lidK: 0.955, lining: -338, swing: 2.5, edge: 0.03, lock: -152, lockK: 0.37, filmK: 1.35, glowY: -330, glow: 6.5 },
    /** a tapped chest: it hops, the lid flies back and the blurred video leaps out and hovers over it */
    look: { s: 0.42, lag: 0.12, glow: 0.85, k: 2.1, w: 300, h: 204, screenW: 276, screenH: 180, r: 26, hole: 18, y: -830, from: -300, inS: 0.62, outS: 0.2, spin: 0.5, side: 0.03, bob: 12, bobW: 2.3, wideK: 1.1, flatK: 0.86 },
    /** a bought one: its lock turns, the video leaps out bigger, stands for `showS` and shrinks into its sign, which stays */
    take: { lockS: 0.3, turn: 6.283, press: 0.8, k0: 0.4, k: 1.05, grow: 1.08, growS: 0.4, awayS: 0.24, rest: -600, glow: 0.6, lagS: 0.14, wait: 1.35 },
    /** the empty chests go before the bought videos have met */
    gone: { at: 0.3, s: 0.32, lag: 0.07 },
    /** the videos are bought: the balance runs down, they rise in a row, meet and are one clapper in a wheel of light, what was paid under the podium */
    bought: {
      gap: 34, y: 480, foot: 422, tint: 0xffa63a, wheel: 0x54418f, signS: 0.16, sayS: 0.3, ready: 0.75,
      pay: { at: 0.25, s: 0.85, inS: 0.2, pop: 1.35, popS: 0.4 },
      purse: { most: 6, x: -10, k: 1.12, room: 590, ink: 0x8a4a20 }, paid: { most: 4, k: 0.85, room: 900, at: 0.35, inS: 0.3 },
      up: { s: 0.5, lag: 0.07, dx: 372, dy: -270, k: 1.15, turn: 0.1 }, merge: { at: 0.14, s: 0.34, k: 0.4, turn: 1.6 },
      prize: { k: 0.94, from: 0.3, turn: -0.5, inS: 0.9, bob: 14, bobW: 1.9 }, count: { x: 230, y: 200, k: 1.8, step: 132, shade: 3.6, at: 0.3, inS: 0.4 },
      rays: { n: 14, w: 1.5, h: 3.5, short: 2.7, tint: 0xffb84a, w0: 0.16, inS: 0.7, from: 0.2 }, halo: { k: 7, a: 0.8, tint: 0xffa030 },
      flash: { from: 3, k: 16, s: 0.45, tint: 0xfff0c8 }, bangs: { n: 44, size: 1, v: 900 },
    },
    /** the sign that covers the arch's word, in the pixels of its drawing: where it stands in the arch, the glass and what is written on it, its
     *  lamps; it drops from `from` over it and shudders; the arch's own lamps that stay in sight beside it */
    sign: { k: 0.64, x: 585, y: 183, from: 620, at: 0.42, inS: 0.36, upS: 0.4, glassY: 344, glass: 960, titleK: 1.55, digit: 2, step: 150, gap: 44, lampK: 0.85, swing: 0.022, calm: 0.22, w0: 24, thud: { n: 26, size: 0.9, v: 560 }, thudW: 900, arch: [0, 7],
      lamps: [[59, 276], [129, 226], [198, 201], [269, 189], [467, 186], [560, 172], [954, 173], [1046, 186], [1239, 189], [1313, 201], [1387, 229], [1453, 276]] as readonly (readonly [number, number])[] },
    now: { y: 130, wide: 980, plateK: 0.54, plate: 450, beat: 1.045, beatS: 0.6 }, cross: { base: 1.05, x0: 0.53, hit: 150 },
    /** the buttons: the picture, how big */
    btns: {
      all: { art: "rl_sc_btn", k: 0.7 }, take: { art: "rl_sc_btn", k: 0.7 }, more: { art: "rl_sc_btn", k: 0.38 }, alone: { art: "rl_sc_btn", k: 0.54 },
      stay: { art: "rl_sc_btn", k: 0.38 }, back: { art: "rl_sc_btn2", k: 0.48 }, closeSale: { art: "rl_sc_btn2", k: 0.48 },
    } as const satisfies Record<string, { art: ArtName; k: number }>,
    bar: { y: 210, gap: 40, most: 1090, inner: 0.76, from: 50, inS: 0.35, outS: 0.15 },
    /** the sum of the opened chests, the full one struck out */
    price: { digit: 0.72, step: 51, star: 0.67, gap: 16, bar: "#ff3348", barH: 10, turn: -0.07, strikeS: 0.3, asideAt: 0.36, nowAt: 0.5, nowS: 0.34, from: 1.9, keepK: 0.66, keepA: 0.75, keepGap: 36 },
    /** how many, after a button's word */
    count: { k: 0.86, step: 62, gap: 22 },
    /** the curtain's net; how the hem hangs after the rail (a spring); the waves on its folds */
    curtain: { over: 18, net: [25, 13], hang: 1.4, half: 0.96, folds: 21, slant: 3.2, hz: 5.5, waveMost: 34, wave: 15, idle: 3, scallop: 14, lift: 34, liftMost: 90, hemMost: 1.03, pull: 95, drag: 9, tick: 0.008, most: 0.05, gone: 0.004,
      shade: { a: 0.6, w: 190, h: 1.5 }, dust: { rows: 7, burst: { n: 4, size: 0.7, v: 260 } }, shutS: 0.85, openS: 1.15, endS: 0.75, awayS: 1.05, pause: 0.32 },
    enter: { wait: 0.35, now: 0.6, fadeS: 0.2, chest: 0.35, chestGap: 0.16, chestS: 0.3, settleS: 0.6, strike: 1.45, bar: 1.35, ready: 2.3 },
    burn: { goS: 0.28, waitS: 0.55 }, bangs: { n: 10, size: 0.8, v: 330 }, bangY: 380,
  },
} as const;
