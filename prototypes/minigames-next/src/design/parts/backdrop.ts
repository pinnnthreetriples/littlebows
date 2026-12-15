// The backdrop of the day screens (ui/pixi/backdrop.ts): three layers (far sunset sky, mid stage with curtains and podium,
// near glow of bokeh and sparks), a slow fan of rays and floating glints. Every value of its look lives here.
export const backdropLook = {
  /** the slow fan of rays */
  raysAlpha: 0.3,
  /** the screen size before the first resize */
  size: { w: 390, h: 844 },
  dustCount: 7,
  /** where the focus lands on the screen by default, and where the ray fan is centred (fractions of the height) */
  focusY: 0.3, raysY: 0.4,
  /** alpha of the ray picture's wedges, seconds per full turn */
  raysTex: 0.15, raysTurn: 80,
  far: {
    /** the sun of the picture sits at this fraction of its height: the focus point lands on the wheel */
    anchorY: 0.4, below: 0.6,
    /** the picture is drawn this much bigger than the cover (room for the drift, the camera and the scroll) */
    overscan: 1.14,
    /** drift: px of sway, seconds per sway (a loop of the clock) */
    swayX: 12, swayPeriod: 46,
    /** parallax: the camera's growth (0..1 of the camera), px moved per scrolled px */
    camGrow: 0.05, scrollK: 0.04,
  },
  mid: {
    /** the stage hangs below the screen's bottom by this share of its own height (the scroll never shows its edge) */
    bleed: 0.08,
    /** parallax: the camera's growth, px moved per scrolled px */
    camGrow: 0.1, scrollK: 0.18,
    /** the most the scroll can move it (px): the bleed */
    scrollMax: 120,
    alpha: 1,
  },
  near: {
    alpha: 0.5,
    overscan: 1.1,
    swayX: 8, swayY: 10, swayPeriodX: 23, swayPeriodY: 31,
    camGrow: 0.2, scrollK: 0.4,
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
