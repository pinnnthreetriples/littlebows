// The loading screen «the light comes on» (owner 2026-12-16 «Арка зажигается», 2026-12-18: the loading IS the light): the
// home's own foyer (backdropLook.stage: the curtain and the gold portal, the same two files, the same place on the screen)
// with the theatre's lights off. Every step of the start (lang, gl, pics, home) switches lights on, and when the game is up the
// whole arch and the spotlights flash: three variants of it (`variants`), picked in the demo with `?boot=`. Then the screen
// fades and the home's wheel stands in the same scene: nothing jumps. It lives in the page itself (tools/boot-page.ts →
// index.html), so it is there before the game's script. Every value of its look is here; its CSS is design/boot-css.ts.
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
  bulb: { w: 0.105, lag: 0.12, garlandV: 0.11, garland: [0.72, 1], popS: 0.35, popFrom: 0.3, groups: 3, twinkle: 0.62, twinkleS: 2.6 },
  /** the first variant's spotlights (dark until the game is up): where they hang (u, v), width and height (shares of the picture), the swing (degrees) */
  spot: { color: "gold5", at: [[0.29, 0.2], [0.71, 0.2]], w: 0.34, h: 0.62, tilt: [4, 25], swingS: 5 },
  /** the ruby over the arch: its middle, the flash's size */
  ruby: { u: 0.5, v: 0.172, w: 0.62, star: 0.2, flashS: 0.6 },
  /** glints on the curtain: u, v, size (share of the picture's width), seconds, start */
  glints: [[0.33, 0.36, 0.03, 3.4, 0.2], [0.64, 0.31, 0.036, 4.1, 1.5], [0.42, 0.56, 0.026, 3.1, 2.2], [0.69, 0.5, 0.03, 3.7, 0.9], [0.3, 0.66, 0.024, 4.4, 2.9]],
  /** the curtain's slow breath: how much it widens, seconds */
  curtain: { grow: 1.014, s: 7 },
  /** the variants of the loading light (owner 2026-12-18: «the loading is the light coming on»); `?boot=1|2|3` picks one in the
   *  demo, the bot's page carries only `variant`. 1: the arch's bulbs come on one after another as the steps load; 2: three
   *  spotlights swing in, one by one; 3: the letters of a sign light in turn. Whatever the variant, the arch's whole garland and
   *  the spotlights flash on when the game is up. */
  variant: 3,
  variants: [1, 2, 3],
  /** the end of the first variant: the two spotlights that swung all along are dark until the game is up, then flash (alpha, s) */
  finale: { spotAlpha: 0.7, spotS: 0.3, bulbWaveS: 0.5, bulbS: 0.3 },
  /** the dark of the variants 2 and 3: a veil over the foyer that thins from `from` to `to` (alpha) as the light comes, and opens (s) at the end */
  dim: { from: 0.88, to: 0.4, openS: 0.5, moveS: 0.7 },
  /** the second variant. The stage is a box over the foyer (shares of the picture; `em` below = one hundredth of its width):
   *  three lamps hang at (x, y), each lights when the light is past `at`, swings in from `swing` (degrees) to aim at `aim`; the
   *  beam and the pool of light at its end come on with it; the last light (the middle one) waits for the game. The lamp's art:
   *  its hook and the glass from the hook (hundredths of the stage's width), its turn in the picture, the beam picture's
   *  width and length. */
  spots: {
    box: { u: 0.2, v: 0.27, w: 0.6, h: 0.46 },
    lamps: [{ x: 8, y: -4, at: 0.1, side: 1, swing: -62 }, { x: 92, y: -4, at: 0.46, side: -1, swing: 62 }, { x: 50, y: -9, at: 0.7, side: 1, swing: 0 }],
    aim: [50, 66],
    lamp: { w: 17, hookX: 0.42, hookY: 0.22, ratio: 179 / 110, glass: [1.77, 13], turn: 28 },
    beam: { w: 30, len: 60, reach: 5, alpha: 0.5, longer: 1.3, pop: 0.9, fadeS: 0.5 },
    /** a lamp is dark until it comes on: its picture's alpha; its lit glass at the lens (size, hundredths) */
    off: 0.5, glow: 9,
    /** the swing in (s) and its overshoot curve is named in the css; the beams then sway (degrees, s) */
    swingS: 1.1, sway: [1.6, 3.4],
    /** the pool of light where a beam ends: its size (hundredths), alpha; the hub under the wheel that the last light fills */
    pool: { w: 46, alpha: 0.8, spread: 0.1, breathe: 0.07, breatheS: 2.8 },
    hub: { w: 120, alpha: 1, flareS: 0.7 },
  },
  /** the third variant: «LITTLEBOWS» in bulbs. The sign: its width (share of the picture), where it stands (u, v of its middle), its
   *  plate's padding (letters' units); the letters in rows (a letter is 40 wide, 60 tall in these units, the gap between them and between rows), drawn
   *  as a row of dots (the bulbs) along a line: dot size, step, the halo's size; the first and the last lights; the glow behind it */
  sign: {
    w: 0.68, v: 0.42, gap: 14, rowGap: 24, pad: 18,
    dots: { size: 6.4, step: 9, core: 2.6, halo: 17, blur: 3 },
    from: 0.08, to: 0.8,
    haloAlpha: [0.6, 0.9], haloS: 2.2, off: 0.4, standby: 0.55, standbyS: 1.6, popS: 0.45,
    plate: { radius: 2.6, border: 0.3, alpha: 0.6 },
    aura: { w: 1.9, from: 0.3, alpha: [0.2, 1], moveS: 0.9, flare: 1.35, flareS: 0.6 },
    /** a letter: its line (in a 40 × 60 box) */
    letters: {
      L: "M5 3V57H36", I: "M11 3H29.5M20 12V48.5M11 57H29.5", T: "M2 3H38.5M20 12V57.5", E: "M36 3H5V57H36M5 30H30",
      B: "M5 57V3H22C36 3 36 30 22 30H5M22 30C40 30 40 57 22 57H5", O: "M20 3C42 3 42 57 20 57C-2 57 -2 3 20 3Z",
      W: "M2 3L11 57L20 30L29 57L38 3", S: "M35 9C28 -2 5 0 5 16C5 31 35 28 35 44C35 60 10 62 4 51",
    },
    rows: ["LITTLE", "BOWS"],
  },
  /** a low wide window (wider than `ratio` × its height; the picture is cropped to a band there): the second variant's stage and the
   *  sign are smaller by these shares, around the aim and their middle */
  wide: { ratio: 1.2, stage: 0.55, sign: 0.7 },
  /** the lost connection (the «no connection» screen over the loading scene): the lights go out under this veil (alpha, s), and the
   *  scene steps under the screen (z-index) */
  lost: { veil: 0.82, fadeS: 0.6, z: 10 },
  /** the end: at least this long between the last bulb's signal and the fade (ms), the fade (s), the slide to the home's place */
  end: { holdMs: 450, fadeS: 0.4, slideS: 0.3 },
  /** the two pictures together, 48 px wide: what the first moment shows, blurred (px), until both have come */
  previewBlur: 7,
  preview: "data:image/webp;base64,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",
} as const;
