// The look of «Барабаны» (scenes/reels.ts, games/reels/): the arch with the counter, four paper reels, the gold console with the
// emerald. Sizes are units of a stage 1170 wide (three to a CSS px of a 390 px phone), the console's own ones of a drawing 2000 wide
// (`console.k` of a stage unit each), times in seconds, turns in radians.
import type { ArtName } from "../art";
import { ease } from "../tokens";
import { deskSize } from "./reelsDesk";
import { fieldSize } from "./reelsField";
import { symbolSize } from "./reelsParts";
import { topSize } from "./reelsTop";
import { skinned } from "../reelsSkin";
import { home } from "./reelsHome";

/** the eight symbols, in the order of nothing in particular */
export const SYMBOLS = ["hat", "seven", "cards", "orb", "horse", "watch", "heart", "jester"] as const;
export type Sym = (typeof SYMBOLS)[number];

/** How big each picture stands on the stage at scale 1, units. */
/** of the pieces whose size the scene counts with */
const counted = { rl_sc_podium: [1354, 547], rl_sc_sign: [1511, 580], rl_sc_btn2: [1064, 196], rl_sl_plaque: [1229, 342] } as const satisfies Partial<Record<ArtName, readonly [number, number]>>;
const size: Partial<Record<ArtName, readonly [number, number]>> & typeof counted = {
  ...counted, ...symbolSize, ...fieldSize, ...topSize, ...deskSize,
  rl_top: [1170, 352], rl_cell: [103, 112], rl_cell_glass: [103, 112], rl_nought: [100, 130], rl_axle: [120, 40], rl_lamp: [144, 144], rl_win: [360, 118], rl_dw: [1400, 130], rl_shade: [128, 128], rl_glow: [128, 128],
  rl_star: [116, 116], rl_smoke: [256, 256], rb_star: [240, 226], ic_discount: [251, 260],
  rl_gear_g: [83, 83], rl_gear_c: [52, 52],
  rl_w_cool: [761, 200], rl_w_frame: [818, 1049], rl_tn_top: [508, 113], rl_tn_low: [508, 129], rl_tn_side: [70, 521],
  rl_velvet: [600, 1200],
  rl_frag0: [400, 250], rl_frag1: [400, 250], rl_frag2: [400, 250], rl_frag3: [400, 250], rl_frag4: [400, 250],
  rl_wa_rings: [2048, 1024],
  rl_sc_arch: [1170, 352], rl_sc_box: [661, 369], rl_sc_heap: [535, 236], rl_sc_front: [661, 266], rl_sc_lid: [695, 305], rl_sc_open: [664, 444], rl_sc_lock: [400, 395], rl_sc_back: [964, 855], rl_sc_floor: [964, 325],
  rl_sc_vbody: [513, 450], rl_sc_varm: [513, 220],
  rl_fm_frame: [880, 960], rl_fm_timer: [236, 236],
  rl_fm_video: [480, 533], rl_fm_clap_body: [560, 413], rl_fm_clap_arm: [588, 196], rl_fm_key: [760, 374], rl_fm_keep: [270, 270], rl_fm_sell: [270, 270],
  rl_fm_streak: [520, 77], rl_vs_flare: [560, 560], rl_vd_burst: [560, 560], rl_cd_star: [136, 214], rl_cd_back: [136, 214], rl_gv_a: [204, 429], rl_gv_b: [204, 429],
  pc_play: [180, 215], rl_vd_smoke0: [256, 256], rl_vd_smoke1: [256, 256], rl_vd_smoke2: [256, 256], rl_vd_smoke3: [256, 256],
  rl_bw_t0: [1103, 356], rl_bw_t1a: [572, 248], rl_bw_t1b: [582, 248], rl_bw_t1c: [848, 403], rl_bw_t2a: [1186, 398], rl_bw_t2b: [1128, 347], rl_bw_h0: [1358, 609], rl_bw_h1a: [826, 497], rl_bw_h1b: [833, 497], rl_bw_h1c: [1099, 658], rl_bw_h2a: [1435, 651], rl_bw_h2b: [1379, 602],
  rl_bw_crown: [355, 218], rl_bw_rays: [720, 720], rl_bw_hoop: [360, 360], rl_bw_star: [176, 167],
  rl_bw_f0: [260, 384], rl_bw_f1: [260, 384], rl_bw_f2: [260, 384], rl_bw_hat: [640, 627], rl_bw_g0: [300, 652], rl_bw_g1: [300, 652], rl_bw_drape: [440, 614], rl_bw_k0: [186, 292], rl_bw_k1: [186, 292], rl_bw_k2: [186, 292], rl_bw_horse: [400, 449], rl_bw_n0: [312, 312], rl_bw_n1: [258, 364],
  rl_bw_d0: [207, 260], rl_bw_d1: [207, 260], rl_bw_d2: [207, 260], rl_bw_d3: [207, 260], rl_bw_d4: [207, 260], rl_bw_d5: [207, 260], rl_bw_d6: [207, 260], rl_bw_d7: [207, 260], rl_bw_d8: [207, 260], rl_bw_d9: [207, 260],
  rl_bw_b0: [251, 318], rl_bw_b1: [251, 318], rl_bw_b2: [251, 318], rl_bw_b3: [251, 318], rl_bw_b4: [251, 318], rl_bw_b5: [251, 318], rl_bw_b6: [251, 318], rl_bw_b7: [251, 318], rl_bw_b8: [251, 318], rl_bw_b9: [251, 318], rl_bw_sm: [207, 260],
  rl_bw_e0: [207, 260], rl_bw_e1: [207, 260], rl_bw_e2: [207, 260], rl_bw_e3: [207, 260], rl_bw_e4: [207, 260], rl_bw_e5: [207, 260], rl_bw_e6: [207, 260], rl_bw_e7: [207, 260], rl_bw_e8: [207, 260], rl_bw_e9: [207, 260],
  rl_bw_c0: [100, 100], rl_bw_c1: [100, 100], rl_bw_c2: [100, 100], rl_bw_c3: [100, 100], rl_bw_c4: [100, 100], rl_bw_c5: [100, 100], rl_bw_c6: [100, 100], rl_bw_c7: [100, 100],
  rl_video: [260, 255], rl_cut: [280, 40], rl_sc_card: [334, 268], rl_tag_minus: [165, 260], rl_tag_pct: [274, 260],
  rl_tag_d0: [207, 260], rl_tag_d1: [207, 260], rl_tag_d2: [207, 260], rl_tag_d3: [207, 260], rl_tag_d4: [207, 260], rl_tag_d5: [207, 260], rl_tag_d6: [207, 260], rl_tag_d7: [207, 260], rl_tag_d8: [207, 260], rl_tag_d9: [207, 260],
  rl_sl_x: [207, 260], rl_abc: [1170, 948], rl_sl_tube: [760, 64], rl_sl_fill: [760, 64], rl_sl_drape: [280, 855],
  rl_pt_rim: [176, 86], rl_pt_side: [176, 108], rl_pt_band: [165, 84], rl_pt_ring1: [165, 165], rl_pt_hub: [124, 124], rl_pt_crown: [73, 55], rl_pt_screw: [40, 40], rl_pt_dial: [330, 123], rl_pt_blade: [189, 185],
  rl_ct_gear1: [283, 326], rl_wd_gear: [470, 470], rl_wd_dim: [40, 40], rl_ct_plus: [172, 260], rl_ct_pct: [294, 260], rl_ct_glove: [285, 300],
  rl_wa_rope: [583, 113], rl_wa_neck: [290, 95], rl_wa_bow: [340, 212], rl_wa_dial: [551, 551], rl_wa_plate: [298, 298], rl_wa_gear0: [179, 179], rl_wa_gear1: [117, 117], rl_wa_gear2: [80, 80], rl_wa_balance: [99, 99], rl_wa_spring: [105, 105], rl_wa_minute: [111, 287], rl_wa_hour: [80, 206], rl_wa_hub: [45, 45],
  rl_wa_star: [150, 150], rl_wa_moon: [150, 150], rl_wa_cog: [150, 150], rl_wa_ruby: [140, 140], rl_wa_loz: [150, 150], rl_wa_shard: [180, 180], rl_wa_half: [180, 180], rl_wa_screw: [150, 150], rl_wa_coil: [160, 160],
  rl_wa_chain: [67, 554], rl_wa_crown: [201, 151], rl_wa_n1: [128, 96], rl_wa_n2: [128, 96], rl_wa_n3: [128, 96], rl_wa_n4: [128, 96], rl_wa_n5: [128, 96], rl_wa_n6: [128, 96], rl_wa_n7: [128, 96], rl_wa_n8: [128, 96], rl_wa_n9: [128, 96], rl_wa_n10: [128, 96], rl_wa_n11: [128, 96], rl_wa_n12: [128, 96],
  rl_wa_fan1: [500, 500], rl_wa_sweep: [500, 500], rl_wa_disc: [500, 500], rl_wa_rim: [732, 732],
  rl_ct_w0: [799, 245], rl_ct_h0: [1040, 486], rl_ct_w1: [1040, 197], rl_ct_h1: [1281, 438], rl_ct_w2: [1052, 198], rl_ct_h2: [1293, 439], rl_ct_w3: [959, 180], rl_ct_h3: [1200, 421], rl_ct_w4: [1053, 160], rl_ct_h4: [1294, 401], rl_ct_w5: [1053, 178], rl_ct_h5: [1294, 419],
  ic_video: [260, 255], nt_key: [240, 126], cx_base: [110, 112], cx_x: [88, 87], hd_hand: [112, 140],
};

