// The discount plate's numbers (scenes/offerPlate.ts): where its parts stand in a width, right to left: the arrow, the clock's pill with the
// stopwatch over its left end, then the title gets the rest. A plate too narrow for all of them leaves some out: on an upright phone the
// arrow, then the stopwatch; in the panel beside the wheel the stopwatch alone, so that every panel's plate has its tag, words, clock and
// arrow and reads as a button. Pure (tests/unit/plate-fit.test.ts).
import { homeLook as H } from "../design/parts/home";

const OP = H.offerPlate, P = OP.pill;

export interface PlateFit {
  /** the middles of the arrow and of the stopwatch (null: left out) */
  arrow: number | null;
  watch: number | null;
  pill: { x: number; w: number };
  /** the middle of the clock's digits */
  clock: number;
  /** where the title starts and the room it has */
  title: { x: number; room: number };
}

/** `w`: the plate's width; `clock`: its digits'; `panel`: it stands in the panel beside the wheel */
export function plateFit(w: number, clock: number, panel: boolean): PlateFit {
  const whole = w >= H.comp.chevMinW, tight = panel && !whole, arrow = whole || panel, watch = !tight && w >= H.comp.watchMinW;
  const gap = tight ? OP.panel.gap : P.gap, textGap = tight ? OP.panel.textGap : OP.textGap, textX = tight ? OP.panel.textX : OP.textX;
  const end = arrow ? w - OP.chev.inset - OP.chev.size / 2 - gap : w - P.edge;
  // the pill is as wide as its clock's cells (they never change width): the digits never touch its ends
  const [left, right] = watch ? [P.padL, P.padR] : [P.padBare, P.padBare], pw = left + clock + right, x = end - pw, hand = x + OP.watch.over;
  return {
    arrow: arrow ? w - OP.chev.inset : null, watch: watch ? hand : null, pill: { x, w: pw }, clock: x + left + clock / 2,
    title: { x: textX, room: (watch ? hand - OP.watch.size / 2 : x) - textGap - textX },
  };
}
