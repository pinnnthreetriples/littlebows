// The look of the console's parts that move (games/reels/desk.ts, stone.ts, knobs.ts): the light in the ruby, the drums of the numbers, the
// buttons' answers. Units of the console's drawing, 2000 wide; times in s, turns in rad. Where everything stands and what a press means: `console` in reels.ts. The pictures: tools/make-desk.py, make-ruby.py.
import type { ArtName } from "../art";
import { ease } from "../tokens";

/** how big each picture of the console stands, units of its drawing */
export const deskSize = {
  // the painted parts (tools/make-console.py)
  rl_base: [2000, 797], rl_dk_arch: [2000, 330], rl_dk_foot: [2000, 44], rl_dk_ring: [580, 580], rl_dk_num: [895.7, 895.7], rl_dk_drape: [700, 466.7], rl_dk_shade: [2000, 778], rl_dk_shade2: [622, 194],
  rl_dk_gear_a: [290, 290], rl_dk_gear_b: [150, 150], rl_dk_gear_c: [92, 92], rl_dk_seat_top: [588, 221], rl_dk_seat_bet: [647, 221], rl_dk_seat_key: [316, 221], rl_dk_scallop: [101, 71], rl_dk_tassel: [62, 126.8],
  rl_dk_orn: [54, 54.1], rl_dk_rosette: [34, 43.3], rl_dk_star: [43, 40.6], rl_dk_star_back: [24, 22.5], rl_dk_scroll: [246, 119.7], rl_dk_loz: [138, 154.5], rl_dk_stone: [58, 81.3], rl_dk_bulb: [70.4, 70.4],
  rl_dk_ruby: [44.8, 44.8], rl_dk_rope: [18.6, 19.6], rl_dk_bead: [13, 13], rl_dk_petal: [115.6, 97.6], rl_dk_leaf: [80, 116.4],
  rl_gem: [462, 462], rl_gem_demo: [462, 462], rl_gem_hot: [462, 462], rl_gem_a: [462, 462], rl_gem_b: [462, 462], rl_gem_c: [462, 462],
  rl_arrow: [290, 290], rl_arrow_demo: [290, 290], rl_dk_demo_arch: [840, 250], rl_stop: [250, 250], rl_stop_in: [130, 130], rl_ticket: [172, 150],
  rl_cap_l: [562, 195], rl_cap_b: [621, 195], rl_cap_s: [290, 195], rl_cap_on: [290, 195], rl_btn_minus: [138, 138], rl_btn_plus: [138, 138],
  rl_i_minus: [83, 83], rl_i_plus: [83, 83], rl_i_fast: [118, 156], rl_i_auto: [167, 167], rl_i_play: [68, 68], rl_dl: [1232, 130],
  // the words of «Завод», units of the stage
  rl_ww_hint: [957, 398], rl_ww_more: [654, 294], rl_ww_go: [933, 271], rl_fw_w0: [1068, 243], rl_fw_h0: [1309, 484], rl_fw_w1: [945, 247], rl_fw_h1: [1186, 488], rl_ww_lasts: [905, 197],
} as const satisfies Partial<Record<ArtName, readonly [number, number]>>;

export const deskLook = {
  /** the light that goes round in the stone: three pictures of what flashes, a third of a quarter turn apart; each comes again a quarter further, where its facets lie on the same ones */
  fire: {
    glints: ["rl_gem_a", "rl_gem_b", "rl_gem_c"] as const, quarter: Math.PI / 2,
    /** a press lights it: how much more heat, flashes and pace, how soon that is over (a s) */ press: { heat: 0.9, glint: 0.7, pace: 26, rate: 2.6 },
    /** the heart beats with the ring that calls: so much more heat */ beat: 0.55, /** under a win that stands over the reels */ dusk: 0.8,
  },
  /** the square of «stop» is screwed into the stone: from how small, how far round, how far past its size on the way */
  stop: { from: 0.3, turn: -1.3, over: 3 },
  /** a number turns on a drum: how big the drum is, how far apart two digits stand on it, rad; a digit stays in the middle for so much of its way at both ends; the shade over the drum's edges: only while it turns (a s) */
  drum: { r: 132, turn: 0.92, stay: 0.22, /** a number so little over another is that one */ least: 0.001, lid: { h: 38, w: 160, end: 28, color: "50,28,128", from: 0, on: 22, off: 9 } },
  /** each digit's width in its box, then «×»; how big «×» is beside the number */
  digit: { box: 112, wide: [93, 48, 83, 84, 88, 82, 85, 78, 89, 85, 42], times: 0.86, /** clear over it in its box */ head: 16 },
  /** a number that has grown swells, a light flashes behind it */
  punch: { k: 0.2, s: 0.32, glow: 0.5, wide: 3.4, high: 1.7, tint: 0xffc66a },
  /** the plus turns over once at a tap */
  plus: { turn: -Math.PI / 2, s: 0.34, ease: ease.popStrong, k: 1.3 },
  /** the minus is drawn wide and springs back */
  minus: { x: 1.34, y: 0.62 },
  /** A tap on a button that can do nothing now: it shakes its head as the ruby does, its sign more than its glass. `stop`: the number of the row is at its end: its drum goes `by` more than it takes to be seen
   *  (digits), strikes and is thrown back, `hops` times lower and lower. `ruby`: the reels run: the ruby, which has them, flares so much. `rate`: how soon a button goes dull and comes alive, a s; alive again its sign
   *  hops, the plus after the minus */
  nay: { x: 22, glass: 0.45, s: 0.38, waves: 2.5, stop: { by: 0.27, up: 0.06, s: 0.42, hops: 2 }, ruby: 0.6, rate: 13, back: { k: 1.32, upS: 0.08, s: 0.42, lag: 0.08 } },
  /** off a key is calm violet glass with a gold sign; on its glass burns and the sign stands dark in the light */
  face: { sign: { off: 0xffffff, on: 0x5a1a7c }, rate: 14 },
  /** 0-attempts demo curved «БЕЗ ПРИЗОВ» plaque fitted over the console arch hump */
  demoArch: { x: 1000, y: 46, hit: { x: -385, y: 12, w: 770, h: 125 } },
  /** a plate goes down with the button on it: how far, how deep; the plate of the row leans to the side that is pressed, rad */
  plate: { down: 0.968, fall: 5, lean: 0.011, call: 1.07, /** the flash of one that is itself the button */ click: 0.45, /** the stars' plate as a volley strikes it */ blow: 0.04 },
  /** «fast» goes on: the bolt flares, jumps and throws sparks; while it is on it flickers now and then */
  bolt: {
    s: 0.5, hz: 74, jolt: 5, a: 0.9, k: 1.12, again: { every: 3.4, s: 0.2, a: 0.45 },
    sparks: { n: 7, v: 560, drag: 3.2, g: 420, size: 0.5, s: 0.55, tint: 0xffe2a0 },
  },
  /** «auto»: the two arrows are drawn back, let go, and run on; off, they go on round to where they stand; rad a second */
  auto: { back: -9, kick: 19, kickS: 0.45, rate: 2.3, follow: 9, home: 7, least: 0.5, /** the small square in them while they run */ stop: 0.36 },
} as const;
