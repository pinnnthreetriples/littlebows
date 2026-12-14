// The deck and its video card: geometry, motion and layout (design system; every value of their look lives here).

export const deckLook = {
  card: {
    /** the card box (px), seconds of random breathing phase */
    size: { w: 270, h: 282 }, phaseSpan: 6,
    frameRadius: 29,
    halo: { k: 1.3, alpha: 0.3, keptAlpha: 0.45 },
    flashRadius: 26,
    tick: { size: 100, dx: 6, dy: 4 }, // old .fok: 36 px on a 92 px card
    stamp: {
      size: 26, sw: 4, depth: 3, padX: 40, h: 52, rot: -12, y: 22,
      outer: { pad: 6, r: 17, width: 3, alpha: 0.7 },
      mid: { pad: 3, r: 14, width: 3 },
      plate: { r: 12, alpha: 0.94 },
    },
    clapper: { y: -16, bob: 2.2, turn: 6.2832, period: 3.2, scale: 1.12, loop: 6, frozenAt: 99 },
  },
  geo: {
    aTop: { k: 0.085, min: 28, max: 60 }, topGap: 96, bottom: 142, minH: 120,
    step: { k: 0.08, min: 14, max: 30 }, maxStack: 3,
    face: { minS: 90, sideMargin: 120, maxS: 280, a: 1.04, b: 0.036 },
    pileK: 0.56, pileW: 92, dxMax: 118, dxK: 0.3, pilesDy: 36,
    slot: { dx: 14, k: 0.6, scale: 0.07, rot: 5, max: 3 },
  },
  layout: {
    slot: { w: 52, h: 54, r: 8, fill: 0.35, line: 2, lineAlpha: 0.55, dash: 6, gap: 4 },
    halo: 40,
    name: { size: 12, sw: 3, depth: 2, fit: 110, y: 34 },
    badge: { x: 25, y: -27, w: 28, h: 26, r: 13, alpha: 0.94, line: 1.5, size: 14 },
    /** the counter «1 ИЗ 3» stands between the two places, level with their middle (old .ctr) */
    count: { size: 15, sw: 3, depth: 2, dy: 0 },
    /** the two side labels under the stack (swipe directions; a tap on one decides too) */
    hint: {
      y: 74, dx: 96, hitW: 170, hitH: 84,
      word: { size: 17, sw: 3.5, depth: 3, fit: 128 },
      sub: { size: 12, sw: 3, depth: 2, fit: 130, dy: 22, keyIcon: 30, checkIcon: 16, starIcon: 18, gap: 5 },
      chevron: { w: 9, h: 16, line: 3.5, gap: 12, alpha: 0.9 },
      idleAlpha: 0.78,
    },
    /** the hand that shows the swipe until the first choice */
    hand: { size: 70, dy: 40, dx: 46 },
    haloPulse: 0.55, haloPhase: 1.4,
    pileStep: { x: 2.5, y: 2 }, pileTilt: [6, 3],
  },
  motion: {
    /** scale back to normal */
    unit: { x: 1, y: 1 },
    fan: { arcStart: -90, max: 5, rx: 100, ry: 96, rxDiv: 0.81, rxMargin: 54, ryMargin: 64, ryK: 0.08, scale: 0.92, scaleW: 92, startY: 12, startScale: 0.03, spread: 27, rotSpread: 40, rotBase: -180, rotEnd: 13, gap: 0.08, duration: 0.55, bob: 7, bobStart: 0.56, bobBase: 0.5, bobGap: 0.05 },
    deal: { duration: 0.7, gap: 0.08, rot: -90, zBase: 6, readyBase: 0.8, minScale: 0.02 },
    ready: { dy: 16, gap: 0.08 },
    hints: { dy: 26, gap: 0.07 },
    countBump: 1.3,
    rest: { y: -7, rot: 1.4, duration: 1.8 },
    calm: 0.15,
    /** the finger moves the card 1:1; tilt and hints grow with the distance; past `threshold` px, or a flick faster
     *  than `flick` px/s (over the last `flickWindow` s) and at least `flickMin` px, the choice is made; otherwise the card springs back */
    drag: {
      dyK: 0.25, rotK: 0.05, stampRange: 110, threshold: 84, flick: 500, flickMin: 18, flickWindow: 0.1,
      pileGlow: { scale: 0.9, alpha: 1 }, hintGrow: 0.18,
      back: { duration: 0.5, ease: "elastic.out(1,0.55)" },
    },
    /** a tap on a side label: the card leans that way first */
    nudge: { dx: 70, duration: 0.16 },
    /** the hand shows a swipe right then left, waits, again; it stops at the first touch */
    handShow: { delay: 1.2, swing: 0.55, hold: 0.25, rest: 2.6, lean: 26, with: "<" },
    /** the decided card is drawn above the stack while it stamps and flies */
    topZ: 100,
    decide: {
      stampFrom: 3.4, soldAt: 0.3, soldBurst: { n: 12, k: 0.9 }, soldPop: { from: 0.93, duration: 0.35 }, soldFly: 0.68,
      cancelTick: 0.1, cancelStamp: 0.1,
      keepGrow: 1.08, keepFlip: 0.2, keepAt: 0.36, keepBurst: { n: 16, k: 1.1 }, keepFlash: 0.9, keepPop: { duration: 0.35 }, keepFlipScale: 0.02,
      tick: { from: 3.2, rot: -40, at: 0.46 }, keepFly: 0.92,
    },
    keysBump: 1.35,
    fly: { duration: 0.5, z: 5 },
    landed: { badgeFrom: 1.7, duration: 0.5, burst: { n: 6, k: 0.4 }, maxZ: 4 },
    advance: { duration: 0.45, gap: 0.04, release: 0.34 },
  },
} as const;
