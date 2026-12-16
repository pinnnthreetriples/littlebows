// The loading screen «Арка зажигается» (owner 2026-12-16): the home's own foyer (backdropLook.stage: the curtain and the gold
// portal, the same two files, the same place on the screen) with the theatre's lights off. As the game loads, the light
// rises from the stage up the pillars, the bulbs come on one after another (pillars, arch, garland to its middle), two
// spotlights look for each other, and at the end the ruby over the arch flashes. Then the screen fades and the home's wheel
// flies into the same scene: nothing jumps. It lives in the page itself (tools/boot-page.ts → index.html), so it is there
// before the game's script. Every value of its look is here; its CSS is design/boot-css.ts.
export const bootLook = {
  /** the two pictures' size (art/bg_curtain.jpg, art/bg_portal.png) */
  pic: { w: 922, h: 1652 },
  /** the wheel's middle on the home, as a share of the height (portrait / landscape): where the scene is hung until the game
   *  says it exactly */
  focusY: { portrait: 0.4, landscape: 0.5 },
  /** the light's way, as shares of the loading: where each step of the start stands, what is lit before anything came */
  steps: { start: 0.06, lang: 0.4, gl: 0.48, pics: 0.54, home: 1 },
  /** between two steps it creeps on toward the next: this share of the way at most, with this time constant (s) */
  creep: { share: 0.85, tau: 3.2, everyMs: 120 },
  /** the dark: its colour and depth, the edge's softness and where the edge stands at 0 and at 1 (shares of the picture) */
  shade: { color: "night5", alpha: 0.8, soft: 0.34, from: 1.06, to: -0.02, moveS: 0.7 },
  /** a bulb comes on when the light is this far past it; the garland (above `garlandV`) goes to its middle over this span */
  bulb: { w: 0.105, lag: 0.12, garlandV: 0.11, garland: [0.72, 0.9], popS: 0.35, popFrom: 0.3, groups: 3, twinkle: 0.62, twinkleS: 2.6 },
  /** the spotlights: where they hang (u, v), width and height (shares of the picture), the swing (degrees) */
  spot: { color: "gold5", alpha: 0.3, at: [[0.29, 0.2], [0.71, 0.2]], w: 0.34, h: 0.62, tilt: [4, 25], swingS: 5 },
  /** the ruby over the arch: its middle, the flash's size */
  ruby: { u: 0.5, v: 0.172, w: 0.62, star: 0.2, flashS: 0.6 },
  /** glints on the curtain: u, v, size (share of the picture's width), seconds, start */
  glints: [[0.33, 0.36, 0.03, 3.4, 0.2], [0.64, 0.31, 0.036, 4.1, 1.5], [0.42, 0.56, 0.026, 3.1, 2.2], [0.69, 0.5, 0.03, 3.7, 0.9], [0.3, 0.66, 0.024, 4.4, 2.9]],
  /** the curtain's slow breath: how much it widens, seconds */
  curtain: { grow: 1.014, s: 7 },
  /** the middle of the scene: where the looped act plays (shares of the picture) */
  act: { u: 0.2, v: 0.27, w: 0.6, h: 0.46 },
  /** the end: at least this long between the last bulb's signal and the fade (ms), the fade (s), the slide to the home's place */
  end: { holdMs: 260, fadeS: 0.4, slideS: 0.3 },
  /** the two pictures together, 48 px wide: what the first moment shows, blurred (px), until both have come */
  previewBlur: 7,
  preview: "data:image/webp;base64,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",
} as const;
