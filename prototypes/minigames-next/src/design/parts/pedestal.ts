// The stand under the wheel in the game and the night room: its base, seven lamps, two coin heaps and the coins that
// flip out of them (old wheel/pedestal.js). Wheel units, y down from the hub (design system).
import { time } from "../tokens";

export const pedestalLook = {
  layout: {
    /** the base's width, and how far below the rim (RO) its foot stands */
    baseW: 560, footBelowRim: 172,
    /** the foot sinks by this much as the camera comes in, and by this much while the stand has not risen yet */
    sink: 110, rise: 150,
    /** the lamps: x = (x0 + j * step - mid) * k, y = -(y0 + curve * (j - 3)^2) * k above the foot */
    lamps: { count: 7, x0: 80, step: 89.7, mid: 350, y0: 42, curve: 0.9, k: 0.8, centre: 3, size: 34 },
    /** the heaps: x of the middle, width, phase, side (1 = coin flies right) */
    heaps: [
      { art: "st_heap", x: -318, w: 250, phase: 0, dir: 1 },
      { art: "st_heap2", x: 322, w: 210, phase: 1.7, dir: -1 },
    ],
    heapDrop: 14,
    coinW: 54,
    /** the night room's stand (docs/ROOM-NIGHT.md): base width and foot in the night wheel's units
     *  (wheelLook.night.unit), the heaps' pictures in the day ones' places; its seven lamps are drawn in the base: the
     *  running light rides over them as over the day ones (the same formula in the picture's own pixels, k = baseW /
     *  1917 px), in the night's lit lamp */
    night: {
      base: "nb_stand", baseW: 488, foot: 605, heaps: ["nb_heap", "nb_heap_gem"], coin: "nb_coin",
      lamps: { count: 7, x0: 198, step: 253, mid: 958.5, y0: 86, curve: 4.44, k: 488 / 1917, centre: 3, size: 22, art: "nw_bulb_on" },
    },
  },
  motion: {
    /** a tick of the wheel makes the stand beat: exp(-dt * decay) */
    beatDecay: 9,
    /** the base's breathing glow: alpha = base + amp * sin(speed * t) + beat * tick */
    breath: { base: 0.1, amp: 0.1, speed: 2.6, tick: 0.3 },
    /** the running light along the lamps */
    run: { speed: 0.5, span: 6, width: 0.7, floor: 0.12, gain: 0.88, tick: 0.6 },
    lampGlow: { inner: 34, outer: 50, glint: 110, glintFrom: 0.35, glintOn: 0.45, glintGain: 1.6 },
    /** a heap bobs: scale 1 + bob, 1 - bob */
    bob: { rest: 1, amp: 0.012, speed: 2, tick: 0.05 },
    /** a coin flies out of each heap: period part, length, shift, path */
    coin: { speed: 0.31, phaseK: 0.4, len: 0.32, startX: 20, reachX: 70, rise: 190, fall: 210, lift: 0.5, turns: 5, flip: 11, flipMin: 0.1, flipRange: 0.9 },
    /** three twinkles on each heap: x and y share of the heap, phase */
    glints: [
      { x: -0.22, y: 0.55, phase: 0 },
      { x: 0.2, y: 0.78, phase: 2.1 },
      { x: 0.02, y: 0.3, phase: 4.2 },
    ],
    glint: { size: 90, speed: 1.7, power: 14, min: 2 },
    /** the stand fades while the camera comes in: from, to; hidden past `hideAt`; fades in with `ped` times `pedGain` */
    leave: { from: 0.35, to: 0.9, hideAt: 0.98, pedGain: 1.6, minPed: 0.01 },
    /** home to game: the stand rises (old shell/game.js) */
    rise: { duration: time.long4, ease: "back.out(1.7)" },
    riseAt: 0.5,
    fall: { duration: time.medium3 },
    fallAt: 0,
  },
} as const;
