// The backdrop of the day screens (ui/pixi/backdrop.ts): the midnight-blue big top (owner 2026-12-16, round 6: the circus
// tent in midnight navy and ivory with gold, under indigo-violet plates; the emerald one before it was not his pick). Layers, back to front: the far tent (striped walls, a
// spotlight, the railing with its lamps, the shiny ring floor), the soft gold glow round the wheel, the wheel's shadow, the
// frame (the two striped poles, the top valance with its bulbs and bunting, the ring's front band; a keyed PNG of the same
// size as the far picture, laid on it), the bulbs' glows and a few gold motes in the spotlight. Glossy cast-toy look,
// the game's own gold and rubies. Every value of its look lives here.
export const backdropLook = {
  /** the screen size before the first resize */
  size: { w: 390, h: 844 },
  /** where the focus (the wheel's middle) lands on the screen by default (fraction of the height) */
  focusY: 0.3,
  far: {
    /** the picture's calm middle (the spotlight) sits at this fraction of its height: the focus point lands on the wheel */
    anchorY: 0.4, below: 0.6,
    /** the picture is drawn this much bigger than the cover (room for the drift, the camera and the scroll) */
    overscan: 1.06,
    /** drift: px of sway, seconds per sway (a loop of the clock); the frame does not sway, so the tent breathes behind it */
    swayX: 6, swayPeriod: 46,
    /** parallax: the camera's growth (0..1 of the camera), px moved per scrolled px */
    camGrow: 0.04, scrollK: 0.04,
  },
  /** the frame: the same picture size as the far one, laid on it, nearer (grows and scrolls more) */
  frame: { camGrow: 0.09, scrollK: 0.1 },
  /** the soft round glow behind the wheel's rim (added; a white glow picture tinted gold) */
  halo: {
    color: "gold7", alpha: 0.26,
    /** the glow's width as a share of the screen's width, and its slow breathing (alpha share, seconds) */
    width: 1.35, breath: 0.18, breathPeriod: 7,
    camGrow: 0.1,
  },
  /** the wheel's shadow on the tent: the glow picture tinted dark, under the rim, gone as the camera moves in */
  shadow: {
    color: "ink6", alpha: 0.5,
    /** the rim's half-width at the home's scale 1 (the hero box's 386 px), the shadow's size and drop below the focus
     *  (shares of it; the focus is the wheel's middle lifted by home's comp.bdLift, 0.21 of the rim, so 0.35 = 0.14 below the middle) */
    rimAt1: 193, size: 2.5, drop: 0.35,
  },
  /**
   * The bulbs that light up: their glows sit on the picture they belong to (`on`: frame or far), at (u, v) shares of
   * its width and height (measured on the pictures), each twinkling on its own phase.
   */
  bulbs: [
    { on: "frame", u: 0.038, v: 0.1, phase: 0.1 }, { on: "frame", u: 0.118, v: 0.1, phase: 0.6 },
    { on: "frame", u: 0.2, v: 0.096, phase: 0.3 }, { on: "frame", u: 0.284, v: 0.082, phase: 0.85 },
    { on: "frame", u: 0.713, v: 0.082, phase: 0.45 }, { on: "frame", u: 0.798, v: 0.096, phase: 0.05 },
    { on: "frame", u: 0.879, v: 0.1, phase: 0.7 }, { on: "frame", u: 0.96, v: 0.1, phase: 0.25 },
    { on: "far", u: 0.037, v: 0.594, phase: 0.4 }, { on: "far", u: 0.22, v: 0.594, phase: 0.9 },
    { on: "far", u: 0.5, v: 0.602, phase: 0.15 }, { on: "far", u: 0.777, v: 0.594, phase: 0.65 },
    { on: "far", u: 0.962, v: 0.594, phase: 0.35 },
  ],
  bulb: {
    /** the glow's width as a share of the picture's width, its colour and alpha */
    width: 0.09, color: "gold6", alpha: 0.6,
    /** the twinkle: alpha share, seconds per twinkle, a second wave this many times faster, the phases spread by this */
    twinkle: 0.45, period: 2.4, fastK: 2.3, phaseSpread: 3.1,
  },
  /** gold motes drifting in the spotlight (only on the high and ultra quality, never with reduced motion) */
  fireflies: [
    { x: 0.16, y: 0.34, rx: 18, ry: 26, period: 11, size: 12, color: "gold5", phase: 0.1 },
    { x: 0.86, y: 0.26, rx: 22, ry: 20, period: 13, size: 10, color: "gold6", phase: 0.45 },
    { x: 0.12, y: 0.62, rx: 20, ry: 24, period: 9.5, size: 11, color: "gold5", phase: 0.7 },
  ],
  /** the second, faster wobble of the up-and-down swing (times the loop's speed, and its offset) */
  firefly: { alpha: 0.8, twinkle: 0.6, twinklePeriod: 3.1, wobbleK: 1.7, wobbleShift: 1 },
} as const;
