// The first-visit tutorial (ui/intro): the dim with a lit window, the welcome window, the hint card and the stars over the
// welcome. Every value of its look and motion lives here; the code in ui/intro only reads it.
import { cta, ease, time } from "../tokens";

export const introLook = {
  /** seconds after the home's entrance before the tutorial opens */
  openDelay: 2.2,
  /** the space between the words of the texts, a share of the letters' size */
  words: {
    space: 0.3,
    /** the extra space between two paragraphs (a share of the line); a list's number and the gap after it (share of the size) */
    para: 0.35, numGap: 0.35,
    /** a link's line: how far under the line's middle (share of the size), how thick (px), its colour */
    link: { below: 0.62, thick: 1.5, color: "gold5" },
  },
  /** the dim over the home: its colour, how dark, how long it takes to come */
  dim: { color: "ink6", alpha: 0.82, fade: time.medium3 },
  /** the lit window cut out of the dim: its room around the object (px on the screen), the corner, the rim */
  window: {
    pad: 12, padWheel: 10, padNight: 10, radius: 26,
    /** the rim: a soft wide stroke under a crisp one, the pulse of the soft one */
    rim: { color: "gold5", w: 3, glowColor: "gold3", glowW: 12, glowAlpha: 0.38, pulse: 0.22, pulsePeriod: time.loop3 },
    /** the window opens from this share of its size (the iris) */
    from: 0.55, open: time.long3, openEase: ease.outStrong,
  },
  /** the hint card beside the lit window: the welcome of a step */
  card: {
    maxW: 320, minScale: 0.86,
    /** how near the screen's top and bottom a card may come */
    edge: 8,
    padX: 20, padTop: 24, padBottom: 14, border: 20,
    /** words → button, button → bottom edge */
    gap: 8,
    /** a card that does not fit its room even at the smallest scale (a short window) is laid out tighter: the same, with less air */
    tight: { padX: 12, padTop: 16, padBottom: 10, gap: 4 },
    /** no room beside the window even tight and at the smallest scale (the wheel fills the first screen): the card stands over the
     *  dimmed part and, if it must, over the lit window where it hides least, never over the `keep` boxes (the ticket, the night's peek).
     *  `step` the px between the heights it tries (top first); `keep` how much worse a px² over a kept box is than over the rest */
    over: { step: 4, keep: 1000 },
    /** its button (the lamp button's «main» size, the same everywhere) */
    button: { w: 200 },
    /** the tail pointing at the window: width, height, colour, how far it starts inside the card's rim */
    tail: { w: 22, h: 12, color: "gold6", up: 4, margin: 40 },
    /** the space between the window and the card */
    away: 10,
    /** a card fits the room beside the window when this much of a margin is left (share of the screen's margin) */
    fit: 1,
    in: { rise: 14, duration: time.long2, ease: ease.pop },
    out: { duration: time.medium1, ease: ease.in },
  },
  /** the welcome: its composition at scale 1 and the window it is laid in */
  welcome: {
    w: 340, panelW: 316,
    /** side by side (two columns) when the window is this much wider than tall */
    wide: 1.15, colW: 330, colGap: 20,
    padX: 22, padTop: 20, padB: 18,
    stars: { h: 92, overlap: 20 },
    ribbon: { k: 1, panelDrop: 70, below: 8 },
    big: { line: 22, gap: 8 },
    body: { gap: 12 },
    button: cta.main,
    /** at the smallest scale the words (the set's 14) are still the game's smallest readable size */
    minScale: 0.86,
    /** a main word (the greeting, the big line, the buttons) is never under this on the screen; passes of the ribbon's fit */
    mainPx: 16.5, fitPasses: 3,
    in: { from: 0.86, to: 1, duration: time.long3, ease: ease.pop, delay: time.short4 },
  },
  /** the stars over the welcome: each is one of the game's own star pictures, sways, breathes and twinkles. x, y from the
   *  middle of the cluster's bottom edge (px); `size` the picture's width (never over its art's `max`); `sway` degrees
   *  and its period; `breathe` share of the size; `glint` how far the picture twinkles (0 = never) */
  stars: {
    items: [
      { art: "rb_star", x: 0, y: -62, size: 104, turn: 0, sway: 5, period: 3.4, breathe: 0.06, phase: 0 },
      { art: "rb_star", x: -92, y: -34, size: 70, turn: -16, sway: 7, period: 2.9, breathe: 0.07, phase: 1.1 },
      { art: "tk_star", x: 92, y: -32, size: 50, turn: 15, sway: 8, period: 3.1, breathe: 0.08, phase: 2.2 },
      { art: "fx_star", x: -138, y: -10, size: 46, turn: -22, sway: 9, period: 2.6, breathe: 0.09, phase: 0.6 },
      { art: "tk_star", x: 136, y: -8, size: 38, turn: 20, sway: 9, period: 2.8, breathe: 0.09, phase: 1.7 },
    ],
    /** the glints and sparkles between them: picture, place, size, period, the share of the period they are lit, phase */
    glints: [
      { art: "fx_glint", x: -40, y: -98, size: 46, period: 2.4, lit: 0.45, phase: 0 },
      { art: "pc_spark", x: 50, y: -92, size: 34, period: 2.9, lit: 0.5, phase: 0.8 },
      { art: "fx_glint", x: 122, y: -66, size: 38, period: 2.2, lit: 0.4, phase: 1.5 },
      { art: "pc_spark", x: -122, y: -64, size: 32, period: 3.1, lit: 0.5, phase: 2.1 },
      { art: "fx_glint", x: 0, y: -4, size: 40, period: 2.7, lit: 0.4, phase: 0.4 },
      { art: "pc_spark", x: -70, y: -4, size: 26, period: 2.5, lit: 0.5, phase: 1.3 },
      { art: "fx_glint", x: 70, y: -2, size: 30, period: 3.3, lit: 0.45, phase: 2.5 },
    ],
    /** the glints turn this share of a full turn over their period */
    glintTurn: 0.25,
    /** the soft glow behind the biggest star: size and alpha, the swell */
    glow: { size: 190, alpha: 0.75, swell: 0.12 },
    /** a burst of sparks over the biggest star every `every` s: how many, how strong */
    burst: { every: 2.6, n: 7, power: 0.7, y: -62 },
    /** the stars come in: how long, the stagger between them, from what share of their size */
    in: { duration: time.long3, step: 0.08, from: 0.2, ease: ease.popStrong },
  },
  /** a step's change: the old card goes, the new one comes */
  step: { gap: time.short3 },
} as const;
