// The look of «Барабаны» (scenes/reels.ts, games/reels/): the arch with the counter, four paper reels, the gold console with the
// emerald. Sizes are units of a stage 1170 wide (three to a CSS px of a 390 px phone), the console's own ones of a drawing 2000 wide
// (`console.k` of a stage unit each), times in seconds, turns in radians.
import type { ArtName } from "../art";
import { ease } from "../tokens";
import { fieldSize } from "./reelsField";
import { topSize } from "./reelsTop";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

/** the eight symbols, in the order of nothing in particular */
export const SYMBOLS = ["bird", "seven", "fan", "gram", "horse", "key", "rose", "masks"] as const;
export type Sym = (typeof SYMBOLS)[number];
/** [time in the call, value]: read by fx/curves.ts `keyed` */
type Keys = readonly (readonly [number, number])[];

/** How big each picture stands on the stage at scale 1, units. */
/** of the pieces whose size the scene counts with */
const counted = { rl_sc_podium: [1354, 547], rl_sc_sign: [1511, 580], rl_sc_btn: [1484, 302], rl_sc_btn2: [1064, 196], rl_sc_btns: [1060, 302], rl_sc_btnd: [1060, 302], rl_sc_wheel: [1217, 1197] } as const satisfies Partial<Record<ArtName, readonly [number, number]>>;
const size: Partial<Record<ArtName, readonly [number, number]>> & typeof counted = {
  ...counted, ...fieldSize, ...topSize,
  rl_top: [1170, 352], rl_cell: [103, 112], rl_cell_glass: [103, 112], rl_axle: [120, 40], rl_lamp: [144, 144], rl_back: [76, 76], rl_dw: [1400, 130], rl_shade: [128, 128], rl_glow: [128, 128],
  rl_base: [2000, 797], rl_gem: [450, 450], rl_ring: [580, 580], rl_arrow: [240, 255], rl_plate: [302, 146], rl_star: [116, 116], rl_ticket: [124, 112], rl_smoke: [256, 256], rb_star: [240, 226], ic_discount: [251, 260],
  rl_btn_minus: [186, 186], rl_btn_plus: [186, 186], rl_btn_fast: [344, 191], rl_btn_auto: [287, 191],
  rl_i_minus: [106, 34], rl_i_plus: [103, 102], rl_i_fast: [89, 125], rl_i_auto: [149, 147], rl_dl: [1000, 130],
  rl_s_bird: [520, 546], rl_s_seven: [267, 283], rl_s_fan: [281, 276], rl_s_gram: [259, 299], rl_s_horse: [271, 331], rl_s_key: [255, 293], rl_s_rose: [244, 387], rl_s_masks: [283, 265],
  rl_s_bird_b: [255, 378], rl_s_seven_b: [267, 393], rl_s_fan_b: [281, 386], rl_s_gram_b: [259, 409], rl_s_horse_b: [271, 441], rl_s_key_b: [255, 403], rl_s_rose_b: [244, 497], rl_s_masks_b: [283, 375],
  rl_tail: [205, 241], rl_leg_b: [144, 184], rl_leg_f: [155, 197], rl_wkey: [167, 199], rl_body: [365, 395], rl_gear_g: [83, 83], rl_gear_c: [52, 52], rl_wing: [232, 195],
  rl_w_frame: [818, 1049], rl_tn_top: [508, 113], rl_tn_low: [508, 129], rl_tn_side: [70, 521], rl_w_horse: [271, 331], rl_w_pole: [61, 331], rl_w_masks: [283, 265], rl_w_merry: [156, 184], rl_w_petal: [44, 52],
  rl_head: [175, 172], rl_beak_l: [88, 35], rl_beak_u: [86, 64], rl_velvet: [600, 1200],
  rl_frag0: [400, 250], rl_frag1: [400, 250], rl_frag2: [400, 250], rl_frag3: [400, 250], rl_frag4: [400, 250],
  rl_sc_arch: [1170, 352], rl_sc_box: [661, 369], rl_sc_lid: [695, 305], rl_sc_open: [664, 444], rl_sc_lock: [400, 395], rl_sc_back: [964, 855], rl_sc_floor: [964, 325],
  rl_sc_video: [513, 570],
  rl_fm_frame: [864, 864], rl_fm_timer: [236, 236],
  rl_fm_video: [480, 533], rl_fm_clap_body: [560, 413], rl_fm_clap_arm: [588, 196], rl_fm_key: [760, 374], rl_fm_keep: [270, 270], rl_fm_sell: [270, 270],
  rl_fm_streak: [520, 77], rl_vs_flare: [560, 560], rl_vd_burst: [560, 560],
  pc_play: [180, 215], rl_vd_smoke0: [256, 256], rl_vd_smoke1: [256, 256], rl_vd_smoke2: [256, 256], rl_vd_smoke3: [256, 256],
  rl_bw_t0: [1020, 178], rl_bw_t1a: [482, 157], rl_bw_t1b: [482, 154], rl_bw_t1c: [617, 251], rl_bw_t2: [908, 104], rl_bw_board: [1130, 510], rl_bw_scroll: [204, 240], rl_bw_cloth: [600, 1200], rl_bw_crown: [355, 218], rl_bw_case: [1170, 785], rl_bw_h0: [1264, 422], rl_bw_h1a: [598, 273], rl_bw_h1b: [598, 269], rl_bw_h1c: [858, 492], rl_bw_h2: [1189, 385], rl_bw_plate: [1060, 565], rl_bw_rays: [720, 720], rl_bw_hoop: [360, 360],
  rl_bw_d0: [207, 260], rl_bw_d1: [207, 260], rl_bw_d2: [207, 260], rl_bw_d3: [207, 260], rl_bw_d4: [207, 260], rl_bw_d5: [207, 260], rl_bw_d6: [207, 260], rl_bw_d7: [207, 260], rl_bw_d8: [207, 260], rl_bw_d9: [207, 260],
  rl_bw_c0: [100, 100], rl_bw_c1: [100, 100], rl_bw_c2: [100, 100], rl_bw_c3: [100, 100], rl_bw_c4: [100, 100], rl_bw_c5: [100, 100], rl_bw_c6: [100, 100], rl_bw_c7: [100, 100],
  rl_video: [260, 255], rl_tag: [282, 190], rl_cut: [280, 40], rl_sc_card: [334, 268], rl_tag_minus: [165, 260], rl_tag_pct: [274, 260],
  rl_tag_d0: [207, 260], rl_tag_d1: [207, 260], rl_tag_d2: [207, 260], rl_tag_d3: [207, 260], rl_tag_d4: [207, 260], rl_tag_d5: [207, 260], rl_tag_d6: [207, 260], rl_tag_d7: [207, 260], rl_tag_d8: [207, 260], rl_tag_d9: [207, 260],
  rl_sl_blade: [176, 560], rl_sl_plaque: [1229, 342], rl_sl_x: [207, 260], rl_abc: [1170, 948], rl_sl_tube: [760, 64], rl_sl_fill: [760, 64], rl_sl_drape: [280, 855], rl_sl_cross: [180, 180],
  rl_pt_rim: [176, 86], rl_pt_side: [176, 108], rl_pt_band: [165, 84], rl_pt_ring1: [165, 165], rl_pt_hub: [124, 124], rl_pt_crown: [73, 55], rl_pt_screw: [40, 40], rl_pt_dial: [330, 123], rl_pt_blade: [189, 185],
  rl_ct_gear1: [283, 326], rl_ct_rim: [285, 285], rl_wd_plate: [690, 690], rl_wd_quarter: [540, 200], rl_wd_dial: [700, 700], rl_wd_gear: [470, 470], rl_wd_cog: [490, 490], rl_wd_pinion: [181, 181], rl_wd_wheel: [200, 200], rl_wd_spring: [306, 306], rl_wd_pawl: [196, 92], rl_wd_stone: [214, 214], rl_wd_key: [384, 212], rl_wd_shank: [84, 168], rl_wd_screw: [66, 66], rl_wd_lamp: [40, 40], rl_wd_chip: [34, 18], rl_ct_plus: [172, 260], rl_ct_pct: [294, 260], rl_ct_glove: [285, 300],
  rl_ct_w0: [700, 166], rl_ct_h0: [941, 407], rl_ct_w1: [1080, 129], rl_ct_h1: [1321, 370], rl_ct_w2: [1070, 175], rl_ct_h2: [1311, 416], rl_ct_w3: [960, 122], rl_ct_h3: [1201, 363], rl_ct_w4: [1060, 94], rl_ct_h4: [1301, 335], rl_ct_w5: [1080, 106], rl_ct_h5: [1321, 347],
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
    time: 1.3,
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

export const reelsLook = /* @__PURE__ */ skinned({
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
  /** big lights are drawn without their empty corners (games/reels/cut.ts): a round one on so many sides; the stage's beam, shares of its picture */
  cut: { sides: 8, beam: [[0.27, 0.03], [0.73, 0.03], [0.85, 0.5], [0.85, 0.78], [0.72, 0.98], [0.28, 0.98], [0.15, 0.78], [0.15, 0.5]] as readonly (readonly [number, number])[], /** the faint middle of a hoop nobody sees */ hoop: 0.4 },
  /** the middles of the reels, their edges */
  cols: [146.25, 438.75, 731.25, 1023.75], edges: [0, 292.5, 585, 877.5, 1170],
  top: 330,
  paper: { above: 60 },
  reel: {
    /** the least way of the brake, cells (how it moves: design/parts/reelsSpin.ts) */
    least: 0.4,
    /** the drum: how far a cell turns it, rad; where it is out of sight; how much a symbol turned away narrows */
    drum: { turn: 0.42, edge: 1.35, narrow: 0.3 },
    /** the result is written into the strip this many cells above the picture */
    ahead: 5.5,
  },
  /** «Завод»: taps on the turning reels wind the theatre up. A tap clicks the gear, lights the next pair of the 24 lamps (from the emerald out
   *  along the console, then up the arch to the ruby) and speeds the reels; the twelfth is «ПОЛНЫЙ ЗАВОД!». The result does not depend on it. */
  wind: {
    full: 12, /** lamps a tap lights */ perLamp: 0.75, stages: [3, 7], quiet: 0.8, drain: 2, base: 25, perTap: 1.1, top: 38, peak: 48, wound: 36, fadeAfter: 0.3, fade: 4,
    /** when the first reel brakes (s from the start) and the gap to the next ones: a spin of its own, a plain one of a row, a wound row, the quick mode */
    first: 2.9, plain: 1.15, gap: 0.41, woundFirst: 0.67, woundGap: 0.28, quickFirst: 0.52, quickGap: 0.09, /** a tap in the quick mode: they may brake now, but not before they have run */ quickLeast: 0.3, /** and then all but together */ quickSlam: 0.03,
    /** the result has not come from the server yet: the reels run at least so long after it */
    grace: 0.35,
    /** three alike stand on a line: the fourth reel runs on, slower, and everything looks at it */
    tense: { s: 1.5, seven: 1.95, quick: 0.55, v: 13, rate: 4 },
    keep: 1.15, latest: 9, /** the storm after it is wound to the top; how slow the reels go while it draws breath, how soon */ storm: 2.02, sink: 7, sinkRate: 7, /** the last reel is thrown first, then the clockwork comes */ hintAt: 0.5, hintLeast: 1.5, hintMost: 6, lazy: 3, minTap: 0.08, lockAt: 0.38, end: 0.06,
    tick: 0.25, follow: 12, darkRate: 9, onRate: 22, offRate: 10, glowRate: 8, glow: 0.5, dim: 0.35, lamp: 0.8,
    /** the emerald in a row ends it, but not right after the start nor when a finger slipped off the reels; no new spin and no window under a drumming finger */
    guard: { start: 0.3, slip: 0.35, again: 0.6, /** so long after the reels stand at the most */ over: 0.8, hands: 0.5, handsMost: 1.5 }, rowPause: 0.5,
    cover: { archR: 13, deskR: 21, color: "rgba(42,8,6,.85)", shine: "rgba(255,217,160,.35)", sx: -0.3, sy: -0.35, sr: 0.22 },
    emerald: { k: 5, tint: 0x9e6d2b }, zoneFoot: 120, wave: { s: 0.35, span: 13, k: 0.5 },
    streak: { x: [295, 586, 876], w: 0.75, h: 0.01, tint: 0xffc040, stage: 0.9, rest: 0.18, stageS: 0.5, full: 0.55, fullS: 0.6, offS: 0.3 },
    ring: { n: 6, r: 100, line: 12, pad: 8, color: "#ffe9a8", from: 0.4, to: 1.25, s: 0.32, a: 0.9 },
    /** a tap: the field jolts, the reels leap forward `surge` cells a second, the gear ring jumps `teeth` teeth on its spring, the emerald is punched */
    tap: { y: 3, s: 0.1, surge: 4.5, teeth: 2.4, punch: 0.13, punchS: 0.26 }, tickTeeth: 0.5, spring: { stiff: 520, damp: 17 },
    hit: { back: 5, backS: 0.34, /** the clockwork is in the stone: cells a second more */ leap: 12, press: 0.84, pressS: 0.2, upK: 0.24, upS: 0.55, y: 26, s: 0.42, turns: 6, turnS: 2.5, flash: 1, flashS: 0.8 },
    blink: 0.08,
  },
  arch: {
    counter: {
      x: 584.5, y: 269, most: 6, /** so many drums are always there */ least: 4, step: 103, digit: 1, roll: 116, dy: 1, h: 110, open: 0.42, shut: 0.22, spin: 110, openEase: ease.pop, icon: 92, dropS: 0.4, dropGap: 0.05, minOpen: 0.02, punch: { k: 1.12, s: 0.55 },
      /** a nought before the sum: how bright, its colour */ idle: 0.62, idleTint: 0xa88a6a,
      /** the gears on the shaft: how far from the drums and never farther than the bearing; the small one that bites into each; the shaft's pieces */
      gear: 0.82, gearX: 44, gearMost: 320, gearR: 30, pinion: { x: -33, y: -34, k: 0.62, ratio: 1.95, turn: 0.2 }, axle: { x: 264 },
      /** a drum comes after its number so quickly, `near`: it is there; at `blurAt` digits a s its digit is drawn out by `blur`; as it stops it swings `far` units, drum after drum */
      settle: { rate: 22, near: 0.012, /** never more digits behind it */ lead: 2, blurAt: 40, blur: 0.55, far: -24, w: 26, damp: 9, s: 0.5, lag: 0.045 },
    },
    bulbs: [[48.5, 224.5], [125, 191], [208, 167], [295.5, 148], [868, 148.5], [956.5, 168], [1043.5, 191], [1120, 225]], bulb: 1,
  },
  /** the digit strips: one digit's box; the signs after 9 on the counter's one */
  digit: { w: 100, h: 130, signs: "−%+×", /** how wide each digit of the console is in its box */ drum: [95, 56, 87, 88, 91, 85, 88, 83, 92, 88], /** how wide each painted digit is (rl_bw_d*, rl_tag_d*) without the clear edge of its box */ wide: [188, 98, 170, 172, 180, 166, 174, 159, 181, 174] },
  bulbs: {
    base: 0.12, amp: 0.75, power: 3, speed: 2, step: 0.8, calm: 1.6, spin: 5, win: 9, /** the arch's lamps are painted out: how bright each burns at the least, how much the figure adds */ arch: { base: 0.34, amp: 0.66 },
    /** what they play at rest: so many figures (games/reels/marquee.ts), s of its clock a figure, how long one melts into the next; rad a s, rad from the crown to the ends */
    marquee: {
      figures: 5, every: 5.6, melt: 0.9, own: 0.618, fall: { w: 3, step: 2.6 }, pairs: { w: 3.1, hard: 2.6 }, wave: { w: 1.5, wide: 0.75 }, twinkle: { w: 1.7, low: 0.12 },
      /** how often a second; shares of it: lit up to the crown, they stand till then, how long they go out */ fill: { hz: 0.36, up: 0.55, stand: 0.78, out: 0.16 }, /** s of its clock the light takes over the arch, over one lamp */ sweep: { s: 1.7, one: 0.9 },
    },
  },
  /** The way in: under the veil that goes off the arch comes down to its place, the console up to its own (never farther than the drums go under them).
   *  The drums hang so far over theirs and drop into them one after another: the first `at` s after the arch sets off, how long they fall, the spring they
   *  hang on then; the jolt of the last one. The way out: both go apart again while the veil comes */
  entry: {
    arch: 58, archS: 0.42, archEase: ease.pop, desk: 120, deskS: 0.4, lag: 0.05, deskEase: ease.out,
    drums: { up: 74, at: 0.05, lag: 0.07, fallS: 0.24, back: 15, w: 30, damp: 11, s: 0.4, jolt: 7, joltS: 0.2 },
    outS: 0.2, outEase: ease.in, /** the console goes down less: under it the drums' dark ends */ outDesk: 0.5, veil: { at: 0.05, s: 0.17 },
  },
  /** The answer is slow to come: after `at` s a light goes to and fro over the arch's lamps, the rest of them low, and the emerald's arrow turns bright
   *  in the dark stone. How wide the light is, lamps; rad a s of its way; how soon it comes and goes */
  slow: { at: 2.5, low: 0.1, wide: 1.7, w: 3.4, rate: 6 },
  /** the console sinks out of sight under the discount */
  sink: { s: 0.4, wait: 0.62, more: 120 },
  console: {
    k: 0.585, h: 857, baseY: 60, over: 72,
    bulbs: [[244, 203], [323, 197], [408, 187], [494, 169], [574, 143], [651, 101], [732, 64], [822, 44]], bulbK: 1.066, bulb: 1.5,
    /** A number and its icon stand as one group in the middle of what is free between its two neighbours, `left` to `right`: its digits at their
     *  biggest, its window. `pad`: the least air at the group's sides, `gap`: between the icon and the digits; from `bare` digits on the star gives them its place */
    drums: {
      stars: { icon: "star", left: 68, right: 484, y: 443, n: 7, digit: 0.74, from: 342, to: 540 },
      bet: { icon: "bet", left: 230, right: 486, y: 696, n: 3, digit: 0.74, from: 594, to: 794 },
      tickets: { icon: "ticket", left: 1350, right: 1770, y: 443, n: 4, digit: 0.74, from: 342, to: 540 },
    },
    group: { pad: 18, gap: 20, bare: 6, /** the star leaps when a won one comes into it */ leap: 0.3, /** between the thousands of a number of so many digits */ thousand: 26, from: 5,
      /** a long balance leaves the star no room beside it: there it is a seal on the well's frame */ seal: { x: 84, y: 352, k: 0.66, r: 46, rim: 5 }, /** the light of a star that comes there */ sealGlow: 0.6 },
    /** between two digits, in units of a digit's box; how soon a digit's place takes its new width, s */
    gap: 8, follow: 0.07,
    roll: 170, rollS: { stars: 0.8, bet: 0.35, tickets: 0.35 },
    icons: { star: [442, 0.76], bet: [696, 0.6], ticket: [442, 0.86] },
    gem: { x: 1000, y: 466, r: 285, hitY: 450, down: 0.93, downS: 0.07, upS: 0.3, /** how dark it is under the finger */ held: 0.4 },
    arrow: { x: 1000, y: 462, k: 1.34, ax: 0.4917, ay: 0.5098, s: 0.9, /** it turns while the reels or a row run, rad a second; then on round to its place */ rate: 1.7, home: 7, homeLeast: 0.4 },
    /** the bed of the stone: seen as it goes down */
    bed: { r: 236, rim: 14 },
    /** the painted sockets of bigger buttons, beside the tickets' «+» and the «−»: over them the well's own ground from so far left of them; the pieces: x, y, width, height on the console's picture */
    mend: [
      { from: 140, at: [[1854, 289, 58, 29], [1904, 314, 32, 28], [1924, 338, 19, 84], [1908, 418, 28, 22], [1856, 436, 60, 33]] },
      { from: -130, at: [[88, 540, 56, 32], [70, 568, 30, 26], [57, 590, 20, 88], [64, 676, 32, 27], [87, 700, 57, 24]] },
    ] as readonly { readonly from: number; readonly at: readonly (readonly [number, number, number, number])[] }[],
    /** What a press does, seen on the emerald: it starts the reels; they run; a win stands; a row or the automatic ones run and a press ends them; what
     *  comes is not known for long (`quick`: the arrow turns so much faster); this spin is the last; no tickets. `dull`: how dark the stone is, `arrow`: how bright its arrow, `count`: the spins still to come stand in the arrow, `stop`: the sign does, how bright; `want`: a ticket with a plus does */
    modes: {
      rest: { dull: 0, arrow: 1, turn: false, count: false }, run: { dull: 0.3, arrow: 0.6, turn: true, count: false }, show: { dull: 0.3, arrow: 0.6, turn: false, count: false },
      row: { dull: 0, arrow: 1, turn: true, count: true }, auto: { dull: 0, arrow: 1, turn: true, count: false, stop: 1 },
      wait: { dull: 0.75, arrow: 1, turn: true, count: false, quick: 2.4 },
      last: { dull: 0.55, arrow: 0, turn: false, count: false, stop: 0.6 }, none: { dull: 0.45, arrow: 0, turn: false, count: false, want: true },
    }, modeRate: 16,
    /** that number: how much room it has, its digits at their biggest */
    count: { most: 4, room: 150, digit: 1.15 },
    /** in its place while the automatic spins run: a small «stop» */
    stop: { side: 76, r: 18, rim: 6 },
    /** no tickets: one with a small plus, the way to them; a press shakes the stone and opens it once the finger has been still so long; `after`: it comes when no more than this is left of the arrow */
    want: { k: 1.5, after: 0.12, x: -8, y: -8, turn: -0.12, plus: { k: 0.62, x: 82, y: 58 }, s: 0.5 },
    /** a press that is refused: how far the stone shakes, how often */
    nay: { x: 26, stone: 0.4, s: 0.4, waves: 3 },
    teeth: 30,
    flash: { x: 1000, y: 440, k: 4.6, tint: 0x9e6d2b, press: 0.75, pressS: 0.5 },
    plate: { x: 1000, y: 749 },
    lamps: { n: 10, row: 5, dx: 46, dy: 44, one: 1.5, size: 34, glow: 0.62, /** how bright while the row runs */ going: 0.6, offS: 0.3, popS: 0.35, rim: "#8a4a12", off: "#7a4a18", on: ["#fff6d0", "#ffd45c", "#f0a01e"] },
    /** picture, sign, the sign's shift, the lamp that says it is on, place, the touch zone (x, y to x, y) */
    buttons: {
      minus: { art: "rl_btn_minus", sign: "rl_i_minus", dx: 0, k: 0.86, x: 143, y: 695, zone: [0, 574, 300, 857] },
      plusB: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, k: 0.86, x: 572, y: 695, zone: [442, 574, 752, 857] },
      plusS: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, k: 0.86, x: 564, y: 441, zone: [12, 318, 672, 566] },
      plusT: { art: "rl_btn_plus", sign: "rl_i_plus", dx: 0, k: 0.86, x: 1850, y: 441, zone: [1328, 318, 1988, 566] },
      fast: { art: "rl_btn_fast", sign: "rl_i_fast", dx: 24, lamp: [128, -50], x: 1454, y: 694.5, zone: [1255, 574, 1640, 857] },
      auto: { art: "rl_btn_auto", sign: "rl_i_auto", dx: 0, lamp: [102, -50], x: 1792.5, y: 694.5, zone: [1640, 574, 2000, 857] },
    },
    button: { down: 0.92, downS: 0.06, upS: 0.32, up: ease.popStrong, tint: 0xd8b890, lampW: 1.5, lampH: 1.7, lit: 0.5, rest: 0.22, breath: 0.8, /** its lamp */ mark: 1.2, offS: 0.25, call: 0.9, callS: 1.4, autoTurnS: 3, /** the sign of a dull one; the plus that invites */ off: 0.4, invite: 0.6, inviteS: 1.1 },
    hop: { k: 1.35, s: 0.5, ease: ease.spring },
    /** the console behind a stage or a video */
    asleep: 0x8c8088, asleepS: 0.5, /** under a big win it only stands back */ doze: 0.65,
  },
  /** the strip of the reels' field over the console and under it: how far the papers and the shade go */
  field: { down: 160, floor: 70 },
  /** spins in a row to choose from, one ticket each */
  packs: [1, 5, 10],
  flow: { clearS: 0.4, next: 0.35, nextQuick: 0.2, rest: 0.5, savour: { look: 0.05, s: 0.3 }, glowS: 2.6, big: 500, bigHold: 0.5, video: 0.25,
    /** the prize is in the counter, or the video is smoke: the light comes back to the reels */
    dawn: 0.55,
    /** the back arrow goes for the discount and comes again */
    arrowS: 0.18,
    /** the counter speaks when the light has come this far; a big win shows its line first; how fast a win goes */
    say: 1.25, offS: 0.2,
    /** how dark the reels behind a won video are */
    behind: 0.85,
    /** how long the reels run for the pictures of a rare show on a slow net, s */
    patience: 15 },
  win: {
    lines: 3, dusk: 0x22093f, duskS: 0.3,
  },
  /** «Лови шестерёнки»: eight gears jump out of the machine, three seconds to tap them; each makes a prize of the next spin more likely (how it
   *  looks: design/parts/reelsGears.ts). `fly`: the counter, where a caught one goes */
  catch: { n: 8, percent: 5, ready: 1.62, time: 3, clockK: 12, over: 60, fly: { x: 585, y: 270 } },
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
    /** the pieces of the video, cut one after another: how long each is on, how much bigger than the screen it is and grows, how far it slides, the flash of a cut */
    cut: { n: 5, s: 0.95, zoom: 1.12, grow: 0.22, slide: 0.03, flash: 0.5, flashS: 0.22 },
    /** the white light everything blue is tinted from (the reels' own glow is gold) */
    light: { r: 64, stops: [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,.62)"], [0.6, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]] as Stops },
    /** the swipe: how far it counts, a flick (units a ms, at least so far, the finger still moving), where a touch belongs to the phone; how quickly the window comes after the finger, a s */
    swipe: { far: 120, flick: 1, flickMin: 40, flickMs: 90, edge: 72, backS: 0.45, tap: 24, caughtS: 0.34, follow: 20 },
    hand: { /** the glove, turned so that it points up from below; its finger tip in the picture */ k: 0.86, ax: 0.012, ay: 0.985, turn: 1.85, y: 150, reach: 105, go: 0.46, stay: 0.2, home: 0.34, rest: 0.35, wait: 0.35, lead: 1.5, fadeS: 0.15 },
  },
  /** the discount: a curtain closes over the reels, behind it a small theatre with three chests of videos at the won price */
  sale: {
    n: 3, low: 220,
    /** the height it was laid out for; how much of a shorter phone the things give (the rest the gaps); how big they get at most */
    tallAt: 2202, give: 0.6, most: 1,
    /** the chests' feet under the arch; the floor's far edge over them */
    base: 1395, horizon: 130, back: { w: 964, h: 855, over: 40 }, dim: 0.35, dimS: 0.4,
    light: { breath: 0.25, w0: 1.6 },
    beam: { x: 430, up: 60, turn: 0.4, sway: 0.08, w0: 0.7, tint: 0xffdf9e }, motes: { n: 16, s: 9, k: 0.15, a: 0.45, sway: 26, tint: 0xffecc8 },
    /** the round podium, in the pixels of its drawing: where the chests stand on it, its window (the video's picture and the price), its lamps */
    podium: { k: 0.82, surface: 97, window: 352, plaque: 0.98, priceK: 1, room: 760, mirror: 0.45, mirrorA: 0.2, lampK: 0.75,
      lamps: [[25, 121], [54, 141], [120, 158], [207, 172], [305, 183], [420, 190], [934, 189], [1048, 181], [1147, 171], [1233, 157], [1300, 138], [1329, 120]] as readonly (readonly [number, number])[] },
    /** a chest, in the pixels of its drawing, its foot at 0 */
    chest: { dx: 356, mid: 0.78, side: 0.61, /** two videos out: the middle one hangs so much higher, units, over the frames of its neighbours; what is free over it under the plate; s; so much darker is the fan behind */ up: 240, free: 40, upS: 0.42, dusk: 0.55, midY: 46, sideY: -26, hit: [-340, -560, 680, 570], dustW: 260, shade: [5.4, 0.7, -8] },
    /** the lid turns by `swing`, rad: over a quarter its lining is seen */
    parts: { lid: -236, lidK: 0.955, lining: -338, swing: 2.5, edge: 0.03, lock: -152, lockK: 0.37, filmK: 1.35, glowY: -330, glow: 6.5 },
    /** a tapped chest: it hops, the lid flies back and the blurred video leaps out and hovers over it */
    look: { /** how it gives under the finger */ down: { wide: 1.025, flat: 0.94, s: 0.07, upS: 0.26 }, s: 0.42, lag: 0.12, glow: 0.17, k: 2.1, screenW: 276, screenH: 180, y: -830, from: -300, inS: 0.62, outS: 0.2, spin: 0.5, side: 0.03, bob: 12, bobW: 2.3, wideK: 1.1, flatK: 0.86 },
    /** a bought one: its lock turns, the video leaps out bigger, stands for `showS` and shrinks into its sign, which stays */
    take: { lockS: 0.2, turn: 6.283, press: 0.8, k0: 0.4, k: 1.05, grow: 1.08, growS: 0.4, awayS: 0.24, rest: -600, glow: 0.15, lagS: 0.12, wait: 0.74 },
    /** the empty chests go before the bought videos have met */
    gone: { at: 0.3, s: 0.32, lag: 0.07, fade: 0.16 },
    /** the videos are bought: the balance runs down, they rise in a row, meet and are one clapper in a wheel of light, what was paid under the podium */
    bought: {
      y: 480, foot: 430, tint: 0xffdcae, signS: 0.16, sayS: 0.3, ready: 0.75,
      pay: { at: 0.3, s: 0.85, inAt: 0.12, inS: 0.16, pop: 1.14, popS: 0.4 },
      purse: { x: 0, k: 1.05, room: 740 }, paid: { k: 0.44, a: 0.85, room: 900, at: 0.35, inS: 0.3 },
      up: { s: 0.44, lag: 0.07, dx: 356, dy: -270, k: 1.02, turn: 0.1 }, merge: { at: 0.06, s: 0.34, k: 0.4, turn: 1.6 },
      prize: { k: 1.12, from: 0.3, turn: -0.5, inS: 0.9, bob: 14, bobW: 1.9 }, count: { x: 276, y: 238, k: 0.96, step: 158, shade: 4.4, at: 0.3, inS: 0.16, from: 1.65, squash: 0.86, restS: 0.6 },
      rays: { inS: 0.34, from: 0.35 }, halo: { k: 7, a: 0.3, tint: 0xffe2c0 },
      flash: { from: 8, k: 19, s: 0.6, tint: 0xb8a88e }, bangs: { n: 44, size: 1, v: 900 },
    },
    /** the sign that covers the arch's word, in the pixels of its drawing: where it stands in the arch, the glass and what is written on it, its
     *  lamps; it drops from `from` over it and shudders; the arch's own lamps that stay in sight beside it */
    sign: { k: 0.64, x: 585, y: 214, from: 620, at: 0.6, inS: 0.34, upS: 0.32, glassY: 326, glass: 1010, titleK: 1.3, gap: 40, lampK: 0.85, swing: 0.022, calm: 0.22, w0: 24, thud: { n: 26, size: 0.9, v: 560 }, thudW: 900, arch: [0, 7],
      lamps: [[59, 276], [129, 226], [198, 201], [269, 189], [467, 186], [560, 172], [954, 173], [1046, 186], [1239, 189], [1313, 201], [1387, 229], [1453, 276]] as readonly (readonly [number, number])[] },
    now: { y: 160, /** the line of words turns: s out, s in; from how small */ turn: { outS: 0.09, inS: 0.3, from: 0.72 }, plateK: 0.7, plate: 520, beat: 1.045, beatS: 0.6 }, cross: { base: 0.75, hit: 150 },
    /** the buttons: the picture, how big. Two that stand side by side are one frame: the first in bright enamel, the second in dark */
    btns: {
      all: { art: "rl_sc_btn", k: 0.7 }, one: { art: "rl_sc_btn", k: 0.7 }, some: { art: "rl_sc_btn", k: 0.7 }, more: { art: "rl_sc_btns", k: 0.48 }, last: { art: "rl_sc_btns", k: 0.48 }, alone: { art: "rl_sc_btn", k: 0.54 },
      stay: { art: "rl_sc_btns", k: 0.48 }, back: { art: "rl_sc_btnd", k: 0.48 }, closeSale: { art: "rl_sc_btnd", k: 0.48 },
      topup: { art: "rl_sc_btn", k: 0.7 },
    } as const satisfies Record<string, { art: ArtName; k: number }>,
    bar: { y: 196, /** what must be free over its middle */ clear: 110, gap: 56, most: 1110, /** how much of a button its word may take; the words of a row are of one size */ inner: 0.62, /** its letters at most */ word: 0.86, from: 50, inS: 0.35, outS: 0.15 },
    /** the sum of the opened chests, the full one struck out */
    price: { turn: -0.16, strikeS: 0.3, nowS: 0.34, keepA: 0.95 },
    /** the sparks along the curtain's edges as they meet; its four moves (the folds and the trim: reelsPrize) */
    curtain: { dust: { burst: { n: 4, size: 0.7, v: 260 } }, shutS: 0.62, openS: 0.84, endS: 0.46, awayS: 0.8 },
    enter: { wait: 0.35, cross: 0.6, now: 1.12, fadeS: 0.2, chest: 0.35, strike: 1.16, /** the button comes last: the new price has just struck */ bar: 1.8, ready: 1.95 },
    /** the sign is not empty while the velvet closes: its words go dark */ burn: { goS: 0.24, waitS: 0.02, a: 0.3 }, bangs: { n: 10, size: 0.8, v: 330 }, bangY: 380,
  },
} as const, home.reels);