/** a run of colours: [offset, colour] from the top down */
type Stops = readonly (readonly [number, string])[];

/** a handful of small lights: `r` how far they start from the point */
export interface Burst { readonly n: number; readonly size: number; readonly v: number; readonly r?: number }

/** a thing at its own size: where every pop, press and leap ends */
export const ONE = { x: 1, y: 1 } as const;

/** the discount's buttons, px of the main screen: one alone, one of two side by side (its word is small, as the main screen has it), the second of them; `at`: s,
 *  the running light goes over the first and then over the second */
const GREAT = { w: 350, h: 76, violet: false, small: false, at: 0 }, HALF = { ...GREAT, w: 172, small: true }, NEXT = { ...HALF, violet: true, at: 0.9 };

export const reelsLook = /* @__PURE__ */ skinned({
  size,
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
    full: 12, /** lamps a tap lights */ perLamp: 1, stages: [3, 8], /** all the lamps at a blow: s, how soon they are out; from so many pairs on the next dark one blinks: how bright, rad a s */ flash: { s: 0.15, outS: 0.06 }, lure: { from: 8, a: 0.6, w: 38 }, /** so long after a tap it begins to run down */ quiet: 0.7, drain: 1.2, /** cells a s: a spin nobody winds, let loose at the top, a wound row and the quick mode; what the taps give: `ladder` in reelsRush.ts */ base: 25, peak: 58, wound: 36,
    /** when the first reel brakes (s from the start) and the gap to the next ones: a spin of its own, a plain one of a row, a wound row, the quick mode */
    /** «Тапай, заводи» comes by itself in every third spin and waits for the first tap: four seconds from when it stands */ every: 3, first: 5.5, plain: 1.15, /** a spin of its own it does not come in: time for a tap that calls it */ ready: 1.3, gap: 0.41, /** wound to the top the stops are its reward */ fullGap: 0.16, woundFirst: 0.67, woundGap: 0.28, quickFirst: 0.52, quickGap: 0.09, /** a tap in the quick mode: they may brake now, but not before they have run */ quickLeast: 0.3, /** and then all but together */ quickSlam: 0.03,
    /** the beat of the stops: how often the first two strike as one, how often the last one comes `lateS` later, with a beat of the ruby */
    beats: { /** never even: the second one follows at once, the last one lets the eye wait; gaps after the first blow */ at: [0, 0.68, 1.62, 3], pair: 0.15, late: 0.15, lateS: 0.25 },
    /** a tap when nothing winds any more stops the reels: s between those that are left; the last one's wait, if it was waited for already */
    slam: { gap: 0.05, wait: 0.3 },
    /** the result has not come from the server yet: the reels run at least so long after it */
    grace: 0.35,
    /** three alike stand on a line: the fourth reel runs on, slower, and everything looks at it */
    tense: { s: 1.5, seven: 1.95, /** the small win */ horse: 1.1, quick: 0.55, v: 13, rate: 4 },
    /** so long after a tap the first reel brakes at the soonest (less `lockAt`: the watch goes): a player who taps slowly, or rests for a moment, is not cut off */ keep: 2.7, latest: 15, /** the storm after the watch, wound to the top, has burst; how slow the reels go while it draws breath (their smears hang in the air: no symbol can be read while they run), how soon */ storm: 2.95, /** the first of a row, that says what it is good for */ stormTold: 3.5, sink: 1.2, sinkRate: 18, /** the last reel is thrown first, then the clockwork comes */ hintAt: 0.5, /** two touches of one finger nearer than this are one that bounced (by the clock of the page); another finger always counts */ minTap: 0.045, /** s before the first reel brakes: nothing winds any more and the watch goes, to be in the stone before that reel strikes; wound to the top; it is not there */ lockAt: 0.72, lockFull: 0.52, lockBare: 0.2, end: 0.06,
    tick: 0.25, follow: 12, darkRate: 9, onRate: 22, offRate: 10, glowRate: 8, glow: 0.5, dim: 0.35, lamp: 0.5,
    /** the emerald in a row ends it, but not right after the start nor when a finger slipped off the reels; no new spin and no window under a drumming finger: one that has wound so many times (`least`) and pauses no longer than `again` */
    guard: { start: 0.3, slip: 0.35, least: 3, again: 0.4, /** so long after the reels stand at the most */ over: 0.35, hands: 0.5, handsMost: 1.5 }, rowPause: 0.5,
    cover: { archR: 13, color: "rgba(42,8,6,.85)", shine: "rgba(255,217,160,.35)", sx: -0.3, sy: -0.35, sr: 0.22 },
    emerald: { k: 5, tint: 0x9e6d2b }, zoneFoot: 120, wave: { s: 0.35, span: 13, k: 0.5 },
    streak: { x: [295, 586, 876], w: 0.75, h: 0.01, tint: 0xffc040, stage: 0.9, rest: 0.18, stageS: 0.5, full: 0.55, fullS: 0.6, offS: 0.3 },
    ring: { r: 100, line: 12, pad: 8, color: "#ffe9a8" },
    /** a tap: the field jolts, the gear ring jumps `teeth` teeth on its spring, the emerald is punched */
    tap: { y: [11, 20] as readonly [number, number], s: 0.1, teeth: 2.4, punch: 0.13, punchS: 0.26 }, tickTeeth: 0.5, /** a press throws the ring so many teeth on */ throws: 2, spring: { stiff: 520, damp: 17 },
    hit: { back: 5, backS: 0.29, /** the clockwork is in the stone: cells a second more, and when it was not wound to the top */ leap: 12, least: 7, press: 0.84, pressS: 0.2, upK: 0.24, upS: 0.55, y: 26, s: 0.42, turns: 6, turnS: 2.5, flash: 1, flashS: 0.8 },
    blink: 0.08,
  },
  arch: {
    counter: {
      x: 584.5, y: 269, most: 6, /** so many drums are always there */ least: 4, step: 103, digit: 1, roll: 116, dy: 1, h: 110, open: 0.42, shut: 0.22, spin: 110, /** a gift's picture, its longer side; the key leans, so that it fills its window */ icon: { video: 92, key: 116 }, keyTurn: -0.65, /** «%» is as wide as its window: a little smaller */ pct: 0.9, dropS: 0.4, dropGap: 0.05, minOpen: 0.02, punch: { k: 1.12, s: 0.55 },
      /** as a sum lands: how long the light is on it, how strong, on the plate's edge; how fast the gears are thrown; the light runs
       *  once round the plate; its digits hop one after another */
      land: { s: 0.62, a: 0.95, edge: 0.9, spin: 620, runS: 0.42, lag: 0.05, hop: { s: 0.2, k: 0.13, y: 7 } },
      /** a new spin: the sum stands over the reels as they start, then its drums are turned to their blank side, one `lag` s after another */
      wipe: { hold: 0.35, s: 0.11, lag: 0.02 },
      /** the gears on the shaft: how far from the drums and never farther than the bearing; the small one that bites into each; the shaft's pieces */
      gear: 0.82, gearX: 53, gearMost: 320, gearR: 30, pinion: { x: -33, y: -34, k: 0.62, ratio: 1.95, turn: 0.2 }, axle: { x: 264 },
      /** a drum comes after its number so quickly, `near`: it is there; at `blurAt` digits a s its digit is drawn out by `blur`; as it stops it swings `far` units, drum after drum */
      settle: { rate: 22, near: 0.012, /** never more digits behind it */ lead: 2, blurAt: 40, blur: 0.55, far: -24, w: 26, damp: 9, s: 0.5, lag: 0.045 },
    },
    /** the middles of its lamps, as they are painted (tools/make-lacquer.py; a px of the picture is a unit, its middle half a unit in) */
    bulbs: [[49, 225.5], [125.5, 191.5], [208.5, 167.5], [296, 149], [868.5, 149], [957, 169], [1044, 192], [1121, 225.5]], bulb: 1,
    /** the word as it burns (rl_win): its middle; it burns only while there is a win: how soon it comes and goes, a s; how much it trembles, rad a s */
    sign: { x: 584, y: 147, up: 16, down: 1.8, waver: 0.12, w: 9.4, /** how much of a small win's light is enough for all of it; so long it burns on once the sum stands in the counter, s */ glory: 1.7, gladS: 1.6 },
  },
  /** the digit strips: one digit's box; the signs after 9 on the counter's one */
  digit: { w: 100, h: 130, signs: "−%+×", /** how wide each painted digit is (rl_bw_d*, rl_tag_d*) without the clear edge of its box */ wide: [188, 98, 170, 172, 180, 166, 174, 159, 181, 174] },
  bulbs: {
    base: 0.12, amp: 0.75, power: 3, speed: 2, step: 0.8, calm: 1.6, spin: 5, win: 9, /** the arch's lamps are painted out: how bright each burns at the least, how much the figure adds */ arch: { base: 0.46, amp: 0.54 },
    /** what they play at rest: so many figures (games/reels/marquee.ts), s of its clock a figure, how long one melts into the next; rad a s, rad from the crown to the ends */
    marquee: {
      figures: 5, every: 5.6, melt: 0.9, own: 0.618, fall: { w: 3, step: 2.6 }, pairs: { w: 3.1, hard: 2.6 }, wave: { w: 1.5, wide: 0.75 }, twinkle: { w: 1.7, low: 0.12 },
      /** how often a second; shares of it: lit up to the crown, they stand till then, how long they go out */ fill: { hz: 0.36, up: 0.55, stand: 0.78, out: 0.16 }, /** s of its clock the light takes over the arch, over one lamp */ sweep: { s: 1.7, one: 0.9 },
    },
  },
  /** The way in, all of it in about a second: the drums fall from behind the arch, one after another, faster and faster (`pow`), each strikes and swings on its spring (`more`: the later the
   *  wider); the arch comes down from so far over its place and the console up from so far under it, faster and faster, and they clap shut round them (`hit`: the share of the time when;
   *  `back`: how far they spring open again); the lamps blaze and a run of light goes down them. The way out: both go apart again while the veil comes */
  entry: {
    /** the shaft the drums fall into: dark, violet light deep in it; seen until they hang */
    shaft: [[0, "#03031c"], [0.3, "#0b0a3c"], [0.62, "#34189a"], [0.8, "#1c0e62"], [1, "#03031c"]] as readonly (readonly [number, string])[],
    arch: 130, desk: 190, power: 0.72,
    /** the arch and the console clap shut over an empty shaft; then the drums drop into it one after another, each strikes the console that stands and pushes it down (`give`: a share of
     *  what a press does) */
    drums: { up: 1500, at: 0.04, lag: 0.085, fallS: 0.33, pow: 2.1, back: 46, more: 0.22, w: 30, damp: 9.5, s: 0.36, give: [0.5, 0.55, 0.6, 0.75] },
    /** the columns fall after them, in between them, the middle one first, and stand with the last of them: when, how long; how they swing; the dark under the drums until then */
    columns: { at: 0.38, lag: 0.012, fallS: 0.24, pow: 2.2, back: 26 }, pit: 0x03031c,
    clap: { at: 0.04, s: 0.42, hit: 0.6, back: 0.12, flare: 1, run: 0.08, give: 0.8 },
    /** all stands: a bow of the house: a wave through the symbols so long after it (as `hop`); then the ruby calls (reelsRevue.ts, `heart`) */
    bow: { at: 0.06, up: 26, lag: 0.045, s: 0.3, big: 0.05 },
    outS: 0.2, outEase: ease.in, /** so much of their way in; the console goes down less: under it the drums' dark ends */ outArch: 0.45, outDesk: 0.3, veil: { at: 0.05, s: 0.17 },
  },
  /** The answer is slow to come: after `at` s a light goes to and fro over the arch's lamps, the rest of them low, and the emerald's arrow turns bright
   *  in the dark stone. How wide the light is, lamps; rad a s of its way; how soon it comes and goes */
  slow: { at: 2.5, low: 0.1, wide: 1.7, w: 3.4, rate: 6 },
  /** the console sinks out of sight under the discount */
  sink: { s: 0.4, wait: 0.62, more: 120 },
  console: {
    k: 0.585, h: 857, baseY: 60, over: 72,
    /** the middles of its lamps on the drawing, the left half (tools/make-console.py prints them) */
    bulbs: [[261, 244.3], [406.4, 235.1], [550.7, 207.6], [692.7, 147.4], [806.1, 94.8], [934.1, 73.7]], bulb: 1.7, /** a lamp burns as brightly as its light, and so much more */ lampK: 2.4, bulbTint: 0xffae3c,
    /** the plates the numbers stand on: the app's capsules */
    plates: { stars: { art: "rl_cap_l", x: 325, y: 464 }, bet: { art: "rl_cap_b", x: 354.5, y: 701 }, tickets: { art: "rl_cap_l", x: 1675, y: 464 } },
    /** A number stands in the middle of what is free on its plate, `left` to `right`: its digits at their biggest, the window its drums turn in. `pad`: the least air at its sides */
    drums: {
      stars: { left: 212, right: 570, y: 462, n: 7, digit: 0.9, from: 398, to: 528 },
      bet: { left: 217, right: 492, y: 699, n: 3, digit: 0.98, from: 638, to: 764 },
      tickets: { left: 1567, right: 1779, y: 462, n: 4, digit: 0.9, from: 398, to: 528 },
    },
    group: { pad: 6, /** the bet: from «×» to its digits; how much smaller two digits are */ times: { after: 10, two: 0.94 }, /** the star leaps when a won one comes into it */ leap: 0.3, /** between the thousands of a number of so many digits */ thousand: 22, from: 4 },
    /** between two digits, in units of a digit's box; how soon a digit's place takes its new width, s */
    gap: 9, follow: 0.035,
    rollS: { stars: 0.8, bet: 0.35, tickets: 0.35 },
    /** the app's star and ticket at their plates' ends */
    icons: { star: { x: 145, y: 462, k: 1.08 }, ticket: { x: 1488, y: 464, k: 0.88 } },
    /** `fall`: how far the stone sinks into its bed for the whole of its size */
    gem: { x: 1000, y: 474, r: 300, hitY: 462, down: 0.9, downS: 0.05, upS: 0.34, /** how dark it is under the finger */ held: 0.3, /** the darkest it gets */ dull: 0x7f7aa2, fall: 90 },
    arrow: { x: 1000, y: 474, k: 1.06, s: 0.8, /** it turns while the reels or a row run, rad a second; then on round to its place */ rate: 3.4, home: 7, homeLeast: 0.4, /** its gold while a press does nothing new */ spent: 0xb0968a },
    /** the bed of the stone: seen as it goes down */
    bed: { r: 236, rim: 0, color: "#0a0420", line: "#8a5a1c" },
    /** What a press does, seen on the ruby: it starts the reels; they run; a win stands; a row or the automatic ones run and a press ends them; what
     *  comes is not known for long (`quick`: the arrow turns so much faster); this spin is the last; no tickets. `dull`: how dark the stone is; `arrow`: whether its arrow is seen,
     *  `spent`: how far the signs have gone to their duller gold; `frame`: the square of «stop», in it the spins still to come (`count`) or the full square (`full`);
     *  `want`: a ticket with a plus; `heat`: the fire in its heart; `glint`: how strongly its facets flash as the light goes round, `pace`: how quickly, facets a second */
    modes: {
      rest: { dull: 0, arrow: 1, spent: 0, turn: false, quick: 1, count: false, frame: 0, full: 0, want: 0, heat: 0.4, glint: 0.55, pace: 1.3 },
      run: { dull: 0.56, arrow: 1, spent: 1, turn: true, quick: 1, count: false, frame: 0, full: 0, want: 0, heat: 0.05, glint: 0.4, pace: 9 },
      show: { dull: 0.3, arrow: 1, spent: 0.6, turn: false, quick: 1, count: false, frame: 0, full: 0, want: 0, heat: 0.2, glint: 0.45, pace: 2 },
      row: { dull: 0.12, arrow: 0, spent: 0, turn: true, quick: 1, count: true, frame: 1, full: 0, want: 0, heat: 0.22, glint: 0.4, pace: 4 },
      auto: { dull: 0.12, arrow: 0, spent: 0, turn: true, quick: 1, count: false, frame: 1, full: 1, want: 0, heat: 0.22, glint: 0.4, pace: 4 },
      wait: { dull: 0.7, arrow: 1, spent: 0, turn: true, quick: 2.4, count: false, frame: 0, full: 0, want: 0, heat: 0, glint: 0.6, pace: 14 },
      last: { dull: 0.6, arrow: 0, spent: 1, turn: false, quick: 1, count: false, frame: 1, full: 1, want: 0, heat: 0, glint: 0.2, pace: 2 },
      none: { dull: 0.72, arrow: 0, spent: 0, turn: false, quick: 1, count: false, frame: 0, full: 0, want: 1, heat: 0, glint: 0.1, pace: 0.8 },
    }, modeRate: 16,
    /** that number: how much room it has, its digits at their biggest */
    count: { most: 4, room: 118, digit: 1.12 },
    /** no tickets: one with a small plus, the way to them; a press shakes the stone and opens it once the finger has been still so long; `after`: it comes when no more than this is left of the arrow */
    want: { k: 1.1, after: 0.12, x: -10, y: -8, turn: 0, plus: { k: 0.62, x: 84, y: 66 }, s: 0.5 },
    /** a press that is refused: how far the stone shakes, how often */
    nay: { x: 26, stone: 0.4, s: 0.4, waves: 3 },
    /** a tooth of the ring round the ruby, as the winding turns it: so many a round */ teeth: 36,
    flash: { x: 1000, y: 474, k: 5.2, tint: 0x9e6d2b, press: 0.55, pressS: 0.4 },
    /** its picture, the same burning, its sign; the plate it stands on (without a picture the plate itself is the button), the side the plate leans to; place, the touch zone (x, y to x, y) */
    buttons: {
      minus: { art: "rl_btn_minus", sign: "rl_i_minus", plate: "bet", lean: -1, x: 142, y: 701, zone: [0, 582, 290, 857] },
      plusB: { art: "rl_btn_minus", sign: "rl_i_plus", plate: "bet", lean: 1, x: 567, y: 701, zone: [420, 582, 752, 857] },
      plusS: { plate: "stars", x: 325, y: 464, zone: [0, 340, 672, 582] },
      plusT: { art: "rl_btn_plus", sign: "rl_i_plus", plate: "tickets", x: 1859, y: 464, zone: [1328, 340, 2000, 582] },
      fast: { art: "rl_cap_s", lit: "rl_cap_on", sign: "rl_i_fast", x: 1479, y: 701, zone: [1255, 582, 1645, 857] },
      auto: { art: "rl_cap_s", lit: "rl_cap_on", sign: "rl_i_auto", x: 1811, y: 701, zone: [1645, 582, 2000, 857] },
    },
    button: { down: 0.94, /** and so far down */ fall: 6, downS: 0.045, upS: 0.32, up: ease.popStrong, /** in the shade under the finger; one that can do nothing, its sign */ tint: 0xc4b8e4, dull: 0xa898b8, dullSign: 0xc4b8d8, /** it is let go: a flash over it that runs out: how bright, how much bigger, s */ click: { a: 0.7, k: 1.14, s: 0.24 }, lampW: 1.5, lampH: 1.7, lit: 0.5, rest: 0.22, /** its colour on a key that burns */ warm: 0xffa032, breath: 0.8, offS: 0.25, call: 0.9, callS: 1.4, /** the sign of a dull one; the plus that invites */ off: 0.6, invite: 0.6, inviteS: 1.1 },
    hop: { k: 1.35, s: 0.5, ease: ease.spring },
    /** the console behind a stage or a video */
    asleep: 0x8c8088, asleepS: 0.5, /** under a big win it only stands back */ doze: 0.65,
  },
  /** the strip of the reels' field over the console and under it: how far the papers and the shade go */
  field: { down: 160, floor: 70 },
  /** spins in a row to choose from, one ticket each */
  packs: [1, 5, 10],
  flow: { next: 0.35, nextQuick: 0.2, rest: 0.5, savour: { look: 0.02, s: 0.06, /** the gears come next: the last star rings out first and the winners' light with it; in the quick mode */ gears: 0.32, quick: 0.17 }, /** a window has gone: how soon it is seen, how long the eye has until a win goes on */ clear: { look: 0.05, s: 0.2 }, glowS: 2.6, big: 500, bigHold: 0.5, /** the next spin is asked for already: the sum is seen so long all the same */ glance: 0.15, video: 0.25,
    /** the prize is in the counter, or the video is smoke: the light comes back to the reels */
    dawn: 0.55,
    /** the back arrow goes for the discount and comes again */
    arrowS: 0.18,
    /** the counter speaks when the light has come this far; a big win shows its line first; how fast a win goes */
    say: 1.25, offS: 0.2,
    /** how dark the reels behind a won video are */
    behind: 0.5,
    /** how long the reels run for the pictures of a rare show on a slow net, s */
    patience: 15 },
  win: {
    lines: 3, duskS: 0.3,
  },
  /** «Лови шестерёнки»: eight gears jump out of the machine, three seconds to tap them; each makes a prize of the next spin more likely (how it
   *  looks: design/parts/reelsGears.ts). `fly`: the counter, where a caught one goes */
  catch: { n: 8, percent: 5, ready: 1.62, time: 3, clockK: 12, over: 60, fly: { x: 585, y: 270 } },
  /** sparks: the glow thrown about (units a second) */
  spark: { art: "rl_glow", unit: 128, sizeMin: 0.6, sizeMax: 1.3, lifeMin: 0.4, lifeMax: 0.8, g: 160, lift: 0.6, fade: 3, drag: 1.6 },
  /** the won video (its scene: reelsVideo.ts): the cuts it is shown in, the finger that leads it left (taken) or right (sold for a key), the hand that shows how */
  film: {
    /** the pieces of the video, cut one after another: how long each is on, how much bigger than the screen it is and grows, how far it slides, the flash of a cut */
    cut: { n: 5, s: 0.95, zoom: 1.12, grow: 0.22, slide: 0.03, flash: 0.5, flashS: 0.22 },
    /** the white light everything blue is tinted from (the reels' own glow is gold) */
    light: { r: 64, stops: [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,.62)"], [0.6, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,0)"]] as Stops },
    /** the swipe: how far it counts, a flick (units a ms, at least so far, the finger still moving), where a touch belongs to the phone; how quickly the window comes after the finger, a s */
    swipe: { far: 120, flick: 1, flickMin: 40, flickMs: 90, edge: 72, backS: 0.45, tap: 24, caughtS: 0.34, follow: 20 },
    hand: { /** the glove, turned so that it points up from below; its finger tip in the picture */ k: 0.86, ax: 0.012, ay: 0.985, turn: 2.2, /** on the frame's lower bar, units of the window */ y: 392, reach: 105, go: 0.4, stay: 0.16, home: 0.26, wait: 0.4, lead: 0.8, fadeS: 0.15 },
  },
  /** the discount: a curtain closes over the reels, behind it a small theatre with three chests of videos at the won price */
  sale: {
    n: 3, low: 220,
    /** units in one px of the main screen: its button, ribbon and plate stand on the stage as big as they are there */ px: 3,
    /** the height it was laid out for; how much of a shorter phone the things give (the rest the gaps); how big they get at most */
    tallAt: 2202, give: 0.6, most: 1,
    /** the chests' feet under the arch; the floor's far edge over them */
    base: 1490, horizon: 130, back: { w: 964, h: 855, over: 40 }, dim: 0.35, dimS: 0.4,
    light: { breath: 0.25, w0: 1.6 },
    beam: { x: 430, up: 60, turn: 0.4, sway: 0.08, w0: 0.7, tint: 0xffdf9e }, motes: { n: 16, s: 9, k: 0.15, a: 0.45, sway: 26, tint: 0xffecc8 },
    /** The round podium: its picture and how big that stands, units; from its top: where the chests stand on it, the middle of its window. The window's plate keeps its two ends (`cap`, in the
     *  pixels of its drawing) and is stretched between them. What stands in the window has units of its own size: the price, `room` wide at most. Its lamps are in the pixels of its drawing.
     *  Another picture: its name here, its size in `size`, its lamps; nothing in the code knows them */
    podium: { art: "rl_sc_podium", w: 1084, h: 335, surface: 59, window: 221, plaque: { art: "rl_sl_plaque", w: 890, h: 206, cap: 290 }, priceK: 0.78, room: 620, mirror: 0.45, mirrorA: 0.2, lampK: 0.6,
      lamps: [[25, 121], [54, 141], [120, 158], [207, 172], [305, 183], [420, 190], [934, 189], [1048, 181], [1147, 171], [1233, 157], [1300, 138], [1329, 120]] as readonly (readonly [number, number])[] },
    /** a chest, in the pixels of its drawing, its foot at 0 */
    chest: { dx: 336, mid: 0.9, side: 0.66, /** two videos out: the middle one hangs so much higher, units, over the frames of its neighbours; what is free over it under the plate; s; so much darker is the fan behind */ up: 270, free: 24, upS: 0.42, /** then the ones at the sides hang so much farther out and all of them are so much smaller: the middle one's lid covers nothing of them */ out: 72, less: 0.84, /** on a short phone it may hang only lower: the ones at the sides sink by this share of what is missing */ give: 0.6, dusk: 0.55, midY: 46, sideY: -26, /** one at the side whose video is out steps forward before the shut middle one: so far in, where its foot is, how much bigger */ fore: { in: 40, y: 22, k: 1.08, /** both of them: the middle one is still seen between them */ two: { in: 15, k: 1 } }, hit: [-340, -560, 680, 570], dustW: 260, shade: [5.4, 0.7, -8], /** the dark right under a foot: how far from the middle, how wide, how high, where, how dark; its colour */ foot: [222, 2.4, 0.42, 2, 1], footTint: 0xffffff, /** the shadow the middle one throws on what stands behind it: how wide, how high, where, how dark */ cast: [6.6, 4.8, -230, 0.6] },
    /** the lid turns by `swing`, rad: over a quarter its lining is seen */
    parts: { /** the lower edge of the box's back and of the stars in it */ box: 0, heap: -170, lid: -236, lidK: 0.955, lining: -338, swing: 2.5, edge: 0.03, lock: -152, lockK: 0.37, filmK: 1.35, glowY: -330, glow: 6.5 },
    /** a tapped chest: it hops, the lid flies back and the blurred video leaps out and hovers over it */
    look: { /** how it gives under the finger */ down: { wide: 1.025, flat: 0.94, s: 0.07, upS: 0.26 }, s: 0.42, lag: 0.12, glow: 0.17, k: 1.75, screenW: 276, screenH: 180, y: -770, from: -300, inS: 0.62, outS: 0.2, spin: 0.5, side: 0.03, bob: 12, bobW: 2.3, wideK: 1.1, flatK: 0.86 },
    /** a bought one: its lock turns, the video leaps out bigger, stands for `showS` and shrinks into its sign, which stays */
    take: { lockS: 0.2, turn: 6.283, press: 0.8, k0: 0.4, k: 1.05, grow: 1.08, growS: 0.4, awayS: 0.24, rest: -600, glow: 0.15, lagS: 0.12, wait: 0.74 },
    /** The empty chests go into the blow: the lid slams, then the chest flies to where the videos meet, the middle one last; so small there, how it turns. One that was not bought jumps off the stage to its side: how far, how high, s, how it turns */
    gone: { slamS: 0.07, s: 0.22, lag: 0.06, k: 0.15, turn: 0.5, up: 60, side: 1000, hop: 260, sideS: 0.34, sideTurn: 0.9 },
    /** the videos are bought: the balance runs down, they rise in a row, meet and are one clapper in a wheel of light, what was paid under the podium */
    bought: {
      y: 480, tint: 0xffdcae, signS: 0.16, sayS: 0.3, ready: 0.75,
      pay: { at: 0.3, s: 0.85, inAt: 0.12, inS: 0.16, pop: 1.14, popS: 0.4 },
      purse: { x: 0, k: 0.88, room: 580 },
      up: { s: 0.44, lag: 0.07, dx: 356, dy: -270, k: 1.02, turn: 0.1 }, merge: { at: 0.06, s: 0.34, k: 0.4, turn: 1.6 },
      /** One alone: it is quicker, its chest slides to the middle as the others hop off, the light out of it stands till the blow. `wait`: s from the tap to that; its video rises, falls into the light (which comes at that share of its rise); the balance runs down; the paid stars: one after another, in the air; the column: how bright, how long */
      one: { wait: 0.42, up: 0.3, merge: 0.24, core: 0.1, pay: 0.55, slideS: 0.24, /** the fan behind it comes out of its dusk at once */ dawnS: 0.3, stars: { every: 0.008, s: 0.34 }, column: { a: 1, s: 1.8 } },
      prize: { k: 1.12, from: 0.3, turn: -0.5, inS: 0.9, bob: 14, bobW: 1.9 }, count: { x: 276, y: 238, k: 0.96, step: 158, shade: 4.4, /** (after the clapper's snap) */ at: 0.08, inS: 0.11, from: 1.45, squash: 0.86, restS: 0.6 },
      rays: { inS: 0.34, from: 0.35 }, halo: { k: 7, a: 0.3, tint: 0xffe2c0 },
      flash: { from: 8, k: 19, s: 0.6, tint: 0xb8a88e }, bangs: { n: 16, size: 0.8, v: 1500, r: 160 },
    },
    /** the sign that covers the arch's word, in the pixels of its drawing: where it stands in the arch, the glass and what is written on it, its
     *  lamps; it drops from `from` over it and shudders; the arch's own lamps that stay in sight beside it */
    sign: { art: "rl_sc_sign", k: 0.64, x: 585, y: 214, from: 620, at: 0.6, inS: 0.34, upS: 0.32, glassY: 326, glass: 1010, titleK: 1.3, gap: 40, lampK: 0.85, swing: 0.022, calm: 0.22, w0: 24, thud: { n: 26, size: 0.9, v: 560 }, thudW: 900, arch: [0, 7],
      lamps: [[59, 276], [129, 226], [198, 201], [269, 189], [467, 186], [560, 172], [954, 173], [1046, 186], [1239, 189], [1313, 201], [1387, 229], [1453, 276]] as readonly (readonly [number, number])[] },
    /** What is said under the sign: the main screen's ribbon (its middle under the arch, how big, how far its tails hang under that) and its violet plate with a line of plain words under it.
     *  `alone`: after a purchase the line stands in the ribbon's place; `room`: the widest it may be, px of the main screen */
    now: { y: 141, ribbon: { tone: "legend", k: 0.78 }, low: 192, line: 264, alone: 10, room: 370, /** the line turns: s out, s in; from how small */ turn: { outS: 0.09, inS: 0.3, from: 0.72 } }, /** the app's own cross, 44 CSS px, its touch zone */ cross: { base: 1.2, sign: 0.69, hit: 160 },
    /** The main screen's buttons, in its px: green ones take, violet ones lead away. A great one is as its «ЗАБРАТЬ ВСЕ 3» (games/chest/saleParts.ts) */
    btns: {
      all: GREAT, both: GREAT, one: GREAT, some: GREAT, topup: GREAT, alone: { ...GREAT, w: 280, violet: true },
      more: HALF, last: HALF, stay: HALF, back: NEXT, closeSale: NEXT,
    },
    bar: { y: 196, gap: 36, most: 1110, from: 50, inS: 0.35, outS: 0.15 },
    /** the sum of the opened chests, the full one struck out */
    price: { turn: -0.16, strikeS: 0.3, nowS: 0.34, keepA: 0.95 },
    /** the sparks along the curtain's edges as they meet; its four moves (the folds and the trim: reelsPrize) */
    curtain: { dust: { burst: { n: 4, size: 0.7, v: 260 } }, shutS: 0.62, openS: 0.72, endS: 0.46, awayS: 0.8, /** the console is all but down (`sink`), s: the first of the gap is narrow */ sunkS: 0.86 },
    enter: { wait: 0.22, cross: 0.4, now: 0.6, fadeS: 0.2, chest: 0.2, strike: 0.6, /** the button comes last: the new price has just struck */ bar: 1.14, ready: 1.3 },
    /** the sign is not empty while the velvet closes: its words burn, then it flies off as the velvet shuts */ burn: { goS: 0.24, waitS: 0.42, a: 0.3 }, bangs: { n: 10, size: 0.8, v: 330 }, bangY: 380,
  },
} as const, home.reels);
