// Star staking (owner 2026-12-19): the profile's card «СТЕЙКИНГ» and its own screen (the vault with the income dripping
// on a rolling counter, «+» and the stars out) and the sheet that puts them in or takes them out. Every value of its look lives
// here; the page itself stands like the profile (its back arrow, ribbon and scrolling: profileLook).
import { cta, space, time } from "../tokens";

export const stakingLook = {
  layout: {
    vault: {
      /** its top on the profile's first card's line; every part below on the 16 px grid of its inside (`pad`) */
      y: 108, h: 420, border: 16, pad: space[4],
      /** the slow fan of light behind the coins: its middle, size, colour and strength; the soft glow under it */
      rays: { y: 112, size: 340, tint: "gold7", alpha: 0.32 },
      glow: { y: 120, w: 300, h: 220, tint: "gold8", alpha: 0.42 },
      /** the heap of star coins (st_heap) and the star that crowns it */
      heap: { y: 124, w: 190 },
      crown: { y: 38, w: 50 },
      /** income rising from the heap: stars and coins that float up and fade (× the quality's `particles`) */
      drip: { n: 12, y: -34, spread: 70, rise: 92, size: [14, 26], drift: 14, arts: ["fx_star", "fx_coin", "fx_star"] },
      /** the rolling counter (its whole stars big, the fraction smaller) and its star; under it the speed «+15 ★ в сутки» */
      odo: { y: 226, star: 30, gap: 6 },
      speed: { y: 258 },
      /** «ЗАБРАТЬ 3 ★»: the green jelly; a grey capsule «звезда через 4 ч» while less than a star dripped */
      btn: { y: 284, h: 50, w: 236, star: 22, offAlpha: 0.7 },
      /** «+» beside it (put more stars in): its width, the gap between them; `word` the main button's word keeps from its ends */
      plus: { w: 56, gap: space[3], word: space[3], dy: -2 },
      /** two dark pockets at the bottom, side by side `gap` apart: on the balance (the claimed stars fly to its star) and
       *  staked; each its caption and its number on its middle */
      stats: { y: 350, h: 54, gap: space[3], r: 14, fill: "violet16", alpha: 0.72, rim: "gold5", rimAlpha: 0.35, rimW: 1.5, capY: 17, numY: 37, fit: space[2] },
    },
    /** under the vault, `gap` apart: the stakes on a term (a `row` each, on its plate as the vault's pockets), the rates
     *  (on a plate `line` tall), «ВЫВЕСТИ ИЗ ВКЛАДА» */
    foot: {
      gap: space[4], line: 44, btn: { w: 236, h: 44 },
      row: { h: 44, gap: space[2], pad: space[4], r: 14, fill: "violet16", alpha: 0.94, rim: "gold5", rimAlpha: 0.5, rimW: 1.5 },
    },
    /** the window on the way in (sheets/stakeIntro): its line, what the idle balance would bring (`gain` tall), the gold
     *  reminder for the games, `gap` between them, the button */
    intro: { gap: space[4], gain: 44, cta: { ...cta.main, top: 2, bottom: -8 } },
    /** the profile's card «СТЕЙКИНГ» between the tiles and the history */
    card: {
      h: 112, border: 14,
      heap: { x: 62, y: 58, w: 78 },
      title: { x: 114, y: 34 }, sub: { x: 114, y: 60 }, inc: { x: 114, y: 84, star: 18, gap: 4 },
      arrow: { right: 40, y: 56, size: 32 },
    },
    /** the sheet that puts stars in or takes them out: the note, the term (putting in), the chosen amount, the amounts to pick, the income line, the button */
    sheet: {
      note: { top: 1, gap: 14 },
      amount: { h: 52 },
      /** the amount's field (a tap types the player's own amount): its box, the number's room inside, the hint under it */
      field: { w: 200, r: 14, fill: "violet16", alpha: 0.85, rim: "gold5", rimAlpha: 0.7, rimW: 1.5, pad: space[3], hint: 22 },
      /** putting in: «БЕЗ СРОКА» | «НА СРОК» (`h` tall, `gap` between), the line of the term and its date under them (`date`
       *  tall, `top` over it); the slider under it, faded to `off` without a term */
      term: { h: 40, gap: 8, top: space[3], date: 24, off: 0.35 },
      slider: {
        top: space[3], h: 44, padX: space[3], thumb: 40, glow: 64, glowAlpha: 0.45, glowTint: "gold7",
        /** the terms named under the track; their line `marks` under the track's middle */
        marks: [30, 60, 90, 120], markY: 30, markHit: 14, bottom: space[5],
      },
      chips: { gap: 6, h: 40, padX: 4, top: 14 },
      line: { top: 18, h: 22 },
      /** the stars that stay for the games: its line under the income */
      keep: { h: 20 },
      on: { pop: 1.07 },
      cta: { ...cta.main, top: 10, bottom: -8 },
      /** the steps offered as amounts; the last chip is all of it (putting in: the line under it then says nothing stays for the games) */
      steps: [50, 100, 250, 500, 1000], chipsN: 4,
    },
    /** the rolling counter: a digit's cell is the mean width of the wide digits; the fraction stands on the same baseline */
    odometer: { roll: 0.55, fracDy: 3 },
  },
  motion: {
    /** the vault: the rays turn (seconds per turn), the heap bobs, the crown star beats */
    rays: { turn: time.turn1 },
    heap: { period: time.loop7, dy: 4 },
    crown: { period: time.loop5, from: 0.92, to: 1.1, deg: 8 },
    drip: { life: [time.loop2, time.loop5], fadeIn: 0.15, fadeOut: 0.45 },
    /** digits of a star shown on the vault's and the card's counters */
    digits: 4,
    /** a digit rolls over (the old one up and out, the new one from below) */
    roll: { duration: time.medium3, ease: "outStrong" as const },
    /** income on the screen is read again this often (s): the counter changes only when its digits do */
    read: time.medium1,
    /** «ЗАБРАТЬ»: stars fly from the button to the balance, one after another, along an arc */
    /** «+3 ★» rising from the balance once the claimed stars land; «Пока тебя не было: +N ★» over the counter on the way
     *  in (`hold` s before it rises away); the sparks over a stake whose term just ended */
    pop: { dy: 44, duration: time.xlong2, hold: 2.4, at: 70, sparks: 18, h: 32, padX: 14, fill: "violet16", alpha: 0.9, rim: "gold5", rimAlpha: 0.6, rimW: 1.5 },
    claim: { n: 10, size: 22, duration: time.xlong2, stagger: 0.045, arc: 110, spread: 40, shrink: 0.35, bump: 1.16, bumpDuration: time.long3 },
    /** the profile card's income dripping glint and its arrow nudging */
    nudge: { period: time.loop4, dx: 4 },
    /** the profile card's light behind its counter while there are whole stars to take */
    ready: { w: 220, h: 80, alpha: 1, tint: "gold7", period: time.loop2 },
  },
} as const;
