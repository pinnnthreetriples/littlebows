// The chest scene and its rig: motion, layout and fx (design system; every value of the chest's look lives here).
// Timeline positions are seconds from the start of the opening (the old numbers).

export const chestLook = {
  motion: {
    /** timeline positions (s) of the opening */
    at: {
      fall: 0,
      shadowIn: 0.2, // the shadow starts to grow under the falling chest
      land: 0.42, // the chest lands: dust, shake, dark room
      raysIn: 0.5, // the light behind the chest
      charge: 0.95, // the chest goes frantic, glints fly in, the camera leans in
      glintBase: 0.95, // first glint start
      hopGap: 0.13, hopScale: 0.12, hopLand: 0.28, hopSettle: 0.29, hopFlash: 0.05, hopFlashFade: 0.06, // offsets inside one hop
      rise: 2.16, // rise, chatter
      lock: 2.42, // the padlock goes
      burst: 2.78, // the chest opens
      ringB: 2.92, // the second ring
      pillarFade: 2.96,
      chestBounce: 2.8,
      fountain: 2.9,
      burstSparks: 3.08,
      fan: 2.98, // the cards leave the chest as a fan
      counterIn: 3.45, // the counter slams in
      counterSettle: 3.75,
      deal: 4.3, // the chest bows out, the cards gather
    },
    /** the three hops: [start (s), height (px)] */
    hops: [[1.05, 12], [1.42, 20], [1.79, 30]],
    fall: { rot: 0 },
    /** scale back to normal */
    unit: { x: 1, y: 1 },
    shadowStartK: 0.4, shadowRiseK: 0.55,
    landSquash: { x: 1.28, y: 0.68 },
    dustStart: { x: 0.3, y: 0.3 }, dustEnd: { x: 1.9, y: 1.9 }, dustFrom: 0.9,
    landShake: { x: -8, y: 6 }, landShakeTime: 0.45,
    raysStartK: 0.2, raysAlpha: 0.8,
    redAlpha: 0.35,
    glintTurn: 6.283, glintMin: 200, glintMax: 370, glintDelaySpan: 1.1, glintDurBase: 0.45, glintDurSpan: 0.3, glintFrom: 1.2, glintTo: 0.2, glintSpin: 200,
    liteStartK: 0.3, liteChargeK: 0.8, liteAlpha: 0.45, camCharge: { s: 1.09, duration: 1.8 },
    hopSquash: { x: 0.94, y: 1.08 }, hopLandSquash: { x: 1.1, y: 0.9 }, hopLite: 0.95, hopLiteFade: 0.45,
    riseHeight: 34, chatter: { rot: 3.5, duration: 0.05, repeat: 11 }, shadowRise: 0.5,
    beamsStartK: 0.2, beamsAlpha: 0.95, beamsTurn: 50, liteRiseK: 1.25,
    lockStart: 0.001,
    burstSparksSmall: { n: 6, k: 0.5, dy: -20 },
    burstSparksBig: { n: 28, k: 1.35 },
    ringA: { to: 5 }, ringB: { to: 3.6 }, ringStartK: 0.3,
    pillarGrow: 1.5, pillarShrink: 0.55, pillarAlpha: 0.5,
    burstShake: { x: 10, y: 0 },
    bounceSquash: { x: 1.2, y: 1.2 },
    beamsBurst: { size: 1350, duration: 1.6, alpha: 0.35, turn: 140 },
    liteBurstK: 1.7, liteBurstAlpha: 0.6,
    fountainBurst: { n: 18, k: 1.15 }, sparksBurst: { n: 14, k: 1.6 }, landFountain: { n: 16, k: 1 },
    counterSettleFrom: { x: 1.18, y: 1.18 },
    dealCounter: { dy: 26, scale: 0.6 },
    dealChest: { squash: { x: 1.08, y: 0.9 }, squashDelay: 0.1, outDelay: 0.28, rot: 7, outY: 30, outScale: 0.7 },
    dealLite: { alpha: 0.3, k: 1.5 }, dealRays: 0.5,
    dealVeil: { alpha: 0.62, delay: 0.1 },
    dealKray: { startK: 0.2, startDiv: 0.42, slack: 0.2, delay: 0.5, alpha: 0.85 },
  },
  layout: {
    chestMax: 230, chestFrac: 0.32,
    darkAlpha: 0.93, veilAlpha: 0.9,
    red: { w: 900, h: 700, dy: -20 },
    rays: 900, lite: 380, beamsTex: { alpha: 0.95, n: 3, rot: 21, size: 512 },
    pillar: { w: 190, dy: 10 },
    shadow: { w: 220, h: 40, dyK: 0.4 },
    dust: { rx: 125, ry: 27, dyK: 0.42, stroke: 7, alpha: 0.85 },
    ring: 200,
    fallStartK: -1.4, fallRot: -16, fallScale: { x: 0.9, y: 1.2 },
    kray: 813,
    counter: { size: 38, fit: 300, dyK: 0.5, dy: 34 },
    glint: { size: 40, count: 22, min: 6 },
    flash: 1500,
    roundRays: { size: 512, stop1: 0.55, stop2: 0.97 },
  },
  fx: {
    spray: { vMin: 70, vMax: 220, vK: 3, g: 120, drag: 3.2, sizeMin: 14, sizeMax: 30, lifeMin: 0.7, lifeMax: 1.2, fade: 3, delayMax: 0.06 },
  },
  rig: {
    /** the rig box is 160 units; the base is the bottom of the box */
    box: 160, base: 68,
    rays: { size: 250, y: -65 },
    column: { y: -10 },
    seam: { y: -19 },
    ruby: { y: 16 },
    closed: {
      seam: { w: 104, h: 16 },
      ruby: { alpha: 0.15, amp: 0.7, size: 40, min: 0.6, range: 0.5 },
    },
    open: {
      raysFade: 0.7, raysAlpha: 0.9,
      column: { w: 124, h: 150, alpha: 0.9 },
      seam: { alpha: 0.7, amp: 0.3, w: 104, h: 34 },
      ruby: { alpha: 0.3, amp: 0.4, size: 40, min: 0.7, range: 0.3 },
    },
  },
} as const;
