// The backdrop of the day screens (ui/pixi/backdrop.ts). On the home: the foyer before the closed curtain (owner 2026-12-16,
// «7» of docs/review/look3/06-home-bg: the curtain, the gold portal with its bulb pillars and the starred stage, two
// spotlights). When the camera moves in on the wheel the curtain parts, the portal passes by, and behind it is the
// midnight-blue big top (owner 2026-12-16, round 6: the circus tent in midnight navy and ivory with gold; he likes it only
// for the spin). The big top's layers, back to front: the far tent (striped walls, a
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
  /**
   * The home's foyer. Its two pictures are of one size: the closed curtain (split in two halves that part) and the keyed
   * portal laid on it. Placed like the far tent (cover × overscan, the opening's middle on the wheel).
   */
  stage: {
    anchorY: 0.42, below: 0.58, overscan: 1.04,
    /** where the arch ends with its two rubies (share of the picture's height): beside a panel it stays over the window's top,
     *  or the avatar and the wallet lie on the rubies */
    arch: 0.285,
    scrollK: 0.06,
    /** the curtain: the camera's share (0..1) over which it parts, each half's travel as a share of its own width, its growth.
     *  The wheel's mode stands at homeLook.camera.lunge.parallax.game (0.35), only the spin goes on to 1: the curtain is fully
     *  open and the portal gone before that */
    open: [0.02, 0.33], travel: 1.04, camGrow: 0.06,
    /** the portal passes by the camera: its growth over the camera and the camera's share by which it has faded out */
    portalGrow: 1.9, portalGone: 0.3,
    /** the curtain's slow breath: px its halves' far sides go out and back (they always meet in the middle), seconds */
    swayX: 3, swayPeriod: 9,
  },
  /** two spotlights from under the portal's arch: the glow picture stretched down, swinging slowly, gone as the curtain parts */
  spots: {
    color: "gold5", alpha: 0.24,
    /** where they hang on the portal (u, v), their width and height as shares of the portal picture's width, never more
     *  than `capH` of the screen's height (a wide window draws the portal big) */
    at: [[0.29, 0.2], [0.71, 0.2]], w: 0.3, h: 0.9, capH: 0.7,
    /** the light hangs from this point of the glow picture (share of its height) */
    hang: 0.08,
    /** tilt toward the middle and the swing (radians), seconds per swing */
    tilt: 0.32, swing: 0.1, period: 8,
  },
  /**
   * The portal's bulbs: the arch's row and the two pillars, the pillars' lights running upward (their phases step along).
   */
  portalBulbs: [
    { on: "portal", u: 0.042, v: 0.099, phase: 0.1 }, { on: "portal", u: 0.117, v: 0.102, phase: 0.6 }, { on: "portal", u: 0.2, v: 0.1, phase: 0.3 }, { on: "portal", u: 0.282, v: 0.09, phase: 0.85 }, { on: "portal", u: 0.362, v: 0.074, phase: 0.45 }, { on: "portal", u: 0.438, v: 0.059, phase: 0.05 }, { on: "portal", u: 0.572, v: 0.059, phase: 0.7 }, { on: "portal", u: 0.64, v: 0.074, phase: 0.25 }, { on: "portal", u: 0.704, v: 0.088, phase: 0.55 }, { on: "portal", u: 0.791, v: 0.1, phase: 0.15 }, { on: "portal", u: 0.874, v: 0.103, phase: 0.9 }, { on: "portal", u: 0.953, v: 0.1, phase: 0.35 }, { on: "portal", u: 0.192, v: 0.166, phase: 0.4 }, { on: "portal", u: 0.803, v: 0.168, phase: 0.8 }, { on: "portal", u: 0.296, v: 0.2, phase: 0.2 }, { on: "portal", u: 0.703, v: 0.2, phase: 0.65 },
    { on: "portal", u: 0.104, v: 0.34, phase: 0.0 }, { on: "portal", u: 0.104, v: 0.368, phase: 0.083 }, { on: "portal", u: 0.104, v: 0.412, phase: 0.166 }, { on: "portal", u: 0.104, v: 0.456, phase: 0.249 }, { on: "portal", u: 0.104, v: 0.489, phase: 0.332 }, { on: "portal", u: 0.104, v: 0.527, phase: 0.415 }, { on: "portal", u: 0.104, v: 0.572, phase: 0.498 }, { on: "portal", u: 0.104, v: 0.625, phase: 0.581 },
    { on: "portal", u: 0.894, v: 0.34, phase: 0.0 }, { on: "portal", u: 0.894, v: 0.368, phase: 0.083 }, { on: "portal", u: 0.894, v: 0.412, phase: 0.166 }, { on: "portal", u: 0.894, v: 0.456, phase: 0.249 }, { on: "portal", u: 0.894, v: 0.489, phase: 0.332 }, { on: "portal", u: 0.894, v: 0.527, phase: 0.415 }, { on: "portal", u: 0.894, v: 0.572, phase: 0.498 }, { on: "portal", u: 0.894, v: 0.625, phase: 0.581 },
    { on: "portal", u: 0.013, v: 0.361, phase: 0.04 }, { on: "portal", u: 0.013, v: 0.402, phase: 0.123 }, { on: "portal", u: 0.013, v: 0.432, phase: 0.206 }, { on: "portal", u: 0.013, v: 0.462, phase: 0.289 }, { on: "portal", u: 0.013, v: 0.488, phase: 0.372 }, { on: "portal", u: 0.013, v: 0.522, phase: 0.455 }, { on: "portal", u: 0.013, v: 0.546, phase: 0.538 }, { on: "portal", u: 0.013, v: 0.577, phase: 0.621 }, { on: "portal", u: 0.013, v: 0.607, phase: 0.704 }, { on: "portal", u: 0.013, v: 0.642, phase: 0.787 },
    { on: "portal", u: 0.984, v: 0.361, phase: 0.04 }, { on: "portal", u: 0.984, v: 0.402, phase: 0.123 }, { on: "portal", u: 0.984, v: 0.432, phase: 0.206 }, { on: "portal", u: 0.984, v: 0.462, phase: 0.289 }, { on: "portal", u: 0.984, v: 0.488, phase: 0.372 }, { on: "portal", u: 0.984, v: 0.522, phase: 0.455 }, { on: "portal", u: 0.984, v: 0.546, phase: 0.538 }, { on: "portal", u: 0.984, v: 0.577, phase: 0.621 }, { on: "portal", u: 0.984, v: 0.607, phase: 0.704 }, { on: "portal", u: 0.984, v: 0.642, phase: 0.787 },
  ],
  /** gold motes drifting in the spotlight */
  fireflies: [
    { x: 0.16, y: 0.34, rx: 18, ry: 26, period: 11, size: 12, color: "gold5", phase: 0.1 },
    { x: 0.86, y: 0.26, rx: 22, ry: 20, period: 13, size: 10, color: "gold6", phase: 0.45 },
    { x: 0.12, y: 0.62, rx: 20, ry: 24, period: 9.5, size: 11, color: "gold5", phase: 0.7 },
  ],
  /** the second, faster wobble of the up-and-down swing (times the loop's speed, and its offset) */
  firefly: { alpha: 0.8, twinkle: 0.6, twinklePeriod: 3.1, wobbleK: 1.7, wobbleShift: 1 },
} as const;
