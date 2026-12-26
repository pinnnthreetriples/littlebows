// The look of each bottom sheet: tries shop, personal discount, «a key is needed», «almost enough», the room's lure, the free
// video, a prize, Telegram, top-up. Apart from sheets.ts, which every button of the home needs: this file comes with the sheets, not with the first download.
import { cta, space, time } from "../tokens";

export const sheetsLateLook = {
  // ---- tries shop (owner 2026-12-24: «как в клеш рояль»: six packs, each its own buy button, a chest on top) ----
  shop: {
    /** the note over the packs (`gap`: «ЛУЧШАЯ ЦЕНА» stands on the first card's edge, in it); it goes first on a screen too low for all of it */
    note: { gap: space[6] },
    /** the rows from the top: the chest across the sheet, two middle packs, three small ones; `h` a row's height, `low` the least it
     *  may come down to on a low screen (all of them by the same share); `gap` between the cards and the rows */
    rows: [{ cols: 1, h: 164, low: 110 }, { cols: 2, h: 190, low: 88 }, { cols: 3, h: 150, low: 84 }],
    /** a phone on its side: the chest is a card as the others are */
    flat: { rows: [{ cols: 3, h: 144, low: 76 }, { cols: 3, h: 144, low: 76 }] },
    /** with no note the first row stands lower, off the ribbon's tails: under the chest's card, and under the cards with the percent in the corner */
    clear: { hero: 14, flat: 30 },
    gap: space[3], bottom: 2, border: 11,
    /** the pack that covers what the player was short of: the rays behind it (their size in cards, how bright, their turn, how far inside
     *  the sheet's edge they end), its swell */
    mark: { size: 2.1, alpha: 0.9, spin: time.turn2, inset: 12, swell: 0.05, period: time.loop2 },
    /** a card's lines from its bottom, each line of words in a room of its own: the green price button (`side`: off the card's
     *  sides), the struck price (it goes on a card lower than `was.from`), the count; the picture has the rest, `top` under the card's
     *  edge and `side` off its sides. On a card lower than `row.under` the picture and the count stand side by side (`art`: the
     *  picture's share of the room, `gap` between them) and all stands closer to the edges */
    card: {
      top: 18, side: space[3], btn: { h: 34, side: 9, bottom: space[3], pad: 7 }, was: { h: 20, from: 176, alpha: 0.75 }, count: 24, gap: space[1],
      row: { under: 108, top: 10, side: 7, btn: { h: 30, side: 7, bottom: 10, pad: 4 }, art: 0.42, gap: 2 }, press: 0.97,
    },
    /** the percent on a card's top right corner: its middle `down` from the top edge, `side` off the card's side; `k`: its size. `row`: on a card
     *  whose count stands beside the picture, in the left corner: over the picture's top, never over the count */
    tag: { down: 6, side: 4, k: 0.8, row: { down: 0, k: 0.76 } },
    /** a pack there is no way to pay for: how dim */
    dim: 0.6,
    /** the chest's card: the picture in the left part, the words' column in the right one (`w`: its share of the room inside `side`, `gap`
     *  between the two); the column's lines from the bottom: the button, the struck price with the percent beside it, the count, the name. On
     *  a card too low for them the lines stand close, with a usual card's button */
    hero: {
      side: space[4], top: space[4], bottom: space[3], words: { w: 0.56, gap: space[2] },
      btn: { h: 40 }, was: { h: 22, gap: space[1] }, count: { h: 34, gap: space[1] }, name: { h: 20, gap: space[2] },
      /** the percent beside the struck price: its size, the room between them; where both would be too small to read the percent stands alone */
      off: { k: 0.8, gap: space[1] },
      rays: { size: 330, tint: "gold4", alpha: 0.3, spin: time.turn2, inset: 6 },
      glow: { w: 230, h: 190, tint: "gold5", alpha: 0.4 },
      /** «ЛУЧШАЯ ЦЕНА» in the middle of the card's top edge, between the ribbon's tails (`side`: how far they come over the card) */
      best: { side: 58, pad: 11 },
      glints: [{ size: 24, x: 0.07, y: 0.62, lag: 0 }, { size: 18, x: 0.4, y: 0.84, lag: -1.9 }],
    },
    /** the pictures of the packs, scaled whole into the room a card has. Tickets: x, y, width, turn (degrees);
     *  each floats `bob` px in turn */
    art: {
      bob: 1.6, lag: 0.55, period: time.loop7, star: 0.34,
      ticket: { at: [[0, 0, 66, -8]] },
      fan: { at: [[-13, 3, 58, -20], [0, 0, 58, -4], [13, 3, 58, 12]] },
      pile: { at: [[-20, 6, 54, -28], [20, 6, 54, 24], [-11, -1, 54, -14], [11, 0, 54, 12], [0, 6, 56, -2]] },
      pouch: { w: 74, y: 10, front: 14.8, at: [[-17, -24, 46, -38], [17, -24, 46, 34], [0, -30, 48, -86]] },
      box: { w: 96, y: 14, front: 6.5, at: [[-26, -16, 50, -34], [26, -16, 50, 30], [-10, -24, 52, -72], [12, -22, 52, 66], [0, -10, 54, -4]] },
      chest: { w: 142, y: 26, front: 0, lid: { w: 138, y: -46, squash: 0.8 },
        at: [[-42, -14, 54, -40], [42, -14, 54, 36], [-24, -30, 56, -64], [24, -30, 56, 60], [0, -34, 58, -88], [-22, -12, 60, -16], [22, -12, 60, 14], [0, -6, 62, -2]] },
    },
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
    demoTry1: 25, demoTry5: 100,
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
} as const;
