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
  /** a wallet chip (ui/pixi/chip.ts): the room after its number, and its widest (past that the number gets smaller) */
  chip: { padR: 12, maxW: 150 },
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
  /** words stand on whole device pixels at rest and glide with their carrier while it moves (ui/pixi/kit.ts keepSharp) */
  snap: {
    /** a carrier that moved less than this (CSS px) between frames is standing */
    eps: 0.001,
    /** frames a carrier must stand before its words are set on the pixel grid */
    still: 3,
    /** how fast the words slide onto (or off) the grid, CSS px per second: a settling word never clicks into place */
    glide: 2.5,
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
    kinds: { turbo: { glass: "tb_glass", style: "btnRed", own: true }, turboNight: { glass: "tb_glass", style: "btnNight", own: true } },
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
    /** the «choice» variant (the deck's ПРОДАТЬ / ОСТАВИТЬ): its own gold frame with sockets, a violet or blue glass, a
     *  medal with an icon on the left, the word and a line under it on the right. Shares of the width (x) and height (y). */
    choice: {
      ratio: { w: 1652, h: 903 },
      /** the glass inside the frame: left, top, width, height */
      glass: { violet: [0.0587, 0.1141, 0.8777, 0.7907], blue: [0.0593, 0.1152, 0.8765, 0.7885] },
      /** the medal: left, top, width; the icon on it: its width (key / video) */
      medal: { x: 0.085, y: 0.235, w: 0.16 },
      icon: { key: 0.14, video: 0.109, star: 0.119 },
      /** the word beside the medal and the line under both, across the glass (owner 2026-12-15: the buttons keep the
       *  grid's margins, both words one size, the line never under 11 px): centre x, centre y, the width each fits */
      word: { x: 0.1, y: -0.12, size: 15, sw: 3, depth: 2, fit: 0.58 },
      sub: { x: 0, y: 0.2, size: 11, sw: 2.5, depth: 2, fit: 0.76 },
      /** bulb size = socket × k, at least min (px) */
      lampK: 1.25, lampMin: 9,
      /** the sockets of bt_choice_frame (measured): [x, y, size] as shares of the width/height/width */
      sockets: [[0.0309, 0.2482, 0.0343], [0.0309, 0.3759, 0.0343], [0.0312, 0.4952, 0.0343], [0.0313, 0.6129, 0.0343], [0.0313, 0.7289, 0.0343], [0.051, 0.1359, 0.0343], [0.056, 0.8367, 0.0329], [0.1001, 0.0616, 0.0343], [0.1001, 0.9384, 0.0343], [0.1639, 0.0472, 0.0343], [0.1639, 0.9528, 0.0343], [0.2363, 0.0472, 0.0357], [0.2363, 0.9528, 0.0357], [0.3092, 0.0477, 0.0357], [0.3092, 0.9523, 0.0357], [0.3854, 0.0471, 0.0343], [0.3854, 0.9529, 0.0343], [0.4611, 0.0452, 0.0357], [0.4611, 0.9548, 0.0357], [0.5353, 0.048, 0.0343], [0.5353, 0.952, 0.0343], [0.6102, 0.0477, 0.0357], [0.6102, 0.9523, 0.0357], [0.6859, 0.0478, 0.0343], [0.6859, 0.9522, 0.0343], [0.7599, 0.0479, 0.0343], [0.7599, 0.9521, 0.0343], [0.8329, 0.0476, 0.0343], [0.8329, 0.9524, 0.0343], [0.8984, 0.0636, 0.0343], [0.8984, 0.9364, 0.0343], [0.944, 0.8367, 0.0329], [0.949, 0.1359, 0.0343], [0.9687, 0.6129, 0.0343], [0.9687, 0.7289, 0.0343], [0.9688, 0.4952, 0.0343], [0.9691, 0.2482, 0.0343], [0.9691, 0.3759, 0.0343]],
      /** the soft gold light over the glass: its size (share of the glass), its alpha while leaning (× lean) and on a press */
      flash: { k: 1.1, lean: 0.22, tint: "gold3" },
      /** leaning (the card dragged towards it): the button grows by this, the lamps come up from `lampLow` */
      leanGrow: 0.08, lampLow: 0.45,
      /** the star twinkles at this point of the glass (shares of the button) */
      star: { x: 0.36, y: -0.26 },
    },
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
  /** the hint bubble (the deck's «ПРОДАЙ ВИДЕО — ПОЛУЧИШЬ КЛЮЧ»): a capsule with an icon, two lines and a tail under it */
  bubble: {
    /** padR: the words end well inside the gold rim (owner 2026-12-15: the last letter stood on it; then: at least 12 px
     *  of glass each side of the words). gap is negative: a sticker keeps room for its outline left of its letters */
    h: 58, padL: 10, padR: 34, gap: -5, icon: 22,
    /** never wider than this (the 390 phone less the grid's half margin each side): a longer line shrinks. Both lines
     *  are 11 px and never squeezed under 0.9 (owner 2026-12-15): hence the small icon and no tracking */
    maxW: 382,
    l1: { size: 11, sw: 2.6, depth: 2, y: -8.5, track: -0.3 },
    l2: { size: 11, sw: 2.6, depth: 2, y: 8.5, track: -0.3 },
    /** the tail: width, height, its colour; it stays this far inside the capsule's round ends; it starts `up` px inside
     *  the capsule's gold rim and lies over it, so it never hangs apart from the plate */
    tail: { w: 22, h: 10, color: "gold6", margin: 30, up: 4 },
  },
  /** the one back button (ui/pixi/back.ts): the arrow's size and the finger's hit box */
  back: { size: 40, hit: { x: -24, y: -24, w: 48, h: 48 } },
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
    face: { a: 0.00148, b: -0.527, c: 83, cx: 181, max: 266 },
    /** the title's letters (owner 2026-12-15: a ribbon's word is big): every ribbon writes at this size, so the rarity
     *  words are one size; only a longer word shrinks, to the face's width (the red face is 269 of the band's 330) */
    title: { size: 20, track: 0.6 },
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
