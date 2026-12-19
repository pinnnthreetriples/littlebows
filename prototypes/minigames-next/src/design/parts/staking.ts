// Star staking (owner 2026-12-19): the profile's card «СТЕЙКИНГ» and its own screen (the vault with the income dripping
// on a rolling counter, the plans, the player's stakes) and the sheet that puts stars in. Every value of its look lives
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
    /** the block titles: `gap` over them, their content `below` under their middle */
    head: { gap: 36, below: 26 },
    /** the window on the way in (sheets/stakeIntro): its line, what the idle balance would bring (`gain` tall), the gold
     *  reminder for the games, `gap` between them, the button */
    intro: { gap: space[4], gain: 44, cta: { ...cta.main, top: 2, bottom: -8 } },
    plan: {
      h: 184, border: 14, cols: 2,
      icon: { y: 40 }, coin: { w: 56 }, lock: { w: 42 },
      /** the plan's name and the one line of when its stars can be taken (the numbers are in its sheet) */
      title: { y: 86 }, term: { y: 112 },
      btn: { y: 132, h: 36, pad: space[4], word: space[3] },
      /** «ВЫГОДНО» on the best plan's corner: a gold tag leaning a little, breathing */
      tag: { x: -8, y: 18, h: 26, deg: 8 },
      /** the best plan's own warm light under its frame */
      halo: { tint: "gold7", alpha: 0.28, k: 1.12 },
    },
    mine: {
      border: 16, padX: 14, padTop: 14, padB: 14,
      /** a stake on its 16 px grid: `pad` inside; the top two lines (`line1`, `line2` their middles) next to the picture
       *  (its middle `top`, its column `box` wide and `gap` before the text); the lower line from `low` across the row:
       *  the term's bar (`scale` of the sheets' bar, its words `text` under the bar's top) or the row's button */
      row: {
        h: 112, gap: space[3], r: 16, fill: "violet13", fillA: 0.6, stroke: "gold5", strokeA: 0.55, strokeW: 1.5,
        pad: space[4], top: 36, line1: 26, line2: 47,
        icon: { box: 40, gap: space[3], coin: 40, lock: 30 },
        low: 66, bar: { scale: 0.7, text: 32 }, act: { h: 32, star: 18 },
        /** a term that is over: the row stands first with a bright gold rim */
        done: { rimA: 1, rimW: 2.5 },
      },
      /** no stakes: the example under its title, the whole card opens the locked plan */
      empty: { h: 84, wrap: 280 },
      /** «всего заработано 341 ★» under the title (`dy` under its middle); the stakes' card `below` that line */
      total: { dy: 26, below: 22 },
    },
    /** the profile's card «СТЕЙКИНГ» between the tiles and the history */
    card: {
      h: 112, border: 14,
      heap: { x: 62, y: 58, w: 78 },
      title: { x: 114, y: 34 }, sub: { x: 114, y: 60 }, inc: { x: 114, y: 84, star: 18, gap: 4 },
      arrow: { right: 40, y: 56, size: 32 },
    },
    /** the sheet that puts stars in: the note, the chosen amount, the amounts to pick, the income line, the button */
    sheet: {
      note: { top: 1, gap: 14 },
      amount: { h: 52 },
      /** the amount's field (a tap types the player's own amount): its box, the number's room inside, the hint under it */
      field: { w: 200, r: 14, fill: "violet16", alpha: 0.85, rim: "gold5", rimAlpha: 0.7, rimW: 1.5, pad: space[3], hint: 22 },
      /** the locked plan: the term picked big, the date the stars come back under it, the slider under them */
      days: { h: 32, date: 20, gap: space[2] },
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
      /** the steps offered as amounts; the last chip is the whole balance (the line under it then says nothing stays for the games) */
      steps: [50, 100, 250, 500, 1000], chipsN: 4,
    },
    /** the padlock built of its three pictures (as on the home's «скоро» card): shares of the body's width */
    lockShape: { shackle: 0.65, shackleTop: -0.44, hole: 0.41, holeTop: 0.29 },
    /** the rolling counter: a digit's cell is the mean width of the wide digits; the fraction stands on the same baseline */
    odometer: { roll: 0.55, fracDy: 3 },
  },
  motion: {
    /** the vault: the rays turn (seconds per turn), the heap bobs, the crown star beats */
    rays: { turn: time.turn1 },
    heap: { period: time.loop7, dy: 4 },
    crown: { period: time.loop5, from: 0.92, to: 1.1, deg: 8 },
    drip: { life: [time.loop2, time.loop5], fadeIn: 0.15, fadeOut: 0.45 },
    /** digits of a star shown: the vault's and the card's counters, a row's income; a row's bar moves when its term
     *  went this much further */
    digits: 4, rowDigits: 4, barStep: 0.01,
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
    /** a new stake slides in at the top of «МОИ ВКЛАДЫ» */
    rowIn: { dy: 18, duration: time.long1 },
  },
} as const;
