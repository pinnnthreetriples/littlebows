// The bottom sheets (old ds sheet.css + shell/home/sheets.css + funnel/sheets.css): the shared sheet base and
// its common pieces (the look of each sheet: sheetsLate.ts; design system). Sizes are CSS px at the 390 phone;
// the old CSS numbers are kept as they were.
import { cta, ease, space, time } from "../tokens";

export const sheetsLook = {
  /** a scale back to normal */
  rest: { x: 1, y: 1 },
  /** the pack of tries that is a bargain (the almost sheet's middle row) */
  bigPack: 5,
  /** the base: the sheet box (a 9-slice panel), the ribbon on its top edge, the cross, the dim */
  layout: {
    /** the widest sheet, the gap to the screen sides and bottom */
    maxW: 430, side: 8, bottom: 8,
    /** the panel's border and the room above the first line (old .box: --pnl-w 28, padding-top 30) */
    border: 28, padTop: 30,
    /** gap between the lines of a sheet: the funnel sheets, the home sheets */
    gap: { funnel: 10, home: 12 },
    /** on a screen lower than `under` the lines stand closer: the same room above the first line and between them */
    tight: { under: 560, padTop: space[3], gap: 6 },
    /** `light`: the home's two gifts (owner 2026-12-22: «затемнения позади экрана лёгкие») */
    dim: { funnel: 0.74, home: 0.72, light: 0.5 },
    /** the ribbon: its pivot on the 362 × 140 holder, its top (from the panel's inside) and its size; on a screen narrower
     *  than the holder (`w`) at that size it shrinks to stand `side` off the screen's edges (at 320 its tails were cut) */
    ribbon: { pivotX: 181, pivotY: 42, top: -110, scale: 0.96, w: 362, side: 6 },
    /** the cross: size, the inner cross, its place from the panel's inside (right, top): over the ribbon's right
     *  shoulder, as in the win window */
    close: { size: 44, inner: 22, right: -22, top: -104 },
    /** how far the ribbon and the cross stand above the panel's top edge: the panel is never taller than the screen
     *  less this (on 320 × 480 the ribbon's word was cut off at the top) */
    hang: 92,
  },
  /** the least the picture block of the discount sheet shrinks to on a short screen; `corner`: the percent on the corner of
   *  its button (sheets/parts.ts PriceTag): height, padding, lean (degrees), its breath, the glint on its right end */
  tag: { offMin: 0.6, corner: { h: 32, pad: 13, turn: -6, pulse: { base: 1, amp: 0.06, period: time.loop2 }, glint: { size: 18, in: 6, lag: -0.7 } } },
  motion: {
    /** the panel starts this far below its place (share of its height) */
    hideK: 1.05,
    /** the panel rises over the phone's keyboard: what the keyboard covers of the line it keeps in view, plus `room`; `back`:
     *  after the field is left it waits this long for the keyboard to go before it comes down (a tap must not slide away) */
    lift: { room: 12, duration: time.medium3, back: 0.45 },
    ribbon: { from: 0.3, dy: 30, at: 0.16 },
    cross: { at: 0.3, turn: -90 },
    /** every line of a funnel sheet rises in: from, delay of the first, step */
    rows: { rise: 18, at: 0.22, step: 0.07 },
    /** the ribbon holder sways: degrees, lift (px) */
    sway: { deg: 1.4, lift: 2, period: time.loop10 },
    /** the cross turns over now and then: keyframes (share of the period, turn in degrees, scale) */
    flip: { period: time.loop11, frames: [[0, 0, 1], [0.8, 0, 1], [0.86, 90, 1.15], [0.93, 84, 1.15], [1, 0, 1]] },
    busyAlpha: 0.6,
  },
  /** the server's refusal said inside a sheet between its lines and its button (old ds sheet-notes.css .sheet .err): a red
   * plaque, white text; no animation, it is there or it is not */
  err: {
    /** gap to the panel's inside on both sides, padding, corner */
    margin: 4, padX: 12, padY: 8, radius: 14,
    fill: "red8", fillAlpha: 0.55, rim: "red3", rimAlpha: 0.8, rimW: 1.5,
  },
  text: {
    /** the gap between the words of a line with a word set apart, a share of the letters' size */
    word: { space: 0.3 },
  },
  /** small buttons (old .sb: a jelly or capsule with a label) */
  /** pad: from the button's edge to its first letter: the gold rim, 12 px of glass, the letters' outline (a tag and a price
   *  plate in a row have uiLook.tag's) */
  small: {
    h: 40, pad: 20, gap: 4,
  },
  /** a progress bar (old .bar in the almost rows) */
  /** fillGrow: the shortest piece of the fill, a short even capsule (owner 2026-12-15: at 10 % it was a drop) */
  bar: { h: 20, fillH: 14, fillInset: 3, fillGrow: 26, edge: 6, at: 0.35, duration: time.xlong3 },
  /** the old glint (star-glint): keyframes (share of the period, scale, turn in degrees, opacity) */
  glint: {
    period: time.loop6,
    frames: [[0, 0, 0, 0], [0.55, 0, 0, 0], [0.7, 1, 45, 1], [0.85, 0.3, 90, 0.4], [1, 0, 90, 0]],
  },
  /** the rays picture, round: baked at tex px, solid to `solid`, clear at `clear` (shares of the half size) */
  rays: { tex: 512, solid: 0.424, clear: 0.96 },
  /** a prize rig drawn small (the almost rows): the box the rig is drawn in, the "at rest" time */
  rig: { box: 160, rest: 99 },

  /** the window «чем платишь» inside the pay sheet: equal rows (the coin or the star, the word), `gap` between them,
   *  `top` over them (the ribbon's stars hang there), `bottom` under them; the picture stands `pad` from the row's end, the word `gap` after it */
  payChoice: {
    /** `sumGap`: from the word to what the way takes, at the row's end */
    row: { h: 62, gap: 12, icon: 40, pad: 16, wordGap: 8, slack: 10, sumGap: 8, sum: "num", eps: 0.01, press: 0.97 },
    /** the same where a word would have to shrink beside its sum */
    tight: { icon: 32, pad: 9, wordGap: 6, slack: 0, sum: "numS" },
    /** a screen too low for all the rows (a phone on its side): lower ones, closer */
    low: { h: 52, gap: 8 },
    /** the sum under the word, where there is no room beside it: the word goes up to the round corner and keeps off it */
    under: { slack: 9 },
    /** a row with a line under its word: where they stand, of the height */
    two: { word: 0.33, line: 0.7 },
    /** too few stars on the account: how dim the row is; it swells for a moment when it is tapped */
    short: { alpha: 0.5, deny: { pop: 1.04, duration: time.long1 } },
    /** `air`: more over the rows where the screen has it, so that they stand clear of the ribbon's tails */
    top: 34, air: 10, bottom: 8,
    /** the rows come in one after another */
    in: { rise: 14, step: 0.06, duration: time.medium3 },
  },
  /** the last step of a purchase from the account, a page after the pay window: the picture of what is bought, how many tries, a plate with two
   *  sums (a line `h` tall, the words `pad` from the plate's side, `gap` from a word to its sum at least; `beside`: its share of the width where the count stands beside it), a
   *  note, the button. `lock`: s the button takes no tap after the page has come (the second tap of a double one) */
  paySure: {
    art: { w: 170, h: 96, gap: space[2] }, count: { h: 34, gap: space[4] }, line: { h: 32, pad: space[4], padY: space[1], gap: space[2] }, beside: 0.66, note: { gap: space[3] },
    cta: { ...cta.main, top: space[2], bottom: -8 }, lock: 0.45,
  },
  ease: { pick: ease.spring, pop: ease.pop, out: ease.out },
} as const;
