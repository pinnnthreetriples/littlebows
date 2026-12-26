// The chest scene and its rig: motion, layout and fx (design system; every value of the chest's look lives here).
// Timeline positions are seconds from the start of the opening (the old numbers).

export const chestLook = {
  /** how long (s) a Back is passed over while the chests are on their way (games/chest/open.ts): the second tap of a double
   *  one; a longer wait is a slow network */
  backWait: 1,
  motion: {
    /** timeline positions (s) of the fall: the chest drops, lands, then waits for a tap */
    at: {
      fall: 0,
      shadowIn: 0.2, // the shadow starts to grow under the falling chest
      land: 0.42, // the chest lands: dust, shake, dark room
      raysIn: 0.5, // the light behind the chest
      tapIn: 0.9, // «Нажми, чтобы открыть» comes
    },
    /** the chest waits for a tap (only a tap opens it: owner 2026-12-19); the label pulses */
    wait: { pulse: 1.08, pulseT: 0.6, tapRise: 12 },
    /** positions (s) from the tap of the one smooth opening (owner 2026-12-14: no hops, no jerks) */
    open: {
      charge: 0, // the chest tenses, glints fly in, the camera leans in, it rises
      glintBase: 0,
      lock: 0.15, // the padlock goes
      burst: 0.55, // the chest opens
      ringB: 0.69, // the second ring
      pillarFade: 0.73,
      chestBounce: 0.57,
      fountain: 0.67,
      burstSparks: 0.85,
      fan: 0.75, // the first cards leave the chest as a fan
      /** ten and more: the second wave this long after the first */
      wave2: 0.6,
      counterIn: 1.22, // the counter slams in
      counterSettle: 1.52,
      deal: 2.07, // the chest bows out, the cards gather
    },
    fall: { rot: 0 },
    /** scale back to normal */
    unit: { x: 1, y: 1 },
    shadowStartK: 0.4, shadowRiseK: 0.55,
    landSquash: { x: 1.28, y: 0.68 },
    dustStart: { x: 0.3, y: 0.3 }, dustEnd: { x: 1.9, y: 1.9 }, dustFrom: 0.9,
    landShake: { x: -8, y: 6 }, landShakeTime: 0.45,
    raysStartK: 0.2, raysAlpha: 0.8,
    redAlpha: 0.35,
    glintTurn: 6.283, glintMin: 200, glintMax: 370, glintDelaySpan: 0.25, glintDurBase: 0.3, glintDurSpan: 0.15, glintFrom: 1.2, glintTo: 0.2, glintSpin: 200,
    liteStartK: 0.3, camCharge: { s: 1.06, duration: 0.55 },
    riseHeight: 34, shadowRise: 0.5,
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
    /** how loud the padlock goes and the counter lands */
    lockSound: 0.7, counterSound: 0.55,
    counterSettleFrom: { x: 1.18, y: 1.18 },
    dealCounter: { dy: 26, scale: 0.6 },
    dealChest: { squash: { x: 1.08, y: 0.9 }, squashDelay: 0.1, outDelay: 0.28, rot: 7, outY: 30, outScale: 0.7 },
    dealLite: { alpha: 0.3, k: 1.5 }, dealRays: 0.3,
    dealVeil: { alpha: 0.62, delay: 0.1 },
  },
  layout: {
    chestMax: 230, chestFrac: 0.32,
    /** the dark and the veil cover this far in every direction (px) */
    cover: 2000,
    darkAlpha: 0.93, veilAlpha: 0.9,
    red: { w: 900, h: 700, dy: -20 },
    rays: 900, lite: 380, beamsTex: { alpha: 0.95, n: 3, rot: 21, size: 512 },
    pillar: { w: 190, dy: 10 },
    shadow: { w: 220, h: 40, dyK: 0.4 },
    dust: { rx: 125, ry: 27, dyK: 0.42, stroke: 7, alpha: 0.85 },
    ring: 200,
    fallStartK: -1.4, fallRot: -16, fallScale: { x: 0.9, y: 1.2 },
    counter: { fit: 300, dyK: 0.5, dy: 34 },
    /** «Нажми, чтобы открыть» under the waiting chest */
    tap: { dyK: 0.5, dy: 40 },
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
    /** keyframes [u, value] over one loop (closed) or one hop; angles in degrees */
    keys: {
      lidR: [[0, 0], [0.62, 0], [0.7, -13], [0.78, -3], [0.86, -9], [0.94, 0], [1, 0]],
      lidY: [[0, 0], [0.62, 0], [0.7, -4], [0.78, 0], [0.86, -2], [0.94, 0], [1, 0]],
      sqX: [[0, 1], [0.62, 1], [0.7, 1.05], [0.8, 0.98], [0.9, 1], [1, 1]],
      sqY: [[0, 1], [0.62, 1], [0.7, 0.95], [0.8, 1.03], [0.9, 1], [1, 1]],
      crY: [[0, 0], [0.62, 0], [0.7, -16], [0.82, -2], [0.92, 0], [1, 0]],
      crR: [[0, 0], [0.62, 0], [0.7, 14], [0.82, -10], [0.92, 5], [1, 0]],
      glA: [[0, 0], [0.6, 0], [0.7, 1], [0.88, 0.5], [1, 0]],
      glS: [[0, 0.5], [0.6, 0.5], [0.7, 1.15], [0.88, 0.9], [1, 0.5]],
      seamA: [[0, 0.2], [0.62, 0.2], [0.7, 1], [0.86, 0.8], [1, 0.2]],
      seamX: [[0, 0.7], [0.62, 0.7], [0.7, 1.15], [0.86, 1], [1, 0.7]],
      seamY: [[0, 0.5], [0.62, 0.5], [0.7, 1.9], [0.86, 1.2], [1, 0.5]],
      lkR: [[0, 0], [0.62, 0], [0.7, -18], [0.78, 13], [0.86, -8], [0.94, 4], [1, 0]],
      lkY: [[0, 0], [0.62, 0], [0.7, -5], [0.78, 0], [1, 0]],
      flyX: [[0, 0], [0.35, 34], [1, 78]],
      flyY: [[0, 0], [0.35, -52], [1, 84]],
      flyR: [[0, 0], [0.35, 190], [1, 560]],
      hopY: [[0, 0], [0.58, 0], [0.72, -40], [0.84, -8], [0.92, -3], [1, 0]],
      hopR: [[0, 0], [0.58, 0], [0.72, 200], [0.84, 340], [0.92, 360], [1, 360]],
      hopX: [[0, 1], [0.58, 1], [0.72, 0.25], [0.84, 1], [1, 1]],
      /** glint spin (degrees) */
      glSpin: [[0, 0], [0.7, 40], [0.88, 70], [1, 70]],
      /** the crown's pop while the lid hops */
      crownPop: [[0.62, 1], [0.7, 1.12], [0.82, 1], [1, 1]],
      /** the padlock in flight: scale and alpha */
      flyScale: [[0, 1], [1, 0.6]],
      flyAlpha: [[0, 1], [0.35, 1], [1, 0]],
      /** a rising spark's alpha */
      sparkAlpha: [[0, 0], [0.18, 1], [1, 0]],
      /** the crown tossed up: scale, height, turn (degrees) */
      crownToss: [[0, 1], [0.5, 1.2], [1, 1]],
      crownY: [[0, 46], [0.5, -46], [1, 0]],
      crownSpin: [[0, -4], [0.5, 200], [1, 355]],
    },
    /** drawn widths of the baked parts, in rig units */
    size: { lid: 132, box: 132, front: 132, crown: 44, spark: 150, heap: 100, lks: 15, lkb: 22, lkh: 9, coin: 17, coinS: 14, coinB: 15, star: 14 },
    rays: { size: 250, y: -65, on: 8, period: 24, texSize: 256 },
    column: { y: -10 },
    seam: { y: -19 },
    ruby: { y: 16 },
    closed: {
      /** seconds of one loop while frantic */
      tense: 0.45,
      glint: { min: 0.02, y: -19.5 },
      lid: { x: -55.4, y: 6.6, px: 0.08, py: 0.96 },
      /** the crown's pop applies between these loop positions */
      crownPop: { from: 0.62, to: 0.9 },
      crownY: -62,
      /** the padlock: lift, then the three parts' heights */
      lock: { dy: -3, shackle: -15, body: -8, hole: -1 },
      seam: { w: 104, h: 16 },
      ruby: { alpha: 0.15, amp: 0.7, size: 40, min: 0.6, range: 0.5 },
    },
    /** thrown back only to look in: the share of the way after which the lid stands behind the box; the padlock is gone after `lock` of it, `lockDrop` lower;
     *  how strong the light out of the box is; the heap is seen after `heap` of the way */
    ajar: { behind: 0.35, heap: 0.4, lock: 0.3, lockDrop: 18, column: 0.55 },
    open: {
      raysTurnK: 0.53,
      /** the light column grows over `t` s (overshoot c), then pulses */
      rise: { t: 0.4, c: 1.7 },
      pulse: { base: 0.75, amp: 0.25 },
      colPulse: { base: 0.94, amp: 0.11 },
      /** the lid: thrown behind in `t` s from y, dropping `drop`; sway angle, extra tilt and height squash */
      lid: { t: 0.5, y: -45, drop: 54, rot: -5, rotSw: 3, sy: 0.9, syAmp: 0.04 },
      /** the heap: starts at `from`, grows over `grow`, bobs after `bobFrom`; rest y, rise `drop`, bob lift and squash */
      heap: { from: 0.05, grow: 0.5, bobFrom: 0.55, y: 46.7, drop: 46, lift: 4, squashX: 0.04, squashY: 0.06 },
      /** the three clappers [x, y, angle (deg), scale, delay (s)] */
      clappers: [[-46, -58, -17, 0.38, 0.1], [44, -52, 15, 0.36, 0.18], [0, -84, -4, 0.46, 0.26]],
      clapper: {
        t: 0.5, rise: 64, bob: 5, bobHz: 1.6, spin: -40, sway: 2, swayHz: 1.3,
        scaleFrom: 0.1, scaleGrow: 0.9, ref: 1.24, frozen: 99, phaseStep: 1.7,
      },
      /** coins [x, y, seconds per hop]; stars [x, y, phase]; sparks [x, seconds per rise] */
      coins: [[-30, 8, 2.7], [-12, 14, 3.2], [10, 6, 3.7], [30, 12, 3.0]],
      stars: [[-40, -58, 0], [42, -66, 0.9]],
      sparks: [[-30, 2.4], [-12, 3.4], [6, 3.8], [22, 3.3], [38, 2.9]],
      items: {
        from: 0.6,
        star: { rot: -10, rotSpan: 20, s: 0.8, sGrow: 0.35 },
        spark: { step: 0.5, y: -10, rise: 116, spin: 160, s: 0.1, sGrow: 0.28 },
      },
      /** the crown is tossed for `t` s from y, then drifts */
      crown: { t: 0.8, y: -92, drift: 7, driftRot: -5, driftSpan: 11 },
      raysFade: 0.7, raysAlpha: 0.9,
      column: { w: 124, h: 150, alpha: 0.9 },
      seam: { alpha: 0.7, amp: 0.3, w: 104, h: 34 },
      ruby: { alpha: 0.3, amp: 0.4, size: 40, min: 0.7, range: 0.3 },
    },
  },
} as const;
