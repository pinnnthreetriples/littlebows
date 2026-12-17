// Letter motions of sticker text: stamp, slam, glint, shine, surge, live (design system; every value of their look lives here).
import { ease, time } from "../tokens";

export const lettersLook = {
  /** the resting scale every letter returns to */
  rest: { x: 1, y: 1 },
  /** letters drop in one by one from big and see-through, squash on landing, flash hot */
  stamp: {
    each: 0.055,
    from: 2.8,
    drop: { duration: time.medium1, ease: "power3.in" },
    /** the pivot offset (px) a letter starts from */
    pivotFrom: 10,
    squash: { x: 1.22, y: 0.8, duration: time.short1, ease: ease.out, at: 0.2 },
    settle: { duration: 0.5, ease: ease.spring, at: 0.255 },
    hot: { duration: time.long1, ease: ease.out, at: 0.19 },
  },
  /** the whole row slams down from big, letters wobble outward from the centre */
  slam: {
    rowFrom: 1.7,
    row: { duration: time.short4, ease: "power3.in" },
    /** per letter, per step away from the centre: the stagger of its wobble */
    letterStep: 0.028,
    hot: { duration: 0.55, ease: ease.out, at: 0.15, step: 0.03 },
    scaleFrom: { x: 1.2, y: 0.78 },
    scale: { duration: time.xlong2, ease: "elastic.out(1.3,0.35)", at: 0.16 },
    pivotFrom: -7,
    pivot: { duration: 0.5, ease: "back.out(3)", at: 0.16 },
  },
  /** one glint running through the letters: each lifts and flashes */
  glint: {
    each: 0.05,
    lift: 2.5,
    hotUp: { a: 0.85, duration: time.short3, ease: ease.out },
    hotDown: { a: 0, duration: time.medium3, ease: ease.in, at: 0.11 },
    liftUp: { duration: time.short3, ease: ease.out },
    grow: 1.07,
    back: { duration: time.medium4, ease: ease.popStrong, at: 0.11 },
  },
  /** a glint that repeats forever after `rest` seconds */
  shine: { delay: 1, rest: 4, each: 0.05, lift: 2.5 },
  /** letters rise in a fast wave, over and over */
  surge: {
    repeatDelay: 0.05,
    each: 0.035,
    rise: 6,
    grow: 1.12,
    up: { duration: time.short4, ease: ease.out },
    down: { duration: time.medium2, ease: ease.wave, at: 0.14 },
    hotUp: { a: 0.6, duration: time.short4 },
    hotDown: { a: 0, duration: time.medium2, at: 0.14 },
  },
  /** letters float up and down with a slight rock, out of step with each other */
  live: { amp: 7, rot: 2.2, dur: 0.9, phase: 0.13, ease: ease.wave },
} as const;
