// «ДНИ ПОДРЯД»: the window of the gifts for days in a row and the flight of a gift (screens/sheets/streak*.ts). A file of its own:
// it comes with the window, not with the first download.
import { cta, time } from "../tokens";

export const streakLook = {
  hero: {
    /** on a low screen it shrinks down to `min` of its size; the window narrower than `w` shrinks it too */
    h: 176, min: 0.45, w: 250,
    rays: { size: 400, alpha: 0.5, spin: time.turn2 },
    halo: { size: 340, amp: 0.05, period: time.loop7, alpha: 0.6, lost: 0.25 },
    /** the gift in the middle; `asleep`: its light until today is played */
    art: { w: 168, y: 0, rise: 4, turn: 3, period: time.loop5, asleep: 0.86, sleepK: 0.86 },
    glints: [{ size: 30, x: -0.32, y: -0.26, lag: 0 }, { size: 24, x: 0.34, y: -0.12, lag: -1.1 }, { size: 22, x: 0.26, y: 0.34, lag: -1.9 }],
  },
  /** the strip of seven days: a medal each (`today`'s is larger), its number under it; the days ahead are dimmer */
  week: {
    /** the days stand closer than this on a narrow screen: they shrink with the room */
    pitch: 38,
    h: 62, y: 21, size: 34, today: 40, gift: 27, numY: 34, ahead: 0.7, glow: 74, longest: 0.05,
    check: { size: 16, x: 12, y: 11 }, halo: { size: 78, amp: 0.1, period: time.loop3 },
    /** the gift that waits shakes now and then, its medal `medal` times as much as the picture */
    tremble: { period: time.loop3, lasts: 0.7, beats: 5, deg: 7, medal: 1.6 },
    hop: { up: 7, rise: 0.12, fall: 0.36, settle: "bounce.out", flash: 0.8 },
    /** the day comes: from `at` the days before hop `step` apart, today's medal drops for `drop` from `from` of its size; the gift grows in the middle from `gift` on */
    enter: { at: 0.2, step: 0.04, drop: 0.22, from: 2.6, shine: 0.5, tick: 0.28, sparks: 9, after: 0.1, wave: 0.04, gift: 0.32, leap: 0.62, small: 0.05, shown: 0.15, turn: -40, grow: "back.inOut(1.6)", burst: 12 },
    lost: { n: 3, at: 0.6, step: 0.16, fall: 60, turn: 140, duration: 0.55, fade: 0.4, nod: 12 },
  },
  /** a gift narrower than this is drawn with its small picture */
  icon: 60,
  /** each gift: `k` its width to the ticket's, `turns` it makes on its way to the middle, `tilt` how it lies (degrees) */
  gift: { try: { k: 1, turns: 1, tilt: 0 }, key: { k: 1.25, turns: 1, tilt: -34 }, coupon: { k: 1.36, turns: 1, tilt: -6 }, stars: { k: 0.86, turns: 1, tilt: 0 } },
  /** the coupon at its own size `w`: the percent on its panel; in the window it stands at `y` with its clock `timer.y` under the middle */
  coupon: {
    w: 230, y: -24, pct: { x: 17, y: 0, fit: 120, bake: 1.4 },
    timer: { y: 62, h: 38, pad: 10, padR: 17, gap: 8, at: 0.62, pop: 0.4, watch: { size: 26, btn: 10.4, btnY: -14.7, hand: 3.5, handY: 1.7, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12 } },
  },
  /** the flight (screens/sheets/streakFlight.ts). The middle is at `y` of the height, the gift there `w` wide (at most `share` of the screen).
   *  `in`: the way to it (`x`, `y` from the middle in shares of the screen, `k` of the size there), `surge`: how uneven its pace, `near`: at the blow;
   *  it stands for `stop`, springs `back`, hangs for `hold`; `out`: it dips and is slung to its place, `end` wide */
  flight: {
    /** how loud each kind comes: a try is not a jackpot */
    sound: { try: 0.6, coupon: 0.6, key: 0.75, stars: 0.9 },
    y: 0.42, w: 230, share: 0.62, hurry: 2.4, dim: 0.6, dimIn: 0.6, dark: 0.7,
    in: { duration: 0.86, surge: 0.42, near: 1.45, way: [{ x: 0.17, y: 0.03, k: 1.35 }, { x: 0.07, y: -0.2, k: 0.6 }, { x: -0.17, y: -0.13, k: 0.3 }] },
    stop: 0.05, back: { damp: 9, speed: 12 }, creep: 0.12, hold: 0.58,
    out: { duration: 0.6, ease: 1.7, dip: { x: 0.03, y: 0.09, k: 1.18 }, bend: { x: 0.35, y: 0.45, out: 0.08, k: 0.7 } }, end: 48,
    lean: { step: 0.016, follow: 16, roll: 0.28, perSpeed: 0.0005, yaw: 0.6, yawPerSpeed: 0.0009, skew: 0.3, long: 0.16, longPerSpeed: 0.00009, still: 60 },
    ribbon: { points: 28, lasts: 0.3, w: 0.85, still: 0.4, fade: 2, alpha: 0.95, up: 0.55, color: "gold3" },
    halo: { size: 2, hit: 0.9, rest: 0.45 },
    camera: { zoom: 0.03, in: 0.9 },
    sparks: { start: 5, boom: 10, land: 6 },
    boom: { flash: { from: 360, to: 440, duration: time.long1 }, wave: { from: 250, to: 520, duration: time.long1 }, alpha: 0.6, coins: 5 },
    land: { from: 40, to: 150, duration: time.long1 },
  },
  big: { h: 38, fit: 0.96 },
  cta: { ...cta.main, top: 0, bottom: -8 },
} as const;
