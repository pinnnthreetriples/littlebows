// Turbo's pictures: the tap meter, tap rings, hot streaks, speed lines, the burst and the word (design system;
// every value of its look lives here).
import { ease, time } from "../tokens";

export const turboLook = {
  /** the resting scale of the bar */
  rest: { x: 1, y: 1 },
  meter: {
    /** the bar's width (px) */
    w: 346,
    /** the word (ЖМИ! / ЕЩЁ! / ДАВАЙ!): old wheel/bar.js, size 34 in a 236 px fit */
    word: { fit: 236, tone: { size: 34, sw: 4.5, depth: 4 } },
    /** the hot fill: its width and height as shares of the bar */
    fillW: 0.8786,
    fillH: 0.6973,
    fillTop: 0.1456,
    /** the child index the fill takes in the bar */
    fillAt: 3,
    /** it comes up from this far below (px) */
    riseFrom: 150,
    in: { duration: time.long3, ease: ease.pop },
    out: { duration: time.medium3 },
  },
  stage: {
    /** the bar pops from base + perStage * stage down to 1 */
    pop: { base: 1.08, perStage: 0.02, duration: time.medium1, ease: ease.out },
  },
  tap: {
    ring: { k: 1.6, v: 2.6 },
    /** sparks: count base + perStage * stage, size base + perStage * stage */
    sparks: { count: 6, countPerStage: 2, size: 1, sizePerStage: 0.2 },
    pop: { base: 1.06, perStage: 0.02, duration: time.medium1, ease: ease.out },
  },
  burst: {
    /** [size k, speed v] of the three rings */
    rings: [[2.6, 1.7], [3.6, 1.45], [4.8, 1.25]],
    sparks: { count: 38, size: 2.2 },
    confetti: { above: 200, count: 26 },
    word: {
      /** the word starts at this scale */
      rest: 1,
      /** it lands from this scale, clear (old motion slamIn) */
      slamIn: { from: 2.6, duration: time.medium1, ease: ease.inStrong },
      size: 60, sw: 6, depth: 6, fit: 340,
      /** it flies up and out at this time (s) */
      outAt: 1.35,
      out: { rise: 70, duration: time.long2, ease: ease.in },
      grow: 1.3,
    },
  },
  fill: {
    /** the fill's width: base + gain * energy; its alpha: base + gain * energy + pulse * sin(t * speed) */
    base: 0.14,
    gain: 0.86,
    alpha: { base: 0.35, gain: 0.4, pulse: 0.15, speed: 14 },
    /** the bar trembles at the last stage: amplitude (px), speed */
    tremble: { amp: 1.6, speed: 52 },
  },
  rings: {
    /** a ring's size: (base + a * grow) * k * half */
    base: 40,
    grow: 150,
    half: 0.5,
    alpha: 0.9,
  },
  /** hot light racing over the glass (wheel units) */
  streaks: {
    count: 28,
    r0: 120,
    rSpan: 280,
    rPrime: 97,
    speedBase: 1.3,
    speedStep: 0.18,
    drift: 1.2,
    golden: 2.399,
    len: 0.24,
    lenStep: 0.08,
    width: 3,
    widthStep: 1.8,
    alpha: 0.55,
  },
  /** speed lines out of the screen centre */
  warp: {
    count: 52,
    speed: 1.6,
    phase: 0.618,
    golden: 2.399,
    r0: 120,
    r0Reach: 520,
    len: 50,
    lenReach: 230,
    width: 2,
    widthStep: 1.7,
    alpha: 0.8,
  },
  draw: {
    update: {
      k1: 0.01, // if (S.heat > 0.01) {
      k2: 0.01, // if (S.warp > 0.01) {
    },
  },
} as const;
