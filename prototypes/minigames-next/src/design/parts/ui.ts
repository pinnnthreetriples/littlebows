// Shared Pixi pieces: frames (sheen), text kit, ribbon, sticker, painter, lamp button (design system; every
// value of their look lives here).
import { minTextSize } from "../tokens";

export const uiLook = {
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
  /** pictures drawn at their on-screen size (ui/pixi/smooth.ts): how much edge contrast is put back after shrinking */
  smooth: { sharpen: 0.7 },
  sticker: {
    /** sharpness boost over the device pixel ratio for baked text */
    dprBoost: 1.25,
    weight: 900,
    /** a line with lowercase letters is set in the text face (display lowercase is odd: «д» looks like a g) at this weight */
    textWeight: 800,
    /** a label is never shrunk below the smallest text of the game (tokens.minTextSize) */
    minSize: minTextSize,
    /** text this small or smaller is plain (typographer's review 2026-12-15): no outline, no depth, its style's lightest
     *  colour and one fine shadow (`plain`): an outline of 2-3 px closes the counters of 11-15 px letters */
    plainMax: 15,
    plain: { alpha: 0.5, dy: 1 },
    /** the gap between two words, never less than this share of the size (the outline of a stamped letter ate a plain space) */
    wordGap: 0.3,
    /** the glowing twin: glow alpha and blur, outline as a share of the style's outline */
    hot: { glowAlpha: 0.95, blur: 9, stroke: 0.6 },
    shadow: { alpha: 0.6, blur: 5, dy: 3 },
    /** a button's word: outline and depth as shares of the letters' size, and its tight shadow */
    dressed: { sw: 0.105, depth: 0.09, shadow: { alpha: 0.55, blur: 1.5, dy: 1.5 } },
    /** the fill gradient runs from this far above the baseline to this far below (shares of the size) */
    fillTop: 0.78, fillBottom: 0.04,
    /** cell padding on top of the outline and depth; cell height and baseline as shares of the size */
    padExtra: 7, heightK: 1.32, baselineK: 1.02,
    /** where the middle of the letters sits relative to the baseline (share of the size) */
    midK: 0.38,
    /** below this alpha a glowing twin is hidden */
    minHot: 0.01,
  },
  /** ONE look for one role on every screen (owner 2026-12-16: «написано везде по разному нет единого стиля»).
   *  heading: the name of a panel, a plate or a tile: gold display capitals with the outline, at every size (smaller only
   *  where it does not fit). caption: the word under a number or a bar: plain white capitals; a star in it is the drawn one,
   *  `star` px, `gap` after the word */
  role: {
    heading: { style: "gold", size: 16, dressed: true },
    caption: { type: "small", color: "white", shadow: "ink5", star: 13, gap: 2, starDy: 1 },
  },
  lampButton: {
    /** named kinds of the button besides the green one (and `violet`): `turbo` is the wheel's turbo button, red
     *  lacquer glass, cream-and-gold word on its own canvas (its words are big and show only around a spin: in the
     *  shared atlas they would push the home's pieces onto a new page) */
    kinds: { turbo: { glass: "tb_glass", style: "btnRed", own: true }, turboNight: { glass: "tb_glass", style: "btnNight", own: true } },
    /** «off» (old .spin.off): the glass at 70 % brightness, no sweep or glints */
    off: { tint: "dim7" },
    /** the picture's proportions */
    ratio: { w: 700, h: 261 },
    /** the glass: width and height as shares of the button, top edge share of the height */
    glass: { w: 0.8786, h: 0.6973, top: 0.1456 },
    /** the gold frame with a star at each end (bt_frame; owner's pick 2026-12-16, round 2, variant C): its height as a
     *  share of the button's box (its ends, star and scroll, never stretch); the glass
     *  under it: its inset from each end and its height (shares of the frame's height); the word fits this share of the glass;
     *  `star`: the middle of an end's star, from the end and from the middle line (shares of the frame's height) */
    frame: { h: 0.74, glassX: 0.29, glassH: 0.83, word: 0.84, star: { x: 0.226, y: 0 } },
    /** the soft shadow under a button's gold frame, and the room it needs around (the small rim has its own in the art) */
    shadow: { color: "ink6", alpha: 0.5, blur: 5, dy: 3, pad: 10 },
    /** the coloured light under the button: its size (shares of the width and of the frame's height), how far below the
     *  middle it sits, its strength and colour by glass */
    glow: { w: 1.12, h: 1.7, dy: 0.12, alpha: 0.42, green: "green6", violet: "violet7" },
    /** an end of the glass picture as a share of its width (the violet glass is that picture repainted) */
    glassEnd: 0.1479,
    /** the same rim on a small button of height h (sheets/parts.ts): the glass's height, the rim picture's height (its
     *  shadow hangs outside the box) as shares of h */
    rimSmall: { glass: 0.879, art: 1.1129 },
    /** the rounded-box frame of the «choice» buttons (bt_rim_box, stars on its sides): its size as a multiple of the glass's */
    rimBox: { w: 1.1399, h: 1.1919 },
    /** the label fits this share of the width */
    fitK: 0.72,
    pressScale: 0.94,
    /** each button starts its loops at a random second up to this */
    phaseSpan: 10,
    /** the light band: period, delay, crosses between `from` and `to` (span apart), peak alpha */
    sweep: { period: 3.6, delay: 1.2, from: 0.55, to: 0.85, span: 0.3, alpha: 0.35 },
    /** the glint on a star of the frame (owner 2026-12-16: the popping yellow star «очень плохо сделана»): when in the
     *  sweep's period the left and the right one open, for how long, its size (share of the frame's height), turn, colour */
    glint: { at: [0.42, 0.8], span: 0.14, size: 0.8, turn: 0.5, tint: "gold1" },
    /** below this alpha the band and the glints are hidden */
    minAlpha: 0.01,
    /** the «choice» variant (the deck's ПРОДАТЬ / ОСТАВИТЬ): the thin gold rim as a rounded box, a violet or blue glass, a
     *  medal with an icon on the left, the word and a line under it on the right. Shares of the width (x) and height (y). */
    choice: {
      ratio: { w: 1652, h: 903 },
      /** the glass inside the frame: left, top, width, height */
      glass: { violet: [0.0587, 0.1141, 0.8777, 0.7907], blue: [0.0593, 0.1152, 0.8765, 0.7885] },
      /** the medal: left, top, width; the icon on it: its width (key / video) */
      medal: { x: 0.085, y: 0.235, w: 0.16 },
      icon: { key: 0.14, video: 0.109, star: 0.119 },
      /** the word beside the medal and the line under both, across the glass (owner 2026-12-15: the buttons keep the
       *  grid's margins, both words one size, the line never under 12 px): centre x, centre y, the width each fits */
      word: { x: 0.095, y: -0.12, size: 15, sw: 3, depth: 2, fit: 0.59,
        /** a button narrower than `bareUnder` has no room for a medal: the word stands in the middle, as wide as `bareFit` */
        bareUnder: 162, bareFit: 0.76 },
      sub: { x: 0, y: 0.2, size: 12, sw: 2.5, depth: 2, fit: 0.76 },
      /** the soft gold light over the glass: its size (share of the glass), its alpha while leaning (× lean) and on a press */
      flash: { k: 1.1, lean: 0.22, tint: "gold3" },
      /** leaning (the card dragged towards it): the button grows by this */
      leanGrow: 0.08,
      /** the glints on the frame's side stars: from the middle (share of the frame's width), from the glass's middle
       *  (share of its height), size (share of the button's height) */
      glint: { x: 0.47, y: 0.02, size: 0.5 },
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
     *  are 12 px and never squeezed under 0.9 (owner 2026-12-15): hence the small icon and no tracking */
    maxW: 382,
    l1: { size: 12, sw: 2.6, depth: 2, y: -8.5, track: 0 },
    l2: { size: 12, sw: 2.6, depth: 2, y: 8.5, track: 0 },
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
