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
  /** between two steps it goes on toward the next, with the pictures that have come or by itself with this time constant (s): this
   *  share of the way at most, so the last bulbs wait for the last picture (the way from `pics` ends short of them) */
  creep: { share: 0.7, tau: 3.2, everyMs: 120 },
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
  /** the middle of the scene: where the looped act plays (shares of the picture): two spotlights chase a runaway star */
  act: {
    u: 0.2, v: 0.27, w: 0.6, h: 0.46, inS: 0.5,
    /** the parts' sizes: width and height, shares of the act's (a picture keeps its own height) */
    size: { star: 0.34, starH: 0.235, beam: 0.3, lamp: 0.17, pool: [0.46, 0.07], shadow: [0.24, 0.045], spark: [0.08, 0.0582] },
    /** on the star (shares of its box): the six rubies (x, y, width), the light under it, the glint */
    gems: [[0.501, 0.239, 0.108], [0.218, 0.457, 0.108], [0.783, 0.456, 0.108], [0.308, 0.783, 0.108], [0.694, 0.783, 0.108], [0.501, 0.541, 0.21]],
    gemPulse: { to: 1.12, s: 1.2 }, glow: 1.5, glint: 0.26,
    /** the end: the lamps go out, the star flies into the ruby over the arch (its height over the act, a share of the act's) and melts there */
    exit: { lampsS: 0.22, flyS: 0.4, ruby: -0.213, to: 0.15 },
    /** what src/boot/act.js plays (hundredths of the act's width; seconds; `at`: shares of a beat) */
    play: {
      fps: 24, beat: 1.9, still: 0.4, star: 34, y: 45,
      /** where the star stands and how high it jumps from there; its lean and crouch; the moments of a beat */
      places: [[26, 98], [74, 94], [50, 88]], hops: [40, 54, 34], lean: 9, crouch: 0.28,
      at: { glint: 0.1, lean: 0.14, crouch: 0.3, jump: 0.38, land: 0.62 }, glintU: 0.2,
      /** the lamps: where they hang, how late each follows, the glass from the hook (x, y), the lamp's own turn in its picture, the beam
       *  picture's length at scale 1 and how far past the aim it reaches (hundredths of the act's width; the light itself: parts/spotlight.ts) */
      lamps: [8, 92], lampY: -6, late: [0.2, 0.34], glass: [1.77, 13], lampTurn: 28, beamLen: 60, beamReach: 5,
      sparks: 10, bursts: 7, burstS: 0.55,
      /** a low wide window (wider than `ratio` × its height): the floor is nearer, everything is a little smaller */
      low: { ratio: 1.2, flat: 0.52, y: 18.5, size: 0.85 },
      /** the star's body (shares of a beat; sizes as shares of its own): it leans back over `leanIn` and straightens in
       *  `leanOut` before the crouch; crouching it widens by `widen` of the squash and keeps `turnK` of the lean, as at the
       *  take-off; in the air it stretches (`stretch`: taller, narrower); landed it rings out (`squash`: lower, wider; `damp`,
       *  `freq`); a crouch takes it down by `sink` (hundredths at full squash) */
      body: { leanIn: 0.1, leanOut: 0.03, widen: 0.7, turnK: 0.5, stretch: [0.25, 0.12], squash: [0.3, 0.2], damp: 9, freq: 22, sink: 13 },
      /** a lamp lights the star fully within `near` hundredths; the pool and the shadow lie `floorDy` under its feet */
      near: 15, floorDy: 12,
      /** the shadow: smaller by `shrink` and fainter by `fade` in the air, from `alpha` */
      shadow: { shrink: 0.35, alpha: 0.55, fade: 0.25 },
      /** the sparks behind it in the air: `step` s apart, each smaller by `shrink`, `jitter` and `drop` hundredths apart */
      trail: { step: 0.03, shrink: 0.06, jitter: 2, drop: 0.3 },
      /** the sparks of a landing: a fan of `arc` degrees from `from`, size `size[0]` × life + `size[1]`; they fly `reach`
       *  hundredths (x, y) from `dy` over the floor and fall `fall` */
      burst: { arc: 156, from: -168, size: [1.7, 0.2], reach: [28, 36], dy: 11, fall: 60 },
      /** the glint over the star: its way over the star's box (x, y: from, by; shares of its size), its turn (degrees), its
       *  size (from, by) */
      glintPath: { x: [0.15, 0.7], y: [0.17, 0.55], turn: 90, size: [0.7, 1.5] },
      /** the glow behind the star: alpha from, by the lamps' light */
      glow: [0.1, 0.5],
    },
  },
  /** the end: at least this long between the last bulb's signal and the fade (ms), the fade (s), the slide to the home's place */
  end: { holdMs: 260, fadeS: 0.4, slideS: 0.3 },
  /** the two pictures together, 48 px wide: what the first moment shows, blurred (px), until both have come */
  previewBlur: 7,
  preview: "data:image/webp;base64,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",
} as const;
