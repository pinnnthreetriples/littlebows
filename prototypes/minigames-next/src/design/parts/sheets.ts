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
    note: { gap: 16 },
    cols: 3, gap: 8,
    pack: {
      border: 14, h: 129,
      /** parts, measured from the panel's top: ticket stack centre, count, price pill */
      stackY: 35, countY: 77, priceY: 107,
      /** tickets in the stack: for up to `one` tries 1, up to `few` 3, else 5 */
      tickets: { one: 1, few: 5, counts: [1, 3, 5] },
      stack: { w: 56, spread: 6, rise: 1.2, turn: 9, bob: 3, bobTurn: 4, bobPeriod: time.loop5 },
      /** the dark plate under the price (uiLook.tag) */
      pillAlpha: 0.8,
      /** the chosen one: lift, the green jelly inset, the glow behind; the glass opens from `from` of its size in `inT`
       *  and the card it left clears in `outT`; the hop and the settling take `duration` */
      on: { lift: 5, jelly: 7, border: 24, glowAlpha: 0.85, glowK: 1.5, from: 0.86, inT: time.short3, outT: time.short3, duration: time.medium3 },
      ok: { size: 26, right: 7, top: 5, duration: time.medium2 },
      /** the tickets hop: from this size (inside the card: at 1.3 they went over its frame), turn, time */
      pick: { from: 1.14, turn: -6, duration: time.medium4 },
    },
  },

  // ---- «almost enough» ----
  almost: {
    /** «почти хватает» only when the stars cover this share of the cheapest offer (owner 2026-12-15) */
    near: 0.8,
    /** the sheet (screens/sheets/almostLead.ts, owner 2026-12-18 «Одно предложение», then «более минималистично»,
     *  then «У тебя» and «выгодно» went): room over the hero; the hero block, the rays (soft), the fan, their spin; the name line, the
     *  price line (the struck price's gap and dim); the buttons (width, height (one for both, one word size), the gap
     *  between them and from the word to the price) */
    hero: {
      top: 0,
      h: 104, rays: 200, raysAlpha: 0.45, spin: time.turn2, fan: 92,
      name: 26, price: { h: 30, gap: 12, dim: 0.55 }, buyTop: 12,
      buy: { w: 232, h: 46, gap: 8, wordGap: 8, press: 0.97 },
      freeTop: 10,
      free: {
        caption: 16, gap: 4, line: 22,
        cap: { h: 36, pad: 5, gap: 6, watchDy: 1, watch: { size: 28, btn: 11.2, btnY: -15.9, hand: 3.7, handY: 1.9, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12 } },
      },
      bottom: 4,
    },
    /** the old sheet's own demo prices of one try and the pack of five (funnel/sheets.js DEMO; signed in, both are the
     *  server's: the try price and the 5-pack, as in old) */
    demoTry1: 20, demoTry5: 90,
  },

  // ---- personal discount ----
  offer: {
    off: { h: 150, halo: 300, haloAlpha: 0.85, spin: time.turn2 },
    /** pct: the player's percent (-5 % … -100 %), three digits fitted into 82 px (a real minus U+2212 is wider than a hyphen) */
    tag: { w: 96, h: 134, ring: { w: 44, x: 27, y: -22 }, pct: { fit: 82, y: 80, base: 1, amp: 0.06, period: time.loop2 }, swing: 7, period: time.loop7, pivotY: 0.02 },
    /** the glints sit on the tag and swing with it (owner 2026-12-14: a glint in the empty air looked stray): x from the
     *  tag's middle and y from its top, as shares of its width and height */
    glints: [{ size: 22, x: -0.36, y: 0.16, lag: 0 }, { size: 18, x: 0.38, y: 0.5, lag: -1.1 }, { size: 16, x: -0.28, y: 0.88, lag: -1.9 }],
    cap: { h: 46, pad: 6, gap: 8, watch: { size: 36, btn: 14.4, btnY: -20.4, hand: 4.8, handY: 2.4, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12 }, time: { minW: 122 } },
    cta: { ...cta.wide, top: -2, bottom: -6 },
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
    prize: { pad: space[4], h: 28, star: 34, gap: space[2], line: 32, squeeze: 0.75 },
    /** the heap of stars `gap` under the words (never under them), bobbing; the block ends `pad` under it */
    heap: { w: 160, gap: space[2], pad: space[1], bob: 4, period: time.loop5,
      /** on a short screen the heap gives up its height down to `min` of its size; with even less room it goes */
      min: 0.45 },
    glints: [{ size: 30, x: 0.16, y: 0.2, lag: 0 }, { size: 26, x: 0.84, y: 0.36, lag: -1.1 }, { size: 22, x: 0.74, y: 0.9, lag: -1.9 }],
    /** three steps on violet plates with an arrow between: icon, two lines under it (`textH`; a longer text makes all
     *  three plates taller), `side` off the plate's edges */
    steps: { h: 104, gap: space[4], border: 14, icon: 44, iconY: 32, textY: 74, textH: 35, side: 8, art: ["ic_video", "nt_key", "rb_star"] },
    /** «КРУТИТЬ»: the compact button, as the key sheet's (the main one was too big for this sheet) */
    cta: { ...cta.compact, top: -4, bottom: -8 },
  },

  // ---- a free video on the wheel: the bot's «🎞 Пробники» opens the game with it (?open=video) ----
  freeVideo: {
    /** the hero block: `h` tall; the rays turn behind the video, the halo breathes */
    h: 176,
    rays: { size: 300, alpha: 0.55, spin: time.turn2 },
    halo: { size: 280, period: time.loop7, lo: 0.9, hi: 1.06 },
    /** the video: its size, its middle `y` in the block, it floats `rise` up and leans between `turn0` and `turn1` degrees */
    video: { w: 128, y: 96, rise: 7, turn0: -7, turn1: 5, period: time.loop5 },
    /** «ВЫИГРАЙ ВИДЕО» over the video (its middle `y` in the block); `fit`: its share of the inner width */
    words: { y: 18, fit: 0.92 },
    glints: [{ size: 30, x: 0.14, y: 0.42, lag: 0 }, { size: 24, x: 0.86, y: 0.3, lag: -1.1 }, { size: 22, x: 0.78, y: 0.86, lag: -1.9 }],
    cta: { ...cta.main, top: 0, bottom: -8 },
  },

  // ---- the home's saving cards: the super prize, full access (screens/sheets/prize.ts) ----
  prize: {
    /** the picture's block; on a low screen it shrinks down to `min` of its size */
    h: 190, min: 0.3,
    rays: { size: 330, alpha: 0.5, spin: time.turn2 },
    halo: { size: 300, base: 0.98, amp: 0.08, period: time.loop7 },
    /** the open chest: its size, its middle under the block's; `born`: seconds since it opened when first seen */
    chest: { size: 190, y: 14, born: 3, maxDt: 0.1 },
    /** the videos behind the lock, back to front: x, y, width, lean; each floats in turn */
    fan: {
      at: [[-98, 6, 84, -20], [98, 6, 84, 20], [-54, -26, 100, -10], [54, -26, 100, 10], [0, -22, 122, 0]],
      period: time.loop5, lag: 0.45, rise: 4, sway: 2,
    },
    /** the lock over the videos: how much bigger than on the card, its top; `open`: where its shackle stands once open */
    lock: { k: 2.1, y: 0, open: { x: 9, y: -7, deg: 24 } },
    glints: [{ size: 30, x: -0.4, y: -0.3, lag: 0 }, { size: 24, x: 0.42, y: -0.16, lag: -1.1 }, { size: 22, x: 0.32, y: 0.4, lag: -1.9 }],
    big: { h: 38, fit: 0.96 },
    cta: { ...cta.main, top: 0, bottom: -8 },
  },

  // ---- opened from the website: continue playing in Telegram ----
  telegram: {
    h: 132,
    halo: { size: 260, period: time.loop7, lo: 0.9, hi: 1.06 },
    icon: { w: 96, rise: 7, period: time.loop5 },
    glints: [{ size: 28, x: 0.18, y: 0.2, lag: 0 }, { size: 24, x: 0.82, y: 0.45, lag: -1.1 }, { size: 18, x: 0.72, y: 0.85, lag: -1.9 }],
    cta: { ...cta.main, top: -2, bottom: -6 },
    hintGap: space[2],
    helpGap: space[3],
    helpAlpha: 0.72,
  },

  // ---- top-up ----
  topup: {
    /** gap: from the note to the amounts: the picked one's tick stands over its corner (as the shop's) */
    /** the note (`top`: clear of the ribbon's ends, which hang over a wide first line) and, `between` under it, the line
     *  of what bought stars are for */
    note: { top: 12, gap: 16, between: 6 },
    packs: { cols: 2, gapX: 6, gapY: 14, padX: 4, padBottom: 6, h: 40, star: 22 },
    /** a screen too low for the whole sheet (its ribbon and cross stood over the top at 320 × 480): the first note goes, the
     *  honest line stays; the room over it and under it, and the rows closer (40 + 8: each still 48 to the finger) */
    low: { top: 0, gap: 10, gapY: 8 },
    /** the picked amount: it pops from this size back to its own; the soft light under it */
    on: { pop: 1.07, glow: "green5", glowAlpha: 0.55, glowK: 1.3, duration: time.medium2 },
    tick: { size: 22, right: 8, y: 4, duration: time.medium3 },
    /** one's own amount (owner 2026-12-19, the first of three drawn): a fifth pill across the row, «СВОЯ СУММА» with a star
     *  at rest, the typed number on the green one; the bounds' line `hintGap` under it (its room kept, so nothing moves when it
     *  shows); the caret blinks right after the number; `digits`: the longest number one can type */
    own: { star: 20, hintGap: 6, hintH: 16, digits: 5, caret: { w: 2.5, h: 22, r: 1.2, gap: 1, color: "white", period: 1.1 } },
    cta: { ...cta.main, top: -4, bottom: -8 },
  },
  /** the window «чем платишь» inside the pay sheet: two equal rows (the coin or the star, the word), `gap` between them,
   *  `top` over them (the ribbon's stars hang there), `bottom` under them; the picture stands `pad` from the row's end, the word `gap` after it */
  payChoice: {
    row: { h: 62, gap: 12, icon: 40, pad: 16, wordGap: 8, slack: 10, eps: 0.01, press: 0.97 },
    top: 34, bottom: 8,
    /** the rows come in one after another */
    in: { rise: 14, step: 0.06, duration: time.medium3 },
  },
  ease: { pick: ease.spring, pop: ease.pop, out: ease.out },
} as const;
