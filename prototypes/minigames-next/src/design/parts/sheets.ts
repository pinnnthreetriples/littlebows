// The bottom sheets (old ds sheet.css + shell/home/sheets.css + funnel/sheets.css): the shared sheet base, and the look of the
// five sheets: tries shop, «almost enough», personal discount, «a key is needed», top-up (design system; every value of
// their look lives here). Sizes are CSS px at the 390 phone; the old CSS numbers are kept as they were.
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
    dim: { funnel: 0.74, home: 0.72 },
    /** the ribbon: its pivot on the 362 × 140 holder, its top (from the panel's inside) and its size */
    ribbon: { pivotX: 181, pivotY: 42, top: -110, scale: 0.96 },
    /** the cross: size, the inner cross, its place from the panel's inside (right, top): over the ribbon's right
     *  shoulder, as in the win window */
    close: { size: 44, inner: 22, right: -22, top: -104 },
    /** how far the ribbon and the cross stand above the panel's top edge: the panel is never taller than the screen
     *  less this (on 320 × 480 the ribbon's word was cut off at the top) */
    hang: 92,
  },
  /** the price (or percent) tag on a pay button's lower edge: its height, letters, star, gap and side padding, how far
   *  its middle is under the button's lower edge, the room it takes under the button, the least the picture block of the
   *  discount sheet shrinks to on a short screen */
  tag: { h: 30, size: 17, star: 18, gap: 4, pad: 14, dy: 4, hang: 29, offMin: 0.6 },
  motion: {
    /** the panel starts this far below its place (share of its height) */
    hideK: 1.05,
    ribbon: { from: 0.3, dy: 30, at: 0.16 },
    cross: { at: 0.3, turn: -90 },
    /** every line of a funnel sheet rises in: from, delay of the first, step */
    rows: { rise: 18, at: 0.22, step: 0.07 },
    shine: { delay: 0.8, rest: 3.6, lift: 3 },
    /** the ribbon holder sways: degrees, lift (px) */
    sway: { deg: 1.4, lift: 2, period: time.loop10 },
    /** the cross turns over now and then: keyframes (share of the period, turn in degrees, scale) */
    flip: { period: time.loop11, frames: [[0, 0, 1], [0.8, 0, 1], [0.86, 90, 1.15], [0.93, 84, 1.15], [1, 0, 1]] },
    busyAlpha: 0.6,
  },
  /** the server's refusal said inside a sheet between its lines and its button (old ds sheet-notes.css .sheet .err): a red
   * plaque, white text; no animation, it is there or it is not */
  err: {
    /** gap to the panel's inside on both sides, padding, corner, text size */
    margin: 4, padX: 12, padY: 8, radius: 14, size: 13,
    fill: "red8", fillAlpha: 0.55, rim: "red3", rimAlpha: 0.8, rimW: 1.5, text: "white", shadow: "ink5",
  },
  /** texts: the old sprite letters (size → outline width and depth), plain lines */
  text: {
    tone: { swMin: 2.2, swK: 0.1, swAdd: 1.4, depthMin: 1.5, depthK: 0.1 },
    note: { size: 13, color: "violet1" },
    /** the small gold caption over a number (old .cap2: Unbounded 700 9.5, tracking .04em) */
    cap2: { size: 12, track: 0.3 },
    /** a word set apart inside a line (old .sub b) */
    word: { space: 0.3 },
    /** the colour of a word set apart */
    hot: "gold5",
  },
  /** small buttons (old .sb: a jelly or capsule with a label) */
  /** pad: from the button's edge to its first letter: the gold rim, 12 px of glass, the letters' outline. padTight: the
   *  same for a tag and for a price plate in a row, which have no such room */
  small: {
    h: 40, pad: 20, padTight: 8, gap: 4,
    /** a button with its own height: the half of the border the content hangs out over */
    sheen: { period: 5, delay: 3, alpha: 0.5 },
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

  // ---- tries shop ----
  shop: {
    cta: { ...cta.wide, top: -6, bottom: -6 },
    /** gap: from the note to the packs: the chosen one is lifted, its tick stands over its corner */
    note: { size: 13, gap: 16 },
    cols: 3, gap: 8,
    pack: {
      border: 14, h: 129,
      /** parts, measured from the panel's top: ticket stack centre, count, price pill */
      stackY: 35, countY: 77, priceY: 107,
      /** tickets in the stack: for up to `one` tries 1, up to `few` 3, else 5 */
      tickets: { one: 1, few: 5, counts: [1, 3, 5] },
      stack: { w: 56, spread: 6, rise: 1.2, turn: 9, bob: 3, bobTurn: 4, bobPeriod: time.loop5 },
      count: { size: 20 },
      pill: { h: 22, pad: 10, gap: 4, star: 14, size: 13, alpha: 0.8 },
      /** the chosen one: lift, the green jelly inset, the glow behind; the glass opens from `from` of its size in `inT`
       *  and the card it left clears in `outT`; the hop and the settling take `duration` */
      on: { lift: 5, jelly: 7, border: 24, glowAlpha: 0.85, glowK: 1.5, from: 0.86, inT: time.short3, outT: time.short3, duration: time.medium3 },
      ok: { size: 26, right: 7, top: 5, duration: time.medium2 },
      /** the tickets hop: from this size (inside the card: at 1.3 they went over its frame), turn, time */
      pick: { from: 1.14, turn: -6, duration: time.medium4 },
    },
    crypto: { w: 280, h: 48, size: 13, fit: 210, press: 0.97 },
  },

  // ---- «almost enough» ----
  almost: {
    /** «почти хватает» only when the stars cover this share of the cheapest offer (owner 2026-12-15) */
    near: 0.8,
    have: { h: 34, gap: 4, star: 24, num: 20 },
    /** «ДОПЛАТИТЬ» once, over the column of what is left to pay (owner 2026-12-15: it stood in every row) */
    head: { h: 12, gap: 5 },
    rows: { gap: 10 },
    /** the video offer's price: the old demo's (the server states none) */
    demoVideo: 60,
    /** the old sheet's own demo prices of one try and the pack of five (funnel/sheets.js DEMO; signed in, both are the
     *  server's: the try price and the 5-pack, as in old) */
    demoTry1: 20, demoTry5: 90,
    /** one layout for every row (owner 2026-12-15): the picture inside the frame, the name and the price over the bar,
     *  one plate of what is left to pay, all the plates one width. The best offer differs by its green glass, its glow
     *  and the «ВЫГОДНО» tag on its corner, not by its size: nothing leaves the sheet's frame */
    row: {
      border: 12, pad: 24, content: 46, press: 0.98,
      jelly: 6, jellyBorder: 24,
      /** the picture; on a sheet narrower inside than `minW` the rows go without it and the name takes its room, so the
       *  name is not squeezed under legible.px */
      ic: { size: 46, left: 0, flow: 44, minW: 300 },
      gap: 6,
      midH: 39, r1: 20, gapV: 5,
      /** pad: the outline around the letters of the name and of the price (the fit counts letters only) */
      name: { size: 12.5, fitMin: 272, fitOk: 240, pad: 12 },
      price: { size: 13, star: 15, gap: 2 },
      /** enough stars: a round plate with the check alone (owner 2026-12-15: the word «ХВАТАЕТ» left the name no room) */
      pay: { minW: 68, h: 34, inset: 0, num: 15, star: 17, ok: 11, check: 20, okW: 46 },
      tag: { x: -2, y: -11, h: 24, size: 12, turn: 5, tilt: 2, period: time.loop6 },
      glow: { inset: 8, alpha: 0.9, low: 0.35, period: time.loop2 },
    },
  },

  // ---- personal discount ----
  offer: {
    off: { h: 150, halo: 300, haloAlpha: 0.85, spin: time.turn2 },
    /** pct: the player's percent (-5 % … -100 %) in the letters a two-digit one had (27 px fitted into 74 px came to 21);
     *  one digit keeps that size, three are fitted into 82 px (a real minus U+2212 is wider than a hyphen; not under 0.8 of it) */
    tag: { w: 96, h: 134, ring: { w: 44, x: 27, y: -22 }, pct: { size: 21.5, fit: 82, y: 80, sw: 4, depth: 3, base: 1, amp: 0.06, period: time.loop2 }, swing: 7, period: time.loop7, pivotY: 0.02 },
    /** the glints sit on the tag and swing with it (owner 2026-12-14: a glint in the empty air looked stray): x from the
     *  tag's middle and y from its top, as shares of its width and height */
    glints: [{ size: 22, x: -0.36, y: 0.16, lag: 0 }, { size: 18, x: 0.38, y: 0.5, lag: -1.1 }, { size: 16, x: -0.28, y: 0.88, lag: -1.9 }],
    cap: { h: 46, pad: 6, gap: 8, watch: { size: 36, btn: 14.4, btnY: -20.4, btnHop: 1.5, hand: 4.8, handY: 2.4, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12, flameAnchor: 0.9 }, time: { size: 19, sw: 3.5, depth: 3, minW: 118 }, flame: 26, flicker: { lo: 0.92, hi: 1.06, turn: 3, period: time.long3 } },
    /** fit: «КУПИТЬ ВИДЕО» is not squeezed under 0.8 of its size (owner 2026-12-15) */
    cta: { ...cta.wide, fit: 0.72, top: -2, bottom: -6 },
  },

  // ---- a key is needed ----
  key: {
    h: 132,
    halo: { size: 260, period: time.loop7, lo: 0.9, hi: 1.06 },
    key: { w: 190, turn0: -24, turn1: -15, rise: 9, period: time.loop8, pivotX: 0.3, gem: 0.9, gemPeriod: time.loop3 },
    glints: [{ size: 30, x: 0.2, y: 0.14, lag: 0 }, { size: 30, x: 0.82, y: 0.5, lag: -1.1 }],
    cta: { ...cta.compact, top: -4, bottom: -8 },
  },

  // ---- the secret room, for one with no key yet (owner 2026-12-14: lure them in, not just «need a key») ----
  lure: {
    halo: { size: 300, period: time.loop7, lo: 0.9, hi: 1.06 },
    /** «ВЫИГРЫВАЙ ЗВЁЗДЫ» with a star on top, `pad` under the block's top edge (owner 2026-12-14: on the spacing scale);
     *  the words shrink so that they and the star fit the sheet's inner width */
    prize: { pad: space[4], size: 27, star: 34, gap: space[2], line: 32, squeeze: 0.75 },
    /** the heap of stars `gap` under the words (never under them), bobbing; the block ends `pad` under it */
    heap: { w: 160, gap: space[2], pad: space[1], bob: 4, period: time.loop5,
      /** on a short screen the heap gives up its height down to `min` of its size; with even less room it goes */
      min: 0.45 },
    glints: [{ size: 30, x: 0.16, y: 0.2, lag: 0 }, { size: 26, x: 0.84, y: 0.36, lag: -1.1 }, { size: 22, x: 0.74, y: 0.9, lag: -1.9 }],
    /** three steps on violet plates with an arrow between: icon, two lines under it (`textH`; a longer text makes all
     *  three plates taller), `side` off the plate's edges */
    steps: { h: 104, gap: space[4], border: 14, icon: 44, iconY: 32, textY: 74, textH: 35, size: 12, arrow: 20, side: 8, art: ["ic_video", "nt_key", "rb_star"] },
    /** «КРУТИТЬ»: the compact button, as the key sheet's (the main one was too big for this sheet) */
    cta: { ...cta.compact, top: -4, bottom: -8 },
  },

  // ---- top-up ----
  topup: {
    /** gap: from the note to the amounts: the picked one's tick stands over its corner (as the shop's) */
    note: { top: 1, gap: 16 },
    packs: { cols: 2, gapX: 6, gapY: 14, padX: 4, padBottom: 6, h: 40, size: 17, star: 24, shift: 8 },
    /** the picked amount: it pops from this size back to its own; the soft light under it */
    on: { pop: 1.07, glow: "green5", glowAlpha: 0.55, glowK: 1.3, duration: time.medium2 },
    tick: { size: 22, right: 8, y: 4, duration: time.medium3 },
    cta: { ...cta.main, top: -4, bottom: -8 },
    /** the «КРИПТОЙ» capsule under the pay button: the gap over it and under it */
    crypto: { top: 14, bottom: 0 },
  },
  ease: { pick: ease.spring, pop: ease.pop, out: ease.out },
} as const;
