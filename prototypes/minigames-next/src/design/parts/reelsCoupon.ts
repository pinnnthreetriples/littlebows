// The look of a won coupon in «Барабаны» (games/reels/coupon.ts, couponCard.ts, couponCaps.ts): each mask of the line throws a torn piece of the voucher up out of itself, the
// three wind into one, a blow makes the coupon whole, «−20 %» is stamped on it, the seal slams down, two capsules slide out from behind it and say what it is for and how long
// it lives; then it is folded and flies to the way back, to the main screen, where it waits. Units of the stage 1170 wide, times in s, turns in rad.
export const couponLook = {
  /** the voucher's own size, units; the two halves it is folded into meet in its middle */
  w: 1000, h: 482.4,
  /** the pieces: where the middle of each stands in the whole; how much each is turned as it hangs over its mask */
  pieces: { art: ["rl_cu_a", "rl_cu_b", "rl_cu_c"], x: [-307.7, 16.9, 319.5], lean: [-0.3, 0.14, 0.34] },
  /** Where all of it stands: the coupon and its capsules together in the middle of the field; it is so wide, and smaller where the field is low: the room over it and under it */
  place: { room: 30, tall: 815, /** the coupon's middle over the middle of all of it */ up: 164 },
  /** out of a mask: so long after its blow; out of its mouth, from how small, how far up, how big; the way up s, over; it hangs and sways; its spin on the way */
  thrown: { from: 0.12, k: 0.46, up: 172, s: 0.34, over: 2.1, spin: 6.283, sway: 0.09, hz: 7, bob: 9, streaks: 9, bits: 5, /** the last one hangs so long before they go */ hang: 0.2, /** if a mask's blow does not come, s */ late: 1.1 },
  /** they draw back, then wind into the middle, round each other and each round itself, and are one voucher again, `end` big, as the blow falls; the gaps between them at the last */
  wind: { s: 0.62, back: 0.12, backS: 0.2, turns: 1, pow: 2.3, end: 0.66, gap: 1.45, grow: 0.16,
    tail: { step: 34, v: 210, size: 300, life: 0.24, fade: 4.6, a: 0.75 }, core: { k: 5, a: 0.85, hz: 26 }, pull: { every: 0.05, r: 540, life: 0.3, size: 180, fade: 6 } },
  /** the blow: the voucher leaps out of it; the light, the rings, the paper; how hard the theatre feels it */
  blow: {
    from: 0.6, s: 0.42, over: 2.6, turn: -0.075, quake: 17, camera: { k: 0.045, s: 0.5 }, streaks: 24, lamps: 1,
    flash: { from: 3, k: 15, s: 0.24, a: 0.3, tint: 0xfff0dc }, hoops: [[0, 0.5, 4.6, 0.6], [0.09, 0.4, 3.1, 0.6]] as readonly (readonly [number, number, number, number])[], hoopA: 0.85, hoop: 0xffd6a4,
    /** the seams are light for a moment */ hot: 0.5,
  },
  /** what it hangs before: the reels go down, a star of light, rays that turn */
  behind: {
    dusk: { tint: 0x060a34, a: 0.86, kx: 13.6, ky: 12, inS: 0.2 }, glow: { tint: 0x7a5cff, k: 13, a: 0.62 }, rays: { tint: 0xffdcae, from: 0.4, k: 2, a: 0.42, turn: -0.17, s: 0.45 }, star: { tint: 0xffe8cc, k: 2.5, from: 0.6, a: 0.5, turn: 0.4, breath: 0.06, hz: 4.6 },
    y: 60, outS: 0.2,
  },
  /** paper in the reels' colours, thrown up from behind it: it falls down behind it too */
  paper: { n: 34, wide: 420, v: 760, up: 1500, g: 1700, drag: 0.9, size: 26, sizeMax: 48, life: 1.9, fade: 2.6, sway: 80, flip: 4, flipMax: 10, tints: [0xffcf4a, 0xff3e5c, 0x7a5cff, 0xffffff, 0x4a7cff], stars: 7, star: 44, starMax: 82 },
  /** «−20 %» in the figures of the discount: how big, where on the voucher's panel, how wide it may be; one after another: when after the blow, the next one's lag; how each comes down, s */
  sum: { x: 76, k: 0.94, room: 612, w: { minus: 127, gap: 14, pct: 278 }, at: 0.24, lag: 0.085, s: 0.12, from: 2.1, inU: 0.25, over: 0.17, overS: 0.28, hot: 0.36, streaks: 6, last: 12, kick: 150, lean: 0.35, quake: 5 },
  /** the seal: where, how it lies; it hangs high for a breath, drops, turning, and drives the corner down; its light */
  seal: { x: 438, y: 150, k: 0.64, turn: 0.13, /** its picture hangs by the middle of the gear */ pin: 0.378, at: 0.2, s: 0.2, from: 2.5, spin: -1.5, squash: 0.2, squashS: 0.34, kick: 620, lean: 2.1, quake: 13, lamps: 0.9, streaks: 16, glow: { size: 760, grow: 0.7, life: 0.34, fade: 4 }, sway: 0.05, hz: 1.7 },
  /** It hangs in the air by springs: [pull, drag]: a blow drives it down (units a second) and leans it (rad a second); it breathes */
  hang: { y: [520, 15], a: [300, 9], most: 46, lean: 0.12, breath: 0.012, hz: 2.5, sway: 0.011, swayHz: 1.45, float: 5 },
  /** a light that runs along the gold rim, over and over; the glitter of the gold; the sheet of light that crosses the whole of it */
  rim: { first: 0.15, every: 1.15, s: 0.95, k: 2.1, a: 0.95, in: 17, tint: 0xfff0d0, glints: { every: 0.16, at: [[-470, -212], [470, -212], [-470, 212], [452, 190], [-344, -60], [-250, -226], [180, -226], [80, 226], [-330, 226], [310, -226]] as readonly (readonly [number, number])[] } },
  gleam: { first: 0.3, every: 1.3, s: 0.62, half: 150, lean: 0.45, strips: 7, a: 0.072, tint: 0xffe2c8 },
  /** While it stands it is alive: as that sheet of light crosses it each sign leaps as the light passes it, then the seal, and the whole gives. How far, for how long (a share of the way across), when the seal's turn is (s after the light has set off), how it gives */
  beat: { k: 0.17, wide: 0.42, seal: { at: 0.5, s: 0.26, k: 0.16 }, kick: 130, lean: 0.55, swing: 0.4 },
  /** The capsules: the first slides down from behind the coupon, the second from behind the first. The picture's ends, which are not stretched; how wide each is, its middle under the coupon's, how big
   *  its picture stands; when after the seal's blow, s, over; the second one swings on: [pull, drag], how far a blow throws it */
  caps: {
    end: 210, dy: 6, inS: 0.3, over: 1.9, outS: 0.13, /** as they come out they are so much narrower */ thin: 0.72,
    word: { y: 350, w: 1146, k: 0.98, room: 884, letters: 0.38, at: 0.05, from: 170 }, life: { y: 494, w: 700, k: 0.86, letters: 0.5, at: 0.25, from: 120, gap: 22, swing: [120, 3.2], throws: 0.85, idle: 0.014, hz: 1.5 },
    /** the stopwatch: px of the main screen; it is so much bigger here, in units; it shakes as it comes, its hand flies round once: the day it has begun to count */
    watch: { look: { size: 30, btn: 12, btnY: -17, hand: 4, handY: 2, handAnchor: 0.86, steps: 8, hop: 1.7, hopFrac: 0.12 }, k: 3, wide: 92, dy: -2, whirl: 0.7, shake: 0.16, shakeHz: 30, shakeS: 0.5 }, clack: { v: 170, streaks: 5 },
  },
  /** It stands so long once all of it is there; a tap hurries what comes (so much quicker), then ends the stand, but not before it has been seen for `least`; the quick mode is so much quicker and
   *  stands so long */
  stand: { s: 2.35, least: 0.5, hurry: 2.6, quick: 1.75, quickS: 1.35 },
  /** The capsules slip back; it crouches, its upper half is folded down with a snap; then it draws back and flies in an arc to the way back, smaller and smaller, its light after it */
  fold: { at: 0.09, s: 0.15, snapS: 0.13, squash: 0.12, shade: 0x8a7ab4, dust: 12, up: 34, quake: 6 },
  fly: { crouch: 0.12, back: 46, s: 0.42, pow: 1.75, arc: 210, end: 0.085, turn: -0.5, stretch: 0.12, tail: { ax: 1, long: 3, wide: 7, a: 0.6 }, step: 46, streaks: 14, glow: { size: 620, grow: 0.9, life: 0.4, fade: 3.4 } },
  /** the way back takes it: the arrow is struck back, rings, turns to and fro; a glint on it, then twice more */
  taken: { k: 1.36, downS: 0.07, s: 0.7, turn: 0.3, turnS: 0.6, glint: { size: 46, k: 1.5, s: 0.32, n: 3, lag: 0.33, x: -9, y: -10 } },
} as const;

export const couponSize = { rl_cu_body: [1000, 482.4], rl_cu_a: [384.6, 482.4], rl_cu_b: [345.6, 482.4], rl_cu_c: [361, 482.4], rl_cu_back: [1000, 241.2], rl_cu_seal: [339.7, 360.3] } as const;
