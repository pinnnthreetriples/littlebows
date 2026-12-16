// The backdrop of the day screens (ui/pixi/backdrop.ts): the night garden. Layers, back to front: the far garden (sky, dark bushes,
// far lights, a glossy path), the soft glow round the wheel, the foliage frame along both edges and the top, the hanging lanterns
// (sprites that sway and flicker, hung on the frame's leaves) and a few fireflies. Cold only: indigo, violet, turquoise and pink-lilac (no gold, red, yellow).
// Every value of its look lives here.
export const backdropLook = {
  /** the screen size before the first resize */
  size: { w: 390, h: 844 },
  /** where the focus (the wheel's middle) lands on the screen by default (fraction of the height) */
  focusY: 0.3,
  far: {
    /** the picture's calm middle sits at this fraction of its height: the focus point lands on the wheel */
    anchorY: 0.4, below: 0.6,
    /** the picture is drawn this much bigger than the cover (room for the drift, the camera and the scroll) */
    overscan: 1.06,
    /** drift: px of sway, seconds per sway (a loop of the clock) */
    swayX: 8, swayPeriod: 46,
    /** parallax: the camera's growth (0..1 of the camera), px moved per scrolled px */
    camGrow: 0.04, scrollK: 0.04,
  },
  /** the soft round glow behind the wheel's rim (added; a white glow picture tinted) */
  halo: {
    color: "violet9", alpha: 0.2,
    /** the glow's width as a share of the screen's width, and its slow breathing (alpha share, seconds) */
    width: 1.5, breath: 0.12, breathPeriod: 9,
    camGrow: 0.1,
  },
  /** the foliage frame at both edges, full height from the top of the screen */
  side: {
    /** how much of the strip shows (share of the screen width); the rest of the strip hangs off the edge */
    inset: 0.12,
    /** the leaves' share of the strip's width (the lowest flowers reach further) */
    colShare: 0.5,
    /** the strip hangs this share of the screen below its bottom, so the scroll never shows its end */
    bleed: 0.04,
    /** on a wide screen the strip may grow this many times past the screen's height, no more */
    growMax: 1.5,
    camGrow: 0.08, scrollK: 0.12,
  },
  /**
   * The hanging lanterns. Each sits on its side's strip (u: from the strip's outer edge, v: from its top, both as shares of the
   * strip's picture; the point is where the cord starts, behind the leaves), `size` is the lantern's height as a share of the strip's
   * height. `art` picks the picture (t = turquoise, p = pink-lilac; 1 large, 2 medium, 3 small), `phase` shifts its sway and flicker.
   * Nothing hangs in the top 11 % of the screen: the header (profile, currency) stays clean.
   */
  lanterns: [
    { side: "l", art: "bg_lan_t1", u: 0.3, v: 0.135, size: 0.1, phase: 0.1 },
    { side: "l", art: "bg_lan_p3", u: 0.42, v: 0.235, size: 0.05, phase: 0.55 },
    { side: "l", art: "bg_lan_p2", u: 0.3, v: 0.645, size: 0.055, phase: 0.8 },
    { side: "r", art: "bg_lan_p1", u: 0.3, v: 0.13, size: 0.1, phase: 0.35 },
    { side: "r", art: "bg_lan_t3", u: 0.27, v: 0.275, size: 0.052, phase: 0.9 },
  ],
  lantern: {
    /** where the lit body's middle is, as a share of the sprite's height from the cord's top (the glow sits there) */
    bodyY: 0.64,
    /** a lantern whose cord would start above this (px from the top of the screen) is left out: the header stays clean */
    headerY: 100,
    /** sway: degrees and seconds per sway (each lantern's own period is `period` times a 0.85..1.15 share from its phase) */
    swayDeg: 4, period: 6.5, periodSpread: 0.3,
    /** the glow: its width as a share of the lantern's width, alpha, the flicker's swing (alpha share) and seconds per flicker */
    glow: { width: 2.6, alpha: 0.55, tealColor: "teal1", lilacColor: "lilac1", flicker: 0.28, flickerPeriod: 2.3,
      /** the flicker is two waves multiplied: the second is this many times faster; each lantern's phase is spread by this factor */
      fastK: 2.7, phaseSpread: 3.7 },
    camGrow: 0.1, scrollK: 0.12,
  },
  /** fireflies: a few soft dots on slow loops (only on the high and ultra quality, never with reduced motion) */
  fireflies: [
    { x: 0.1, y: 0.36, rx: 18, ry: 26, period: 11, size: 15, color: "teal1", phase: 0.1 },
    { x: 0.9, y: 0.24, rx: 22, ry: 20, period: 13, size: 13, color: "lilac1", phase: 0.45 },
    { x: 0.14, y: 0.64, rx: 20, ry: 24, period: 9.5, size: 14, color: "lilac1", phase: 0.7 },
  ],
  /** the second, faster wobble of the up-and-down swing (times the loop's speed, and its offset) */
  firefly: { alpha: 0.85, twinkle: 0.6, twinklePeriod: 3.1, wobbleK: 1.7, wobbleShift: 1 },
} as const;
