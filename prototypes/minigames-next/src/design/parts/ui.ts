// Shared Pixi pieces: backdrop, frames (sheen), text kit, ribbon, sticker, painter, lamp button (design system; every
// value of their look lives here).
export const uiLook = {
  backdrop: {
    /** the slow fan of rays */
    raysAlpha: 0.55,
    /** the screen size before the first resize */
    size: { w: 390, h: 844 },
    dustCount: 9,
    /** the picture's focus: how far down it the anchor sits, and the share of it below the focus */
    bgAnchorY: 0.3, bgBelow: 0.7,
    /** where the focus lands on the screen by default, and where the ray fan is centred (fractions of the height) */
    focusY: 0.3, raysY: 0.4,
    /** alpha of the ray picture's wedges, seconds per full turn */
    raysTex: 0.15, raysTurn: 80,
    /** floating glints: one cycle is `period` s; in (grow) until inEnd, hold until holdEnd, then fade over outSpan */
    dust: {
      period: 3.4, offSpan: 3, seedStep: 31,
      sizeMin: 8, sizeSpan: 12,
      /** noise seeds that pick x, y and the rise */
      seedX: 0.5, seedY: 0.7, seedRise: 0.9,
      yMin: 0.2, ySpan: 0.75,
      inEnd: 0.6, holdEnd: 1.8, outSpan: 0.8,
      alpha: 0.9, scaleFrom: 0.3, scaleGrow: 0.7, scaleShrink: 0.8,
      riseMin: 40, riseSpan: 40,
      /** below this alpha a glint is hidden */
      minAlpha: 0.01,
    },
  },
  sheen: {
    /** seconds between sweeps */
    period: 5,
    /** seconds before the first sweep */
    delay: 1,
    alpha: 0.75,
    skewX: -0.31,
    /** the band's height and width as a share of the box */
    heightK: 1.4, widthK: 0.34,
    /** the sweep crosses between these shares of the period */
    from: 0.62, to: 0.9, span: 0.28,
    /** the band starts this far left of the box and travels this far (shares of the width) */
    startK: 0.6, travelK: 2.2,
  },
  frames: {
    /** the slice edge of a panel (CSS px) */
    panelBorder: 20,
  },
  kit: {
    /** the text shadow sits this far below the text (px) */
    shadowDy: 1,
    /** padding of a letter page in the shared bitmap font */
    fontPadding: 6,
  },
  painter: {
    /** the room around a baked part for its shadow (px) */
    margin: 9,
    /** soft shadow of a part: blur and drop, in CSS px (scaled to the atlas) */
    shadowBlur: 5, shadowDy: 3.5,
    /** a part fainter than this is not drawn */
    minAlpha: 0.004,
  },
  sticker: {
    /** sharpness boost over the device pixel ratio for baked text */
    dprBoost: 1.25,
    weight: 900,
    /** a label is never shrunk below this size */
    minSize: 8,
    /** the glowing twin: glow alpha and blur, outline as a share of the style's outline */
    hot: { glowAlpha: 0.95, blur: 9, stroke: 0.6 },
    shadow: { alpha: 0.6, blur: 5, dy: 3 },
    /** the fill gradient runs from this far above the baseline to this far below (shares of the size) */
    fillTop: 0.78, fillBottom: 0.04,
    /** cell padding on top of the outline and depth; cell height and baseline as shares of the size */
    padExtra: 7, heightK: 1.32, baselineK: 1.02,
    /** where the middle of the letters sits relative to the baseline (share of the size) */
    midK: 0.38,
    /** below this alpha a glowing twin is hidden */
    minHot: 0.01,
  },
  lampButton: {
    /** named kinds of the button besides the green one (and `violet`): `turbo` is the wheel's turbo button, red
     *  lacquer glass, cream-and-gold word on its own canvas (its words are big and show only around a spin: in the
     *  shared atlas they would push the home's pieces onto a new page) */
    kinds: { turbo: { glass: "tb_glass", style: "btnRed", own: true } },
    /** «off» (old .spin.off): the glass at 70 % brightness, no sweep or twinkle, the lamps as embers */
    off: { tint: "dim7", lampK: 0.35 },
    lamps: 22,
    /** the picture's proportions */
    ratio: { w: 700, h: 261 },
    /** the glass: width and height as shares of the button, top edge share of the height */
    glass: { w: 0.8786, h: 0.6973, top: 0.1456 },
    /** lamp size as a share of the width; the lit lamp is this much bigger */
    lampSize: 0.055, onK: 1.6,
    /** the stadium the lamps run on: radius, left edge, centre line (shares of the width) */
    ring: { r: 0.154, x0: 0.1864, yc: 0.1857 },
    /** the star: shift left of the middle (share of the width), its (unused) height share, drop and top (shares of the height) */
    star: { dx: 0.09, dxK: 0.2, top: 0.06, drop: 0.2 },
    /** the label fits this share of the width */
    fitK: 0.72,
    pressScale: 0.94,
    /** each button starts its loops at a random second up to this */
    phaseSpan: 10,
    /** running light: lamps share `phaseMod` phases spread over `phaseSpread` s; one cycle `lampPeriod` s */
    phaseMod: 11, phaseSpread: 1.7, lampPeriod: 1.8,
    /** a lamp is brightest until `peak`, dims to `dimEnd` (from `dimFrom` down by `dimDrop` over `dimSpan`), then rests at `lampFloor` */
    peak: 0.1, dimEnd: 0.42, dimFrom: 0.9, dimSpan: 0.32, dimDrop: 0.78, lampFloor: 0.12,
    /** the light band: period, delay, crosses between `from` and `to` (span apart), peak alpha */
    sweep: { period: 3.6, delay: 1.2, from: 0.55, to: 0.85, span: 0.3, alpha: 0.35 },
    /** the twinkle star: period, silent until `from`, pops until `peak`, fades over the rest; size as a share of the height */
    twinkle: { period: 3.6, from: 0.8, peak: 0.86, growSpan: 0.06, fadeSpan: 0.14, size: 0.4 },
    /** below this alpha the band and the star are hidden */
    minAlpha: 0.01,
    /** the violet glass is the green one turned (old CSS: hue-rotate(150deg) saturate(1.15) brightness(.95)) */
    violet: {
      deg: 150, saturate: 1.15, brightness: 0.95,
      /** the CSS hue-rotate matrix: out = (base + cos * byCos + sin * bySin) * rgb, one row per channel; luma weights */
      base: [[0.213, 0.715, 0.072], [0.213, 0.715, 0.072], [0.213, 0.715, 0.072]],
      byCos: [[0.787, -0.715, -0.072], [-0.213, 0.285, -0.072], [-0.213, -0.715, 0.928]],
      bySin: [[-0.213, -0.715, 0.928], [0.143, 0.14, -0.283], [-0.787, 0.715, 0.072]],
      luma: [0.213, 0.715, 0.072],
    },
  },
  ribbon: {
    /** the star's sway: amplitude (rad), speed */
    starSway: 0.16,
    starSwaySpeed: 1.6,
    /** the star turns this much (rad) while it grows in */
    starSpinIn: 3,
    /** the glint on a star: size (px) at full pulse */
    glintSize: 46,
    /** the glow behind a star */
    glowAlpha: 0.7,
    /** the band on the 362 x 140 box: left, width, texture size, top pad (px) */
    band: { x: 16, w: 330, texW: 700, texH: 262, pad: 14 },
    /** mesh columns */
    cols: 28,
    /** the tail picture's drawn width */
    tailW: 86,
    /** the title's arc: parabola a, b, c; centre x; widest title (px) */
    face: { a: 0.00148, b: -0.527, c: 83, cx: 181, max: 192 },
    /** the title's height on the band (share of it: the middle of the red face, measured on rb_band 2026-12-14), how much
     *  of the arc's height and tilt the letters follow (they ride the face, so the ends stay in the middle too) */
    titleY: 0.31, arcY: 0.9, arcRot: 0.45,
    /** below this a tail or star is hidden */
    minVisible: 0.01,
    /** cloth wave: centre and half width (px); two sines: amplitude, speed, lag */
    wave: { mid: 181, half: 181, a: 6.5, aHz: 2.7, aLag: 4.4, b: 2.6, bHz: 4.6, bLag: 3.1 },
    tail: {
      anchorY: 0.5, inset: 72, y: 0.76, phase: 1.9,
      rot: 0.2, rotA: 0.07, rotAHz: 1.9, rotB: 0.03, rotBHz: 4.3,
      skew: 0.1, skewHz: 2.7,
      /** height share while out, how much more it gains, and its breathing */
      sy: 0.6, syGrow: 0.4, breath: 0.05, breathHz: 3.3,
    },
    star: {
      phase: 1.7, xLeft: 60, xRight: 302, y: 88,
      pulseHz: 2.1, pulsePow: 6, size: 40, pulseGrow: 0.2,
      /** the glow shows above this pulse */
      glowMin: 0.02,
      /** where the glint sits on the star (shares of its width and height) */
      glintDx: 0.2, glintDy: 0.22,
    },
  },
} as const;
