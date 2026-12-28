// The home screen: top bar chips, ticker, hero ticket badge, offer bar, game cards, the wheel's hub button and the
// transitions between home, the game and the win (design system; every value of its look lives here).

import { time, touch } from "../tokens";
import { shellLook } from "./shell";

export const homeLook = {
  top: {
    avStar: { x: 18, y: 18 },
    avHit: { x: -25, y: -25, w: 50, h: 50 },
    tries: {
      /** the ticket's star (from the ticket's middle); the ticket floats `ticketDy` off the chip's middle */
      tkStar: { x: -7, y: -8 }, ticketDy: -1,
    },
  },
  ticker: {
    iconH: 20,
    runX: 18,
  },
  hero: {
    badgeStar: { x: -72, y: -44 },
  },
  /** the discount plate (owner 2026-12-15: it had gone crooked, two cramped lines; 2026-12-17: the title alone): the tag, the
   *  title on the left axis `textX` and the plate's middle, the clock in a dark pill of its own just left of the arrow button (it nudges toward the offer), the stopwatch over the
   *  pill's left end, the title ending `textGap` before the stopwatch. */
  offerPlate: {
    /** where the title starts, the room between it and what follows */
    textX: 57, textGap: 3,
    /** in a panel too narrow for the stopwatch (scenes/plateFit.ts): the title's start, clear of the tag at the end of its swing, its end
     *  before the clock's pill and the pill's before the arrow, clear of its nudge: 5 px between any two parts at every moment */
    panel: { textX: 60, textGap: 6, gap: 7 },
    /** the arrow button inside the frame: its centre this far from the right, as far from the right as from the top */
    chev: { size: 36, inset: 30, nudge: 1.5, period: 1.6 },
    pill: { h: 24, gap: 2, padL: 20, padR: 6, padBare: 5, edge: 10 },
    /** the stopwatch (ui/pixi/stopwatch.ts) and how far it stands into the pill */
    watch: { size: 27, btn: 12, btnY: -17, hand: 4, handY: 2, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12, over: 4 },
    /** the clock is at most this wide: the title beside it keeps its size */
    clockFit: 72,
  },
  games: {
    bob: 1.5,
  },
  /** layout numbers of the home composition (the computed expressions stay in the scene) */
  layout: {
    barMidY: 24, avX: 25, avW: 50,
    ticker: { midY: 18, lampX: 3 },
    offer: { tag: { x: 30, y: 9.5 } },
    haloRef: 390, haloK: 1.3,
    burstSize: 1040,
  },
  /** idle life of the home and the game */
  life: {
    haloFallback: 1,
    ray2Phase: 0.157,
  },
  /** the counters bump when a number changes */
  bump: { from: 1.25, to: 1 },
  timing: {
    showDelay: 1.5, resumeDelay: 1.2,
    // the night slide (the secret room's door: the room's, the night wheel's and the portal's pictures, ~1.9 MB) is fetched
    // this long after the home first shows, not while the home's own pictures are still coming (s)
    nightAfter: 2.5,
    fade: 0.4, fadeShort: 0.3, dimAlpha: 0.3,
    deckShade: 0.3,
  },
  /** the first appearance of the home */
  enter: {
    avatar: { at: 0.1 }, stars: { at: 0.1, slide: 30 }, tries: { at: 0.1, slide: 30 }, ticker: { at: 0.1 },
    wheel: { at: 0.15, /** its size at the start of its pop */ from: 0 }, badge: { at: 0.7 },
    /** the light and the shadow behind the wheel come in once it has grown over them (owner 2026-12-23: the glow burned alone on
     *  the bare curtain before the wheel) */
    aura: { at: 0.5 },
    offer: { at: 0.5, rise: 30 },
    cards: { at: 0.6, step: 0.08, rise: 40 },
  },
  /** home -> game */
  toGame: {
    camIn: { at: 0.11 }, spin: { at: 0.08 },
    /** the camera's move in (owner 2026-12-16: «когда нажимаю на колесо чтобы крутить слишком быстрое приближение сделать
     *  пружинистое плавное приближение качественное проработанное»): from `camIn.at` the camera's place (0 home … 1 game)
     *  runs through `keys` ([s, k]): a short draw back, a confident smooth move, a small overshoot, a soft settle a hair
     *  short and the rest at 1 — eased in and out between keys, so no jerk and no jump of the scale at either end. The
     *  overshoot is small enough for the rim to stay on the screen. From the tap to rest ≈ 1.36 s. */
    cam: {
      /** the spring (fx/curves.ts `sprung`; owner 2026-12-16: «детализированную качественную проработанную и профессиональную
       *  анимацию приближения динамичную эффект пружинки»): a draw back, a flight in, one clear overshoot, a swing back, rest */
      spring: { back: 0.08, backT: 0.16, freq: 10.5, damp: 0.5 },
      /** the flash of light (`S.lunge`) peaks with the first overshoot: it starts `in` s before it */
      accent: { to: 0.7, in: 0.12, out: 0.45 },
    },
    /** the wheel itself answers the tap: it is pressed in (`press.to` of its size) while the camera draws back, then pops
     *  out on its own, livelier spring (`pop`) as the camera flies in */
    press: { to: -0.07, duration: 0.13, ease: "power2.out" },
    pop: { duration: 1.05, ease: "elastic.out(1.2,0.36)" },
    /** the game's wallet drops in from above the screen's edge (`hudDrop` px) on a soft bounce, the back arrow pops */
    hudDrop: 54, hudIn: { duration: 0.5, ease: "back.out(2.2)" },
    badgeTurn: 1.2,
    topAt: 0, topLift: 110,
    tickAt: 0.07, tickLift: 150,
    offerAt: 0.04, offerDrop: 320,
    cards: { at: 0.08, step: 0.07, drop: 340, turn: 0.12 },
    /** sparks fly off the rim at the first overshoot, in a ring of `count` */
    sparks: { count: 10, reach: 178, step: 0.6283 },
    /** the game's UI comes in a wave `uiLag` s after the first overshoot */
    uiLag: 0.06,
  },
  /** game -> home */
  toHome: {
    /** the camera goes back the way it came, shorter: a hair in, a smooth move out, a soft stop past home and the rest
     *  ([s, k], eased in and out between keys) */
    cam: [[0, 1], [0.12, 1.01], [0.62, -0.012], [0.8, 0]] as const,
    uiOutAt: 0, camOutAt: 0.05, badgeAt: 0.5, haloAt: 0.4, backAt: 0.3,
  },
  /** the prize lands */
  prize: {
    wheelDim: { duration: 0.5, delay: 0.2 },
    underOut: { duration: 0.5, delay: 0.3 },
    back: 0.4,
  },
  /** the ruby in the hub of the game's wheel is the spin button (owner 2026-12-16: «на колесе надпись "крутить" с зеленым фоном
   *  убрать»): a tap within `tap` stage px of the centre (at least `tapMin` screen px) that moved at most `slop` px spins;
   *  while the wheel waits the stone swells by `pulse` every `period` s */
  hub: { tap: 56, tapMin: 44, slop: 18, pulse: 0.04, period: 1.6 },
  /** the game's wallet: two chips (ui/pixi/chip.ts) right-aligned, `gap` apart; the icon's place, where the number's starts */
  walletRow: { gap: 8 },
  // ---- numbers that were inside expressions of the scene (second pass) ----
  /** the game card picture baked once per size: corner radius, the focus of the cover crop, the dark band under the name */
  card: {
    /** inset: the picture sits this far inside the gold frame (old .art inset -8 inside a 20 px border) */
    inset: 12, /** the art is drawn this much larger than the tile in both directions (px) */ bleed: 16, radius: 12, focusY: 0.3, shiftY: 8, bandH: 52, bandMidAt: 0.35, bandMidAlpha: 0.6, bandEndAlpha: 0.75,
    /** the one card of the row: the part of the picture's height it shows and where that starts, and how many times wider the picture is drawn
     *  for its edges to fill the sides */
    alone: { share: 0.33, top: 0.18, stretch: 60 },
    pending: { top: "violet9", bottom: "ink5", icon: 0.48, gap: 0.26, y: 0.34 },
  },
  /** the home composition (the computed expressions stay in the scene): column widths, gaps, the reference 386 x 496 hero box (no title ribbon over the wheel: the pointer's top, `pointerUp` over the rim's top, is the box's top; the rim is the box's whole width), the 390 x 700 game stage */
  comp: {
    homeK: 0.4327, colMax: 398, bottomInset: 14, bottomExtra: 34, narrowW: 380, avNarrow: 42, gap: 12,
    lampOut: 6, lampHalf: 9, cardGap: 12, shortH: 600, cardMinShort: 76,
    cardMin: 96, cardMax: 132, cardShare: 0.145, nameInset: 6, nameLift: 26,
    /** on a tile lower than `lowH` the «СКОРО» capsule stands this far inside the picture's corner (with the usual inset it
     *  covered the dots of «Ё») */
    lowH: 90, soonLow: 1, nameLow: 3,
    /** the offer plate on narrow upright windows (letters never under legible.px): narrower than chevMinW the arrow button is
     *  left out, narrower than watchMinW the stopwatch too (its pill then keeps padBare on both sides of the clock); in the panel beside
     *  the wheel the arrow stays and the stopwatch goes under chevMinW */
    chevMinW: 350, watchMinW: 300, offerMidY: 30, heroMin: 200, refW: 386, refH: 496, pointerUp: 50,
    refMidX: 195, wheelX: 195, wheelY: 243, heroGap: 0, haloX: 195, haloY: 0.377, badgeX: 244, badgeDx: 68, badgeY: 409,
    badgeDy: 41, bdLift: 40, stageW: 390, stageH: 700, stageMidX: 195, vigY: 0.4, vigW: 1.6, vigH: 1.4,
    meterY: 620, /** with the camera in the light behind the wheel stands this much over the wheel's middle (stage px at its scale) */ lightUp: 318,
    /** a window too low for the composition as drawn (owner 2026-12-15: the discount plate ran into the ticket, the door,
     *  the wheel): the gaps give way first — the room over the wheel, the gap between the plate and the cards down to
     *  `tight.cardGap`, the peek of the section below the cards — then the wheel gets smaller, first to `minK` of the size
     *  the window's width gives it (the accepted 0.93), then on down to `floorK` of it (0.69: the smallest the wheel was on
     *  ordinary phones, 360 × 640 measured 0.693, owner 2026-12-19 «не давать мельчать»); at the floor the discount plate
     *  and the game cards go under the fold (the page scrolls) instead. The plate (the cards, with no plate) stands `gap`
     *  under the hero's foot at every step */
    tight: { cardGap: 8 }, minK: 0.93, floorK: 0.69,
  },
  /** THE PANEL beside the wheel (a phone on its side, a tablet, a computer; scenes/homeFit.ts `panelFit`): from the wallet down the
   *  discount plate, the two game cards, the two gift cards where they fit, and at the bottom, under the thumb, the ticket. The ticket takes
   *  its place first, the same with a discount and without one; the cards get what the plate leaves, and under `comp.cardMin` go below the
   *  fold to the gifts. `gap`: between the parts, `tight`: in a window too low for that; a window higher than its parts need shares the rest
   *  between the gaps */
  panel: {
    gap: shellLook.layout.gap, tight: 8,
    /** a card is at most this many of its widths tall */
    cardTall: 1.12,
    /** the ticket's share of the height it divides with the cards, its largest size (1: 158 px wide), the room between it and the tab; in
     *  the game it is gone by this much of the camera's way in */
    ticket: { share: 0.47, max: 1.9, tab: 8, gone: 0.35 },
    /** where what the panel has no room for waits below the fold: this much of its frame shows over the window's bottom edge, `over` px under the ticket */
    peek: 16, over: 6,
    /** «ЖМИ!» in the ticket's place: its largest size (1: `w` px wide) and the gap to the hint's plate over it; the hand presses on the
     *  wheel come near, `x` of its radius from the middle, `h` px over the window's bottom at the lowest */
    meter: { w: 346, h: 114, max: 1.2, hint: 8 }, finger: { x: 0.42, h: 110 },
  },
  /** the winners ticker (the server's feed of the latest wins, shown from `minItems` lines up, at most `maxItems`): size, the
   *  run's speed (px a second, the same however many lines), the text, the fade at both ends, the lamps */
  tickerBar: {
    bandFallback: 300, w: 358, h: 36, minItems: 5, maxItems: 12, speed: 38, iconPic: 26, nameGap: 6, prizeGap: 5, itemGap: 30,
    /** the line's letters stand this much higher, so their middle meets the icon's; the name's hiding asterisks this much
     *  lower than the letters (the font draws them at the capitals' top) and this close to them */
    textDy: -3.5, starsDy: 2.5, starsGap: 0,
    lampSize: 18, lampPeriod: 1.6, lampPhase: 0.7,
    /** the soft ends (owner 2026-12-15: names were cut off at the edges): the run is hidden under the end lamps for
     *  `inset` px, then fades in over `len` px (a mask over the band); a piece fades itself out over `guard` px before
     *  the screen's edge */
    fade: { inset: 14, len: 34, guard: 24 },
  },
  /** the discount bar: size, its pictures, the little animations */
  offerBar: {
    w: 358, h: 60, tagSize: 41, tagAnchorY: 0.08, ringSize: 19, ringY: -2, pctSize: 22, pctY: 30,
    tagDeg: 7, tagPeriod: 2.6, pctBase: 1.04, pctAmp: 0.04, pctPeriod: 1.2, pressScale: 0.98,
    /** a plate that comes to a player who looks on: from this share of the wheel's and the cards' way out of its place it fades in */
    fadeFrom: 0.6,
  },
  /** idle life: rays, the halo breath, the vignette */
  life2: {
    ray1Alpha: 0.55, ray2Alpha: 0.3, haloDip: 0.28, haloPeriod: 3.6,
    minAlpha: 0.01, rays1S: 40, rays2S: 64, vigTense: 0.85,
  },
  /** the avatar photo place baked once: a silhouette (head and body) */
  photo: {
    size: 36, mid: 18, headY: 15, headR: 7, bodyY: 30.5, bodyRx: 12, bodyRy: 8,
  },
  /** the avatar: the round button's frame (cx_base) as tall as the wallet chips, the silhouette's strength on its glass */
  avatar: { size: 50, figureAlpha: 0.92, photoAlpha: 1 },
  /** the little star badge on the avatar */
  avatarStar: {
    size: 20, swingS: 3.6, swingDeg: 9, scaleBase: 1.02, scaleAmp: 0.06,
  },
  /** the stars chip: size, the star and its swing */
  starsChip: {
    w: 96, h: 48, starS: 2.6, starDeg: 7, scaleBase: 1.05, scaleAmp: 0.05,
  },
  /** the tries chip: size, the ticket, the plus button (in the capsule's right end, its size by chipIcon) and the cross
   *  on it (`crossShare` of the plus) that turns now and then */
  triesChip: {
    w: 124, ticketSize: 44, starSize: 15, crossShare: 0.53, period: 2.8, starBase: 0.95, starAmp: 0.175,
    starSwing: 0.17, plusBase: 1.04, plusAmp: 0.04, plusPeriod: 2.2, crossPeriod: 5, crossRest: 0.7, crossTurn: 0.3,
  },
  /** the home's main button, a ticket in the corner under the wheel's rim (owner 2026-12-15): «КРУТИТЬ» big on its glass,
   *  what the spin costs («БЕСПЛАТНО», «×3», «ЗА 20») on a small green tag hanging on its lower edge
   *  (inside the ticket's own outline: it covers nothing more of the wheel); with nothing to spin with the word is «КУПИТЬ». Sizes and the hop cycle */
  badge: {
    /** the whole ticket (picture, word, tag) at this share of the hero's scale (owner 2026-12-18: «сделай билет меньше»); the word never
     *  shows under 16 px and the tag's words never under `legible.px`, so on a small wheel it stands at its floor */
    k: 0.85, wordMin: 16,
    bodyW: 158, wordY: -5, textFit: 126, starSize: 32, hopPeriod: 3.6,
    pivotX: 0.3, bodyH: 96, pivotY: 0.6,
    /** edge: how far from the window's end it stops; tries: the ticket in the panel keeps its size and place up to so many tries on the tag; inset: the tag's glass is drawn this far inside its frame (bt_glass.png: from 2 px of its 109-px corner, × 13/109) */
    tag: { minW: 40, x: 0, y: 36, turn: 0, inset: 0.24, edge: 8, tries: 99 },
    /** the body's outline for the layout and the checks, measured on tk_body.png (w × h px): where it is drawn (`box`:
     *  left, top, right, bottom) and its notched corners, empty up to `cut` px in from each corner along both edges */
    ink: { w: 420, h: 255, box: [2, 2, 418, 253], cut: [53, 57] },
  },
  /** keyframes of the ticket hop (k is the 0..1 place in the cycle): times t1.., segment lengths, rotation / squash / jump values */
  hop: {
    rotA: 9, t1: 0.3, rotB: 7, len1: 0.3, t2: 0.6, len2: 0.3, t3: 0.66, sqX: 1.05, len3: 0.06, sqY: 0.93, t4: 0.75,
    stX: 0.98, len4: 0.09, stY: 1.04, jumpY: 8, rotC: 6, t5: 0.85, bounceX: 1.03, len5: 0.1, bounceY: 0.97, t6: 0.92,
    len6: 0.07,
  },
  /** the star on the ticket during the hop: its rotation keyframes (peak at the jump) */
  hopStar: {
    rotA: 8, rotB: 6, peak: 36, len3: 0.15, t5: 0.86, rotD: 12, len4: 0.11, len5: 0.14,
  },
  /** a game card: size, the name, the badge (free / clock), the bob and sway */
  gameCard: {
    w: 173, h: 122, r: 20, pressScale: 0.97, bobPhase: 2.2,
    /** «Сапёр» while it is closed to the player (owner 2026-12-15): the picture dimmed by a tint, the name
     *  fainter, a «СКОРО» capsule `inset` inside the picture's top right corner, as wide as its word (at least minW) */
    soon: { tint: "dim5", nameAlpha: 0.75, minW: 64, inset: 6 },
    /** a tap on a card that opens: it goes down to this size in so long, up to that one, back; its picture flashes and glows on; a light runs round the frame's four lamps (a lap, the
     *  share of it a lamp comes up in, how far the lamps are from the edges, how big their light is) until the scene is there */
    answer: { down: [0.93, 0.05], up: [1.05, 0.09], rest: 0.3, flash: { a: 0.9, s: 0.24, low: 0.06, high: 0.22 }, lap: 0.44, on: 0.2, inset: 11, size: 62, tint: 0xffe2a0 },
  },
  /** the wheel's camera: the game-mode height range and the tension grow */
  camera: {
    y0: 330, y1: 596, tense: 0.055,
    /** what rides with the camera's lunge (spinLook.camera): the backdrop's parallax (Backdrop.setCamera, 0..1: `game` at
     *  the game's rest, `spin` more at the spin's z = 1 — its layers grow by their own, smaller shares of it), the shade
     *  at the screen's edges and the light behind the wheel at the peak of the flash (`S.lunge`), the wallet and the arrow
     *  stepping away from the centre (px at z = 1, [dx, dy]) */
    lunge: { parallax: { game: 0.35, spin: 0.65, /** the backdrop follows the camera with a lag (rate per s): the far layers arrive after the wheel */ lag: 7, still: 0.0015 }, vig: 0.5, burst: { scale: 0.16, rays: 0.5 }, spread: { hud: [10, -12], back: [-8, -12] } },
  },
  /** the screen shake of the wheel: amplitude and frequency per axis */
  shake: {
    ampX: 7, freqX: 83, ampY: 5, freqY: 67, phaseY: 1.3,
  },
  /** below the fold (old shell/scales.js, home/scales.css): the two scale cards, the page's scroll */
  more: {
    /** the page's drag and wheel: px before a touch is a drag, how fast the glide fades, where it stops (px/s), the velocity sample window (s) */
    scroll: { slop: touch.slop, friction: 3.2, stopV: 12, window: 0.1, maxDt: 0.05, pause: 100 },
    /** the section: gap above the first card, between cards, below the last, the card's height and frame */
    layout: { top: 12, gap: 12, bottom: 26, cardH: 108, border: 16 },
    rest: { x: 1, y: 1 },
    /** a card under the finger (it opens its window) */
    press: 0.97,
    /** the header row and the bar row */
    head: { h: 38, gap: 8, icon: { w: 46, h: 44, dx: -2, dy: -1 }, valueGap: 3, starPic: 20, got: 28, starS: 2.4, starDeg: 10 },
    /** the progress bar (owner 2026-12-17: «детализированными, красивыми, качественными»): the capsule track; the ticks under
     *  the fill (the fill covers the ones passed), whole pixels; the fill never shorter than `minFill`, so a piece of it shows
     *  before the marker; the marker on the fill's round head (its middle `fill/2` in from the end; owner 2026-12-17: no light
     *  under it, it looked like a stain; nor a dimmed goal at the right end); the running stripes
     *  cut by the fill's own picture (a mask drawn by code came out in steps); `left`: what is saved, `pad` in from the bar's
     *  right end, and the free track before it; its pieces' gap, its star's size and drop, the free track between the full fill and it */
    bar: {
      h: 30, border: 15, fill: 22, fillInset: 4, minFill: 44,
      left: { pad: 16, gap: 4, star: 16, starDy: 0, fillGap: 12 },
      tick: { w: 2, h: 10, alpha: 0.5, color: "gold3", inset: 21, counts: { super: 9, full: 8 } },
      mark: { w: 26, period: 1.6, deg: 8, lo: 0.94, hi: 1.12 },
      /** the last star came: after `at` the fill runs to the capsule's end in `duration`; the number is gone by `gone` of the way */
      done: { at: 0.25, duration: time.xlong3, gone: 0.35 },
      /** stars were spent since the card was last seen: `at` after it comes into view the fill grows, «+25» stands in the goal's place for `stay` */
      grow: { at: 0.35, duration: time.xlong1 },
      plus: { from: 0.5, pop: time.long2, fade: time.short4, stay: 1.1 },
      /** the goal is near (from this share on): light comes and goes over the fill, up to `light` */
      near: { from: 0.9, period: 1.1, light: 0.4 },
      /** the word in the full bar: «ЗАБРАТЬ» breathes, «ПОЛУЧЕНО» stands; it comes with the last of the fill's run */
      word: { period: 1.2, lo: 0.96, hi: 1.06, from: 0.6, dx: -8 },
    },
    /** the super prize's icon (heap, coin, star, crown, glint) */
    sup: {
      heap: { x: 1, w: 44, period: 2.2, sx: 1.05, sy: 0.95 },
      coin: { x: 18, y: 8, w: 10, period: 2.2, rise: -16, fall: 2, up: 0.15, flipAt: 0.6 },
      star: { x: 9, y: 1, w: 26, period: 2.2, deg: 8, lo: 0.94, hi: 1.12 },
      crown: { x: 26, y: -7, w: 17, period: 2.2, from: 14, to: 22, lift: -3 },
      glint: { x: -8, y: -4, size: 16 },
    },
    /** the lock (full access): parts, the rock, the keyhole pulse, glint */
    lock: {
      shackle: { x: 12, y: -3, w: 22 }, body: { x: 6, y: 12, w: 34 }, hole: { x: 16, y: 22, w: 14, period: 2.2, amp: 0.08 },
      rock: { period: 2.8, deg: 6, pivotY: 0.12 }, glint: { x: 36, y: 0, size: 16, delay: 1.2 },
    },
    /** the section's entrance: the cards rise a little and fade (after the game cards) */
    enter: { at: 0.8, rise: 40, step: 0.08 },
  },
  /** a sheet opened by the home once it is free (the last day's withdrawal window, a gift of another game): while busy it looks again every `retry` s */
  ask: { retry: time.xlong4, giftLooks: 6 },
} as const;
