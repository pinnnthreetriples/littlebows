// The home screen: top bar chips, ticker, hero ticket badge, offer bar, game cards, the wheel dome and the
// transitions between home, the game and the win (design system; every value of its look lives here).

export const homeLook = {
  /** the letter glints of the title, ribbon, offer, game names and dome word: start delay, rest, per-letter step, lift */
  shine: {
    title: { delay: 2, rest: 5, each: 0.05, lift: 2.5 },
    ribbon: { delay: 0.8, rest: 3.4, each: 0.05, lift: 3 },
    offer: { delay: 1.6, rest: 4.2, each: 0.05, lift: 2 },
    /** game names: delay = base + card index * step */
    name: { delay: 3, delayStep: 2.3, rest: 6, each: 0.08, lift: 2 },
    dome: { delay: 1.2, rest: 2.4, each: 0.05, lift: 2 },
  },
  top: {
    avStar: { x: 13, y: 14 },
    avHit: { x: -20, y: -20, w: 40, h: 40 },
    burnStroke: 1.5,
    stars: {
      star: { x: 22, y: 24 }, num: { x: 62, y: 24 },
      /** the burn timer hangs at x and (bar height + dropY) */
      burn: { x: 48, dropY: 2 },
      hit: { x: 0, y: 0, w: 96, h: 48 },
    },
    tries: {
      tkStar: { x: -7, y: -8 }, ticket: { x: 30, y: 24 }, num: { x: 68, y: 24 },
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
    badgeStar: { x: -62, y: -39 },
    /** the shine band sweeping across the badge */
    band: { w: 40, h: 90, alpha: 0.5 },
  },
  offer: {
    arrowStroke: 3,
    /** the watch button hops down by this at the start of each second */
    btnHop: 1.5,
    btnY: -17,
    arrowX: 1.5, arrowSwing: 1.5,
  },
  games: {
    badge: {
      free: { x: 48, y: 14 }, clock: { x: 16, y: 14 }, time: { x: 30, y: 14 },
      scale: 0.82,
    },
    bob: 1.5,
  },
  /** layout numbers of the home composition (the computed expressions stay in the scene) */
  layout: {
    barMidY: 24, avX: 20, avW: 40, titleGap: 10,
    ticker: { midY: 18, lampX: 3 },
    offer: { tag: { x: 30, y: 8 }, l1: { x: 60, y: 22 }, l2: { x: 60, y: 42 } },
    haloRef: 390, haloK: 1.3,
    burstSize: 1040,
  },
  /** idle life of the home and the game */
  life: {
    haloFallback: 1,
    raysAlpha: 0.55,
    ray2Phase: 0.157,
  },
  /** the counters bump when a number changes */
  bump: { from: 1.25, to: 1 },
  timing: {
    showDelay: 1.5, resumeDelay: 1.2,
    fade: 0.4, fadeShort: 0.3, dimAlpha: 0.3,
    deckShade: 0.3,
    doorPop: { duration: 0.5, delay: 0.4, ease: "back.out(2.4)" },
  },
  /** the first appearance of the home */
  enter: {
    avatar: { at: 0.1 }, title: { at: 0.1, slide: 30 }, tries: { at: 0.1, slide: 30 }, ticker: { at: 0.1 },
    wheel: { at: 0.15 }, ribbon: { at: 0.45 }, badge: { at: 0.7 },
    offer: { at: 0.5, rise: 30 },
    cards: { at: 0.6, step: 0.08, rise: 40 },
  },
  /** home -> game */
  toGame: {
    camIn: { at: 0.11 }, spin: { at: 0.08 },
    badgeTurn: 1.2,
    ribbonAt: 0.02, ribbonLift: 210,
    topAt: 0, topLift: 110,
    tickAt: 0.07, tickLift: 150,
    offerAt: 0.04, offerDrop: 320,
    cards: { at: 0.08, step: 0.07, drop: 340, turn: 0.12 },
    sparks: { at: 0.56, count: 5, reach: 180, step: 1.26 },
    uiAt: 0.9,
    domeFrom: 0.5, domeTo: 1, domeAt: 0.95,
  },
  /** game -> home */
  toHome: {
    uiOutAt: 0, camOutAt: 0.05, badgeAt: 0.5, haloAt: 0.4, backAt: 0.3,
  },
  /** the prize lands */
  prize: {
    glow: { to: 0.55, duration: 0.5 },
    dim: { to: 0.45, duration: 0.6 },
    pop: { to: 0.14, duration: 0.2, ease: "back.out(3)" },
    waitMiss: 0.7, waitWin: 0.75,
    wheelDim: { duration: 0.5, delay: 0.2 },
    underOut: { duration: 0.5, delay: 0.3 },
    back: 0.4,
  },
  dome: {
    shine: { w: 26, h: 70, alpha: 0.6 },
    hit: { x: -48, y: -48, w: 96, h: 96 },
    cap: { icon: { x: 24, y: 18 }, num: { x: 62, y: 18 }, trisX: -100 },
  },
} as const;
