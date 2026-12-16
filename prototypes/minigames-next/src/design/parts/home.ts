// The home screen: top bar chips, ticker, hero ticket badge, offer bar, game cards, the wheel's hub button and the
// transitions between home, the game and the win (design system; every value of its look lives here).

export const homeLook = {
  /** the letter glints of the offer, game names: start delay, rest, per-letter step, lift */
  shine: {
    offer: { delay: 1.6, rest: 4.2, each: 0.05, lift: 2 },
    /** game names: delay = base + card index * step */
    name: { delay: 3, delayStep: 2.3, rest: 6, each: 0.08, lift: 2 },
  },
  top: {
    avStar: { x: 18, y: 18 },
    avHit: { x: -25, y: -25, w: 50, h: 50 },
    stars: {
      /** the number's place starts at numL (it grows with the number: ui/pixi/chip.ts) */
      star: { x: 22, y: 24 }, numL: 40,
      hit: { x: 0, y: 0, w: 96, h: 48 },
    },
    tries: {
      /** the number's place: from numL to `trail` before the chip's right end (the plus stands there) */
      tkStar: { x: -7, y: -8 }, ticket: { x: 30, y: 24 }, numL: 54, trail: 29,
      plus: { x: 102, y: 24 },
      /** the ticket floats around this y (24 - 1) */
      ticketY: 23,
      hit: { x: 0, y: 0, w: 124, h: 48 },
    },
  },
  ticker: {
    iconH: 20,
    runX: 18,
  },
  hero: {
    badgeStar: { x: -72, y: -44 },
    /** the shine band sweeping across the badge */
    band: { w: 44, h: 104, alpha: 0.5 },
  },
  offer: {
    /** the watch button hops down by this at the start of each second */
    btnHop: 1.5,
    btnY: -17,
  },
  /** the discount plate (owner 2026-12-15: it had gone crooked, two cramped lines): the tag, two lines on the left axis `textX`
   *  (the title at `titleY`, one plain line of what it is for at `subY`; without it the title stands on the plate's middle),
   *  the clock in a dark pill of its own just left of the arrow button (it nudges toward the offer), the stopwatch over the
   *  pill's left end, the words ending `textGap` before the stopwatch. The line is a plain label (no outline, no squeeze):
   *  `size` while it fits, else `minSize`, in `color`; `dx` takes its first letter's bearing to the title's edge. */
  offerPlate: {
    textX: 58, titleY: 19, subY: 38, textGap: 5,
    sub: { size: 13, minSize: 12, color: "violet2", dx: 0 },
    /** the arrow button inside the frame: its centre this far from the right, as far from the right as from the top */
    chev: { size: 36, inset: 30, nudge: 1.5, period: 1.6 },
    pill: { h: 24, gap: 5, padL: 20, padR: 7, padBare: 7, fill: "ink6", alpha: 0.45, stroke: "gold6", strokeW: 1, edge: 12 },
    watch: { size: 27, over: 4 },
    time: { size: 12, sw: 2.2, depth: 1.5 },
  },
  games: {
    bob: 1.5,
  },
  /** layout numbers of the home composition (the computed expressions stay in the scene) */
  layout: {
    barMidY: 24, avX: 25, avW: 50,
    ticker: { midY: 18, lampX: 3 },
    offer: { tag: { x: 30, y: 9 } },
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
    fade: 0.4, fadeShort: 0.3, dimAlpha: 0.3,
    deckShade: 0.3,
    doorPop: { duration: 0.5, delay: 0.4, ease: "back.out(2.4)" },
    /** the way into the room is fetched this long after the door appears (decoded, not yet on the GPU) */
    portalAhead: 2,
  },
  /** the first appearance of the home */
  enter: {
    avatar: { at: 0.1 }, stars: { at: 0.1, slide: 30 }, tries: { at: 0.1, slide: 30 }, ticker: { at: 0.1 },
    wheel: { at: 0.15 }, badge: { at: 0.7 },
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
  walletRow: { icon: { x: 24, y: 18 }, numL: 44, gap: 8 },
  // ---- numbers that were inside expressions of the scene (second pass) ----
  /** the game card picture baked once per size: corner radius, the focus of the cover crop, the dark band under the name */
  card: {
    /** inset: the picture sits this far inside the gold frame (old .art inset -8 inside a 20 px border) */
    inset: 12, radius: 12, focusY: 0.3, shiftY: 8, bandH: 52, bandMidAt: 0.35, bandMidAlpha: 0.6, bandEndAlpha: 0.75,
  },
  /** the home composition (the computed expressions stay in the scene): column widths, gaps, the reference 386 x 496 hero box (no title ribbon over the wheel: the pointer's top, `pointerUp` over the rim's top, is the box's top; the rim is the box's whole width), the 390 x 700 game stage */
  comp: {
    homeK: 0.4327, landRatio: 1.15, colMaxLand: 860, colMax: 398, sideMax: 380, sideShare: 0.46, topInset: 12,
    bottomInset: 14, bottomExtra: 34, narrowW: 380, avNarrow: 42, chipGap: 6, gap: 12,
    lampOut: 6, lampHalf: 9, cardGap: 12, landCardMin: 84, landCardMax: 150, shortH: 600, cardMinShort: 76,
    cardMin: 96, cardMax: 132, cardShare: 0.145, nameInset: 8, nameLift: 26,
    /** the offer plate on narrow windows (letters never under legible.px): narrower than chevMinW the arrow button is
     *  left out, narrower than watchMinW the stopwatch too (its pill then keeps padBare on both sides of the clock) */
    chevMinW: 350, watchMinW: 300, offerMidY: 30, heroMinLand: 160, heroMin: 200, refW: 386, refH: 496, pointerUp: 50,
    refMidX: 195, wheelX: 195, wheelY: 243, topShare: 0.45, heroGap: 0, haloX: 195, haloY: 0.377, doorX: 34, doorY: 421, doorSize: 15, badgeX: 240, badgeDx: 68, badgeY: 416,
    badgeDy: 41, bdLift: 40, stageW: 390, stageH: 700, stageMidX: 195, burstY: 278, vigY: 0.4, vigW: 1.6, vigH: 1.4,
    hudInset: 92, meterY: 620, burstDrop: 52, turboBurstY: 588,
    /** a window too low for the composition as drawn (owner 2026-12-15: the discount plate ran into the ticket, the door,
     *  the wheel): the gaps give way first — the room over the wheel, the gap between the plate and the cards down to
     *  `tight.cardGap`, the peek of the section below the cards — then the wheel gets smaller, not under `minK` of the size
     *  the window's width gives it (the accepted 0.93), and under that only so far as the cards would leave the window */
    tight: { cardGap: 8 }, minK: 0.93,
  },
  /** the winners ticker (the server's feed of the latest wins, shown from `minItems` lines up, at most `maxItems`): size, the
   *  run's speed (px a second, the same however many lines), the text, the fade at both ends, the lamps */
  tickerBar: {
    bandFallback: 300, w: 358, h: 36, minItems: 5, maxItems: 12, speed: 38, textColor: "gold3", iconPic: 26, nameGap: 6, itemGap: 30,
    lampSize: 18, lampPeriod: 1.6, lampPhase: 0.7,
    /** the soft ends (owner 2026-12-15: names were cut off at the edges): the run is hidden under the end lamps for
     *  `inset` px, then fades in over `len` px (a mask over the band); a piece fades itself out over `guard` px before
     *  the screen's edge */
    fade: { inset: 14, len: 34, guard: 24 },
  },
  /** the discount bar: size, its pictures, the little animations */
  offerBar: {
    w: 358, h: 60, tagSize: 41, tagAnchorY: 0.08, ringSize: 19, pctSize: 22, pctY: 30,
    /** the title's size */
    titleSize: 15, btnSize: 12, handAnchorY: 0.86,
    tagDeg: 7, tagPeriod: 2.6, pctBase: 1.04, pctAmp: 0.04, pctPeriod: 1.2, handSteps: 8,
    hopFrac: 0.12, pressScale: 0.98,
  },
  /** idle life: rays, the halo breath, the vignette */
  life2: {
    ray1Alpha: 0.55, ray2Alpha: 0.3, haloDip: 0.28, haloPeriod: 3.6, doorVisible: 0.99,
    minAlpha: 0.01, rays1S: 40, rays2S: 64, vigTense: 0.85,
  },
  /** the avatar photo place baked once: a silhouette (head and body) */
  photo: {
    size: 36, mid: 18, headY: 15, headR: 7, bodyY: 30.5, bodyRx: 12, bodyRy: 8,
  },
  /** the avatar: the round button's frame (cx_base) as tall as the wallet chips, the silhouette's strength on its glass */
  avatar: { size: 50, figureAlpha: 0.92 },
  /** the little star badge on the avatar */
  avatarStar: {
    size: 20, swingS: 3.6, swingDeg: 9, scaleBase: 1.02, scaleAmp: 0.06,
  },
  /** the stars chip: size, the star and its swing */
  starsChip: {
    w: 96, h: 48, starSize: 34, starS: 2.6, starDeg: 7, scaleBase: 1.05, scaleAmp: 0.05,
  },
  /** the numbers on the two chips */
  chipNum: {
    size: 19, sw: 3.5,
  },
  /** the tries chip: size, the ticket, the plus button and the cross that turns now and then */
  triesChip: {
    w: 124, ticketSize: 44, starSize: 15, plusSize: 38, crossSize: 20, period: 2.8, starBase: 0.95, starAmp: 0.175,
    starSwing: 0.17, plusBase: 1.04, plusAmp: 0.04, plusPeriod: 2.2, crossPeriod: 5, crossRest: 0.7, crossTurn: 0.3,
  },
  /** the sheen bands on the chips, the ticker and the offer bar: period, first delay, alpha */
  sheens: {
    chipPeriod: 6.4, chipDelay: 2.2, chipAlpha: 0.35, tickerPeriod: 7.8, tickerDelay: 0.4, tickerAlpha: 0.3,
    offerPeriod: 3.8, offerDelay: 1.4, offerAlpha: 0.3,
  },
  /** the home's main button, a ticket in the corner under the wheel's rim (owner 2026-12-15): «КРУТИТЬ» big on its glass
   *  (16 px on the 390 phone), what the spin costs («БЕСПЛАТНО», «×3», «ЗА 20») on a small green tag hanging on its lower edge
   *  (inside the ticket's own outline: it covers nothing more of the wheel); with nothing to spin with the word is «КУПИТЬ». Sizes and the hop cycle */
  badge: {
    bodyW: 158, word: { size: 17.5, sw: 3.5, depth: 2.5 }, wordY: -5, textFit: 118, starSize: 32, hopPeriod: 3.6, bandFrom: 0.62, bandTo: 0.9, bandX: 100,
    bandLen: 0.28, pivotX: 0.3, bodyH: 96, pivotY: 0.6,
    /** inset: the tag's glass is drawn this far inside its frame (bt_glass.png: from 2 px of its 109-px corner, × 13/109) */
    tag: { h: 26, minW: 40, padX: 9, x: 0, y: 36, turn: 0, size: 12.2, sw: 2.5, depth: 1.5, inset: 0.24 },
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
    w: 173, h: 122, r: 20, nameSize: 15, pressScale: 0.97, bobPhase: 2.2,
    /** «Кости» and «Сапёр» are not in the new game yet (owner 2026-12-15): the picture dimmed by a tint, the name
     *  fainter, a «СКОРО» capsule `inset` inside the picture's top right corner, as wide as its word (at least minW) */
    soon: { tint: "dim5", nameAlpha: 0.75, h: 26, minW: 64, padX: 10, size: 12, sw: 2.5, depth: 1.5, inset: 6 },
  },
  /** the two wallet capsules (tries, stars) in the game: sizes and their swing */
  walletCap: {
    w: 92, h: 36, numSize: 15, ticketIcon: 36, starIcon: 28, period: 2.8, swingDeg: 4.5, starBase: 1.06,
    starAmp: 0.06, starPeriod: 2.4,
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
    scroll: { slop: 8, friction: 3.2, stopV: 12, window: 0.1, maxDt: 0.05, pause: 100 },
    /** the section: gap above the first card, between cards, below the last, the card's height and frame, the widest column */
    layout: { top: 4, gap: 14, bottom: 26, cardH: 134, border: 16, maxW: 398, bgUp: 26, bgMask: 30, bgRadialH: 90, bgRadialW: 1.2, /** the ground is only soft gradients: drawn at a quarter of its size */ bgRes: 0.25 },
    /** the totals the old home used: the super prize, full access, and the demo's drawn numbers */
    totals: { super: 200, full: 900, demoSuper: 20, demoFull: 240 },
    /** the header row and the bar row */
    head: { h: 38, gap: 8, icon: { w: 46, h: 44, dx: -2, dy: -1 }, valueGap: 3, starPic: 20, starS: 2.4 },
    /** baked-text tone for a size: sw = max(swMin, size * swK + swAdd), depth = max(depthMin, round(size * depthK)) */
    tone: { swK: 0.1, swAdd: 1.4, swMin: 2.2, depthK: 0.1, depthMin: 1.5 },
    sizes: { superTitle: 16, fullTitle: 14, value: 15, saved: 13, left: 13 },
    bar: {
      h: 30, border: 15, fill: 22, fillInset: 4, fillExtra: 8, minFill: 22, startFrac: { super: 0.1, full: 0.267 },
      tick: { w: 2, h: 8, alpha: 0.35, color: "gold3", inset: 21, counts: { super: 9, full: 8 } },
      mark: { w: 30, period: 1.6, deg: 8, lo: 0.94, hi: 1.12 },
      stripes: { h: 22, period: 29.8, len: 28, dirX: 0.94, dirY: 0.342, inset: 2, r: 9, alpha: 0.34, stops: [[0, 0], [0.4286, 0], [0.5714, 1], [0.7143, 0], [1, 0]], repeats: [-2, -1, 0, 1, 2], flowS: 1.2 },
    },
    /** footer line: text size, tracking, colour, shadow, row height */
    foot: { mark: "§", h: 18, size: 12, track: 0.2, family: "text", color: "gold3", shadow: "violet16", gap: 4 },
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
    /** the glint's loop: period, the times of its keys (scale and turn at each) */
    glint: { period: 2.6, keys: [[0, 0, 0, 0], [0.55, 0, 0, 0], [0.7, 1, 45, 1], [0.85, 0.3, 90, 0.4], [1, 0, 90, 0]] },
    /** the section's entrance: the cards rise a little and fade (after the game cards) */
    enter: { at: 0.8, rise: 40, step: 0.08 },
  },
} as const;
