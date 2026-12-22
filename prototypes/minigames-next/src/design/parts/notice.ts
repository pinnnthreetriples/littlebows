// The plate of a short message (ui/pixi/plateLine.ts, ui/notice.ts): the gold-framed violet capsule, a live medal that stands out
// of its left end, one line (or a few) of words. Used over any screen for a moment, and as a line of a sheet («Не хватает 177 ★»).
import { time } from "../tokens";

export const noticeLook = {
  /** the capsule: its least height (also the frame's corner), the room over and under a text of several lines, from the words to
   *  its far end; the widest it may be and the room it leaves at the screen's sides */
  plate: { h: 48, padY: 13, padX: 22, maxW: 358, side: 14 },
  /** the medal: its middle from the capsule's near end, half of its width, the words' distance from it */
  medal: { x: 25, r: 28, gap: 9 },
  /** «Не хватает 177 ★»: from the words to the number; the number set down to the middle of the words */
  priceGap: 7, priceDy: 2,
  /** the medals' pictures: widths, and the small tick of what has come (its middle off the medal's) */
  star: 60, ticket: 62, disc: 50,
  tick: { size: 24, x: 17, y: 15 },
  watch: { size: 48, btn: 19.2, btnY: -27.2, hand: 6.4, handY: 3.2, handAnchor: 0.86, steps: 8, hop: 2, hopFrac: 0.12 },
  /** the padlock: the body, its hole, the shackle behind it */
  lock: { body: 42, y: 6, hole: 17, holeY: 7, shackle: 27, shackleY: -14 },
  /** «!» on the red medal */
  bang: { y: -1 },
  /** the sign of the network on the violet medal: the box it is drawn in, the dot, the arcs' radii, their half angle (rad), the line */
  net: { w: 30, h: 26, baseY: 21.5, dot: 2.9, radii: [9.2, 16.4], half: 0.8, line: 3.7, y: -1, color: "white", shade: "violet16", shadeDy: 1.5 },
  /** the medal lives while the plate stands: the sway (degrees, seconds), the glint on it; the network's arcs blink */
  sway: { deg: 7, period: 1.7 },
  glint: { size: 26, x: 13, y: -14 },
  blink: { low: 0.45, period: 0.9 },
  /** where it stands: under the top's safe area; next to a box it keeps off, this gap; over that box only when it stays this far
   *  from the screen's top */
  top: 118, gap: 14, minTop: 56,
  /** seconds on the screen, from its start until it is gone (owner 2026-12-15: 2.5 s) */
  life: 2.5,
  /** it drops from `y` over its place, growing from `k`; the medal pops `at` later from `medalK`, turned; a refusal and a shortage shake their
   *  medal: degrees, times, seconds */
  in: { y: -34, k: 0.72, duration: time.long2, alpha: time.short4, at: 0.1, medalK: 0.2, turn: -70, medal: time.xlong1 },
  shake: { deg: 15, times: 5, step: 0.07, at: 0.5 },
  out: { y: -22, k: 0.9, duration: time.medium2 },
  /** full size */
  rest: { x: 1, y: 1 },
} as const;
