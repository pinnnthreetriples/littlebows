// The backdrop of the day screens (ui/pixi/backdrop.ts): three layers (far treasury hall under its dome, the side
// columns with curtains and chests, the near glow of bokeh, sparks and coins), a slow fan of rays and floating glints. Every value of its look lives here.
export const backdropLook = {
  /** the slow fan of rays: off by default (the hall has its own light); a scene may switch it on with `rays.renderable` */
  raysOn: false,
  raysAlpha: 0.3,
  /** the screen size before the first resize */
  size: { w: 390, h: 844 },
  dustCount: 7,
  /** where the focus lands on the screen by default, and where the ray fan is centred (fractions of the height) */
  focusY: 0.3, raysY: 0.4,
  /** alpha of the ray picture's wedges, seconds per full turn */
  raysTex: 0.15, raysTurn: 80,
  far: {
    /** the hall's open centre sits at this fraction of the picture's height: the focus point lands on the wheel */
    anchorY: 0.4, below: 0.6,
    /** the picture is drawn this much bigger than the cover (room for the drift, the camera and the scroll) */
    overscan: 1.06,
    /** drift: px of sway, seconds per sway (a loop of the clock) */
    swayX: 8, swayPeriod: 46,
    /** parallax: the camera's growth (0..1 of the camera), px moved per scrolled px */
    camGrow: 0.04, scrollK: 0.04,
  },
  /** the columns with their curtains and chests at both edges, full height from the top of the screen */
  side: {
    /** how much of the column shows (share of the screen width); the rest of the strip hangs off the edge */
    inset: 0.12,
    /** the column's share of the strip's width (the chest and coins at its foot reach further) */
    colShare: 0.5,
    /** the strip hangs this share of the screen below its bottom, so the scroll never shows its end */
    bleed: 0.04,
    /** on a wide screen the strip may grow this many times past the screen's height, no more (the chests would cover the wheel) */
    growMax: 1.5,
    camGrow: 0.08, scrollK: 0.12,
  },
  /** bokeh, sparks and drifting coins at both edges (add blend; hidden on the lite quality) */
  near: {
    alpha: 0.85,
    overscan: 1.08,
    swayY: 9, swayPeriod: 27,
    /** twinkle: alpha swing and seconds per swing */
    twinkle: 0.18, twinklePeriod: 5.3,
    camGrow: 0.14, scrollK: 0.3,
  },
  /** floating glints: one cycle is `period` s; in (grow) until inEnd, hold until holdEnd, then fade over outSpan */
  dust: {
    period: 3.4, offSpan: 3, seedStep: 31,
    sizeMin: 8, sizeSpan: 12,
    /** noise seeds that pick x, y and the rise */
    seedX: 0.5, seedY: 0.7, seedRise: 0.9,
    yMin: 0.2, ySpan: 0.75,
    inEnd: 0.6, holdEnd: 1.8, outSpan: 0.8,
    alpha: 0.8, scaleFrom: 0.3, scaleGrow: 0.7, scaleShrink: 0.8,
    riseMin: 40, riseSpan: 40,
    /** below this alpha a glint is hidden */
    minAlpha: 0.01,
  },
} as const;
