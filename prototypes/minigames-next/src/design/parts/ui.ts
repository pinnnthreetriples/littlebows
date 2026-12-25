// Shared Pixi pieces: frames, text kit, ribbon, sticker, painter, lamp button (design system; every
// value of their look lives here).
import { minTextSize, space, time } from "../tokens";

export const uiLook = {
  /** a wallet chip (ui/pixi/chip.ts): the room after its number, and its widest (past that the number gets smaller) */
  /** a wallet chip (ui/pixi/chip.ts): `rim`, the gold frame's share of the capsule's height (button2.png: 54 of 408 px);
   *  a round icon sits in the capsule's end, inside the glass, `iconPad` off the rim (owner 2026-12-18: the star and the
   *  plus «должны быть внутри кнопок и одно целое»); `gap`: between an icon and the number, on both sides (owner: «если
   *  там будет 999?» — the digits touched the ticket and the plus) */
  chip: { maxW: 150, rim: 54 / 408, iconPad: 2, gap: space[2] },
  /** the running light stripes over a progress bar's fill (frames.ts Stripes): one tile, tilted like the old repeating
   *  gradient (110deg), `inset` inside the fill, a period every `flowS` seconds */
  stripes: { h: 22, period: 29.8, len: 28, dirX: 0.94, dirY: 0.342, inset: 2, alpha: 0.34, stops: [[0, 0], [0.4286, 0], [0.5714, 1], [0.7143, 0], [1, 0]], repeats: [-2, -1, 0, 1, 2], flowS: 1.2 },
  frames: {
    /** the slice edge of a panel (CSS px) */
    panelBorder: 20,
  },
  kit: {
    /** the text shadow sits this far below the text (px) */
    shadowDy: 1, /** the middle of a label's capitals stands this share of its size under the label's own middle */ capDrop: 0.18,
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
  /** `icon`: a picture up to this many CSS px a side shown at half its art or smaller is drawn once at its size (kit.pic):
   *  shrunk in one GPU step it lost its edges (owner 2026-12-18: the stars next to the amounts «очень плохого качества») */
  /** `meet`: a button shorter than its picture is made of the picture's two ends; they pass into each other over a band
   *  this share of the height to each side of the middle */
  smooth: { sharpen: 0.7, icon: 128, meet: 0.3 },
  sticker: {
    /** sharpness boost over the device pixel ratio for baked text */
    dprBoost: 1.25,
    /** a label is never shrunk below the smallest text of the game (tokens.minTextSize) */
    minSize: minTextSize,
    /** the gap between two words, never less than this share of the size (the outline of a stamped letter ate a plain space) */
    wordGap: 0.3,
    /** the glowing twin: glow alpha and blur, outline as a share of the style's outline */
    hot: { glowAlpha: 0.95, blur: 9, stroke: 0.6 },
    /** the soft shadow of lettering drawn by hand (design/type-set.ts `hand`) */
    shadow: { alpha: 0.6, blur: 5, dy: 3 },
    /** gold lettering: outline (with min width for 14-16 px contrast), 3D bronze side, top gloss and proportional drop shadow */
    dressed: { sw: 0.082, minSw: 1.9, depth: 0.075, gloss: { bottom: 0.44, alpha: 0.2 }, shadow: { alpha: 0.62, blur: 0.11, dy: 0.075 } },
    /** optical adjustments per sign in display lettering: [scale, lift, gapBeforeDigit, gapAfterDigit] */
    glyph: {
      "%": [0.76, 0.09, 0.03, 0],
      "\u00D7": [0.76, 0.08, 0.03, 0.03],
      "\u2212": [1, 0.04, 0, 0.07],
      "+": [1, 0, 0, 0.07],
      ":": [1, 0.08, 0, 0],
    } as Record<string, readonly [number, number, number, number]>,
    /** the fill gradient runs from this far above the baseline to this far below (shares of the size) */
    fillTop: 0.78, fillBottom: 0.04,
    /** cell padding on top of the outline and depth; cell height and baseline as shares of the size */
    padExtra: 7, heightK: 1.32, baselineK: 1.02,
    /** where the middle of the letters sits relative to the baseline (share of the size): capitals vs mixed case */
    midK: 0.38, midLowerK: 0.34,
    /** below this alpha a glowing twin is hidden */
    minHot: 0.01,
  },
  /** words with the drawn star among them, and a price (ui/pixi/starLine.ts): the star as a share of the letters' size, the gap
   *  beside it as a share of the star (`dot`: before a full stop; `numGap`: after a gold number, whose outline takes some of it), its drop among words;
   *  `ticket`: the ticket of a price in tries, as a share of the letters */
  starLine: { star: 1.08, ticket: 1.35, gap: 0.16, dot: 0.04, numGap: 0.24, dy: 0.5 },
  /** a small plate around a word or a price («СКОРО», «ВЫГОДНО», «2 ПОПЫТКИ», a pack's price): its height and the room from its
   *  end to the first letter, the same on every one of them */
  tag: { h: 26, pad: 11 },
  /** the plate of a «tap here» hint (ui/pixi/hintPlate.ts): its height, the room from its end to the first letter, its widest */
  hint: { h: 46, pad: 20, maxW: 330, star: 22, starGap: 5 },
  lampButton: {
    /** a choice button at rest; the one of the chosen side flashes and pops */
    unit: { x: 1, y: 1 }, press: { flash: 0.45, t: 0.5, from: 1.1, popT: 0.45 },
    /** «off» (old .spin.off): the glass at 70 % brightness, no sweep or glints */
    off: { tint: "dim7" },
    /** the picture's proportions */
    ratio: { w: 700, h: 261 },
    /** the glass: width and height as shares of the button, top edge share of the height */
    glass: { w: 0.8786, h: 0.6973, top: 0.1456 },
    /** the gold frame with a star at each end (bt_frame; owner's pick 2026-12-16, round 2, variant C): its height as a
     *  share of the button's box (its ends, star and scroll, never stretch); the glass
     *  under it: its inset from each end and its height (shares of the frame's height); the word fits this share of the glass,
     *  on every button (no screen gives its word another room);
     *  `star`: the middle of an end's star, from the end and from the middle line (shares of the frame's height) */
    frame: { h: 0.74, glassX: 0.29, glassH: 0.83, word: 0.84, star: { x: 0.226, y: 0 } },
    /** words that end with a price: its star after them (size, the gap before it) */
    price: { star: 24, gap: 5 },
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
    pressScale: 0.94,
    /** each button starts its loops at a random second up to this */
    phaseSpan: 10,
    /** the glint on a star of the frame (owner 2026-12-16: the popping yellow star «очень плохо сделана»): when the
     *  left and the right one open (shares of the running light's period, from the start of its run: just before it and as it
     *  leaves; design/parts/sheen.ts), for how long, its size (share of the frame's height), turn, colour */
    glint: { at: [-0.09, 0.18], span: 0.1, size: 0.8, turn: 0.5, tint: "gold1" },
    /** below this alpha the glints are hidden */
    minAlpha: 0.01,
    /** the «choice» variant (the deck's ПРОДАТЬ / ОСТАВИТЬ): the thin gold rim as a rounded box, a violet or blue glass, a
     *  medal with an icon on the left, the word on the right, both on the glass's middle line. Shares of the width (x) and height (y). */
    choice: {
      /** owner 2026-12-18: «сделай меньше по высоте» (was 903, the art's own) */
      ratio: { w: 1652, h: 660 },
      /** the glass inside the frame: left, top, width, height */
      glass: { violet: [0.0587, 0.1141, 0.8777, 0.7907], blue: [0.0593, 0.1152, 0.8765, 0.7885] },
      /** the medal: left, width; the icon on it: its width (key / video) */
      medal: { x: 0.085, w: 0.16 },
      icon: { key: 0.14, video: 0.109, star: 0.119 },
      /** the word beside the medal (owner 2026-12-15: the buttons keep the grid's margins, both words one size): centre x,
       *  the width it fits */
      word: { x: 0.095, fit: 0.59,
        /** a button narrower than `bareUnder` has no room for a medal: the word stands in the middle, as wide as `bareFit` */
        bareUnder: 162, bareFit: 0.76 },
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
  /** the tip (ui/pixi/bubble.ts: the chests' one calm line in the capsule) and the deck's hint nest: never wider than
   *  `maxW` (the 390 phone less the grid's half margin each side); the tip's height, the room from its words to the
   *  capsule's end and the room kept under it */
  bubble: {
    maxW: 382,
    tip: { h: 34, padX: 22, below: 10 },
  },
  /** the one back button (ui/pixi/back.ts): the arrow's size and the finger's hit box */
  back: { size: 40, hit: { x: -24, y: -24, w: 48, h: 48 } },
  /** a switch (ui/pixi/toggle.ts): the track and its knob; green when on; the knob goes over in `slide` s */
  toggle: {
    w: 48, h: 28, knob: 20, slide: time.medium1,
    on: { fill: "green8", alpha: 1, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 },
    off: { fill: "ink6", alpha: 0.6, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 },
    knobOn: { fill: "white", alpha: 1 }, knobOff: { fill: "violet4", alpha: 1 },
  },
  ribbon: {
    /** the star's sway: amplitude (rad), speed */
    starSway: 0.16,
    starSwaySpeed: 1.6,
    /** the star turns this much (rad) while it grows in */
    starSpinIn: 3,
    /** the glow behind a star */
    glowAlpha: 0.7,
    /** the band on the 362 x 140 box: left, width, texture size, top pad (px) */
    band: { x: 16, w: 330, texW: 700, texH: 262, pad: 14 },
    /** mesh columns */
    cols: 28,
    /** the tail picture's drawn width */
    tailW: 86,
    /** the title's middle x on the band; widest title (px, its length along the arc: the tilted end letters of a long
     *  title keep off the gold rims) */
    face: { cx: 181, max: 250 },
    // the title's letters are the set's `ribbon` role (design/type-set.ts), the same size on the screen whatever scale the ribbon
    // is drawn at; only a longer word shrinks, to the face's width (the red face is 269 of the band's 330, less at its tilted ends)
    /** the title's height on the band (share of it: the middle of the red face, measured on rb_band 2026-12-14) and the
     *  radius of the circle its letters sit on, a share of the band's width (the red face's middle line fitted on rb_band
     *  2026-12-18: the letters ride the face, so the ends stay in its middle too) */
    titleY: 0.31, arcR: 1.01,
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
    },
  },
} as const;
