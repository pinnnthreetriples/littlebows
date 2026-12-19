// The spin's motion and mechanics: launch, cruise, taps and turbo, the decay onto the decided sector, near misses,
// landing (design system; every value of its look lives here).
import { ease, time } from "../tokens";

export const spinLook = {
  /** cruise speed (rad/s), cruise seconds, decay seconds */
  base: 10.5,
  cruise: 4.4,
  decaySeconds: 9,
  /** old ds/shows.js TURBO and turbo.js: mechanic tuning */
  turbo: { taps: 18, seconds: 2.6, stages: [0.34, 0.67], boost: 2.8, boostMax: 9, drainAfter: 0.45, drain: 0.1 },
  /** the decay ease: cumulative of exp(-rate t) * min(1, (1-t)/tail)^power, normalised */
  decayCurve: { samples: 200, rate: 5.4, tail: 0.1, power: 0.6 },
  tap: {
    /** extra boost per tap: share of turbo.boost */
    boostShare: 0.6,
    /** the boost ceiling grows by this factor in turbo */
    turboMax: 1.9,
    /** a tap keeps cruise going: up to this second of the spin, at least this many seconds left */
    keepUntil: 9.5,
    keepLeft: 1.3,
    /** screen shake on a new stage: base * stage */
    shake: 0.35,
    shakeOut: { duration: time.medium4, ease: ease.out },
    punch: { base: 0.014, perStage: 0.006 },
    punchOut: { duration: time.medium1, ease: ease.out },
  },
  fire: {
    /** the turbo fires: the wheel draws in (anticipation) and lets go at the hit, `hitAt` s after the 18th tap; the
     *  shake, the heat and the speed lines start at the hit (the scene springs the wheel then) */
    hitAt: 0.15,
    punch: { to: -0.035, duration: 0.13, ease: ease.inStrong, back: { duration: 0.12, ease: "power4.out" } },
    shake: { from: 1, to: 0.2, duration: 0.6, ease: ease.out },
    heat: { duration: 0.25 },
  },
  frame: {
    /** heat follows energy above the first stage: gain, speed */
    heatGain: 0.7,
    heatSpeed: 6,
    /** motion blur follows the step: speed */
    blurSpeed: 10,
    /** tension: the wheel is slow and close to its stop */
    tenseSlow: 1.1,
    tenseUp: 1.6,
    tenseDown: 7,
  },
  launch: {
    /** wind back (rad) */
    windBack: 0.18,
    windBackTime: { duration: 0.38, ease: ease.out },
    /** a spin thrown by the finger (old spin.js): no wind-back, the wheel goes on the way it was thrown (rad per unit of speed) */
    flickTurn: 0.1,
    flickTime: { duration: 0.1, ease: ease.linear },
  },
  /** THE CAMERA'S MOVE IN at the press (owner 2026-12-16: «слишком быстрое приближение, сделать пружинистое плавное
   *  приближение качественное проработанное»; 2.2 s was limp, 0.86 s too fast): it starts with the wheel's wind-back. The
   *  camera's z runs through `keys` ([time s, z]): a short draw back (the wheel shrinks a little), a confident smooth move
   *  in, a small overshoot past the target, a soft settle a hair under it and the rest at 1. Between two keys the move eases
   *  in and out (smoothstep): it stands still at every key, so there is no jump of the speed anywhere, and none of the scale
   *  at the start or the end. Press to rest: the last key's time (1.36 s). The player's UI waits for `settled` (the turbo's
   *  bar). `accent`: the flash of light (`S.lunge`) peaks `at` s, as the camera reaches its overshoot. */
  camera: {
    /** the spring (fx/curves.ts `sprung`; owner 2026-12-16: «динамичную эффект пружинки»): the wheel draws back `back` of the
     *  way over `backT` s, then flies in on a spring of `freq` rad/s that rings out with `damp`: one clear overshoot (about a
     *  tenth past the target), a small swing back and rest about 1.2 s after the press */
    spring: { back: 0.06, backT: 0.2, freq: 9.5, damp: 0.56 },
    /** the flash of light (`S.lunge`) peaks with the spring's first overshoot: it starts `in.duration` before it */
    accent: { in: { duration: 0.14, ease: ease.out }, out: { duration: 0.45, ease: ease.out } },
  },
  cruiseStart: { from: 2.5, duration: time.xlong2, ease: ease.in },
  settle: {
    heat: { duration: 1.1, ease: ease.out },
    shake: { duration: time.xlong2, ease: ease.out },
  },
  decay: {
    /** whole turns back from the distance the wheel wants to roll */
    turnsBack: 5,
    /** the decay is driven by the table, so the tween itself is linear */
    ease: ease.linear,
    /** near-miss odds: back below `back`, over below `over`, else plain */
    odds: { back: 0.25, over: 0.45 },
    /** the stop inside the sector, in sectors: back, over, plain (offset + random * span) */
    back: 0.52,
    over: -0.53,
    plain: { offset: -0.1, span: 0.2 },
    landDelay: 0.55,
    nearHold: 0.45,
    tremble: { back: 0.08, over: 0.02 },
    /** where the near miss ends, in sectors (owner 2026-12-19: near the middle — the pointer stood on the divider and
     *  the room's prize at the screen's edge) */
    end: { back: 0.1, over: -0.1 },
    endMove: { back: { duration: 0.55, ease: ease.out }, over: { duration: 0.6, ease: ease.pop } },
    landAfterNear: 0.4,
  },
  land: { tense: { duration: time.long1 } },
  /** after the win window: the wheel squares up and the camera goes back out */
  settleBack: {
    dim: { duration: time.medium4, ease: ease.in },
    turn: { z: 0, duration: time.xlong3, ease: ease.inOut },
  },
  draw: {
    runSpin: {
      k1: 9, // let turbo = false, sinceTap = 9, spinT = 0;
    },
  },
} as const;
