// Generated light pictures and particle recipes (design system; every value of their look lives here).
// Colour stops are [position 0..1, colour, alpha].

export const fxLook = {
  tex: {
    /** Low/Lite draw the pictures at fewer pixels with the same size on screen */
    quality: { lite: 0.5, low: 0.75 },
    /** soft round glow (hot core of a win, halos) */
    glow: { size: 256, stops: [[0, "gold1", 1], [0.25, "gold4", 0.75], [0.6, "gold7", 0.22], [1, "orange3", 0]] },
    /** home halo behind the wheel */
    halo: { size: 256, stops: [[0, "gold3", 0.75], [0.3, "gold6", 0.38], [0.62, "red2", 0], [1, "red2", 0]] },
    /** the passage of light into the secret room (old room/portal.css .bg and .core); radii = the farthest corner */
    passageBase: { size: 512, stops: [[0, "white", 1], [0.09, "cyan1", 1], [0.24, "cyan2", 1], [0.52, "night1", 1], [1, "night1", 1]] },
    passageEdge: { size: 512, stops: [[0, "night2", 0], [0.22, "night2", 0], [0.78, "night2", 1], [1, "night2", 1]] },
    passageCore: { size: 256, stops: [[0, "white", 1], [0.22, "white", 0.7], [0.68, "cyan1", 0], [1, "cyan1", 0]] },
    haloNight: { size: 256, stops: [[0, "cyan1", 0.85], [0.16, "night1", 0.5], [0.36, "night2", 0.22], [0.56, "night2", 0], [1, "night2", 0]] },
    /** shock / tap ring */
    ring: { size: 256, stops: [[0, "gold3", 0], [0.55, "gold3", 0], [0.62, "gold3", 0.95], [0.8, "gold6", 0.45], [1, "orange3", 0]] },
    /** soft white spot for sector sheens */
    sheen: { size: 128, stops: [[0, "white", 0.95], [0.45, "white", 0.35], [1, "white", 0]] },
    /** dark vignette for tension */
    vignette: { size: 256, stops: [[0, "ink6", 0], [0.48, "ink6", 0], [1, "ink6", 0.9]] },
    /** ray fan: defaults for `on` degrees every `period` degrees; the wedges reach this far past the radius; the fan starts at this angle */
    rays: {
      on: 6, period: 18, size: 512, reach: 1.5, start: -90,
      /** the fade towards the edge: [position, alpha] */
      fade: [[0, 1], [0.1, 1], [1, 0]],
    },
    /** light band swept over buttons */
    band: {
      w: 96, h: 128,
      across: [[0, 0], [0.48, 0.8], [1, 0]],
      along: [[0, 0], [0.2, 1], [0.8, 1], [1, 0]],
    },
    /** rotating beams of the idle wheel */
    beam: {
      w: 128, h: 256,
      stops: [[0, "white", 0], [0.42, "gold1", 0.5], [0.5, "white", 1], [0.58, "gold1", 0.5], [1, "white", 0]],
      along: [[0, 0], [0.18, 1], [0.86, 1], [1, 0]],
    },
    /** a spotlight's cone on the deck's stage (owner 2026-12-15: the beams were flat triangles with a hard edge): `rows`
     *  thin rows, each brightest on the cone's axis and fading out to nothing at its edge; the cone's half width at the
     *  lens and at the far end (shares of the picture's width), its brightness along the way, how sharp the fall to the edge */
    stageBeam: { w: 192, h: 256, rows: 128, top: 0.05, bottom: 0.5, color: "cream1", along: [[0, 0], [0.05, 1], [0.35, 0.6], [0.7, 0.22], [1, 0]], core: 0.12, mid: [0.5, 0.42] },
    /** a mask that lets a picture's foot fade away: solid down to `from` of its height, nothing at the bottom */
    fadeFoot: { w: 4, h: 128, from: 0.55 },
    /** tension beam under the pointer */
    tensionBeam: {
      w: 110, h: 215, topL: 30, topR: 80,
      stops: [[0, "gold1", 1], [0.45, "gold4", 0.5], [1, "gold6", 0]],
      /** soft edges (owner 2026-12-14: it was a hard-edged slab over the crown): the share of the width that fades on
       *  each side, the share of the height that fades in at the top */
      soft: { side: 0.38, top: 0.22 },
    },
    /** the swipe hint's trail (owner 2026-12-14: the white strokes looked cheap): a comet laid along the finger's path,
     *  thin and clear at its tail, a round hot head under the fingertip. `bend` = where the outline reaches full width
     *  (share of the length), `core` = the white core's share of the thickness, `along` = the fade from tail to head */
    swipeTrail: {
      w: 256, h: 64, pad: 12, bend: 0.55, core: 0.5, blur: 14, glow: "orange8", fill: "gold1",
      along: [[0, 0], [0.3, 0.45], [0.75, 1], [1, 1]],
    },
    /** a thin bright bar for falling stars (the first key's night): white head fading to cyan */
    streak: { w: 130, h: 4, midAt: 0.3, midAlpha: 0.7 },
  },
  particles: {
    /** defaults of one particle */
    base: { g: 900, fade: 4, turn: 6.28, spinMin: -6, spinMax: 6, swayHz: 3 },
    sparks: { vMin: 120, vMax: 340, lift: -120, sizeMin: 12, sizeMax: 30, lifeMin: 0.45, lifeMax: 0.75, fade: 3, g: 600 },
    fountain: {
      n: 22, spread: 1.25, vMin: 260, vMax: 740, g: 900,
      coinSizeMin: 26, coinSizeMax: 42, starSizeMin: 18, starSizeMax: 36, lifeMin: 1.5, lifeMax: 2.5,
      flipMin: 6, flipMax: 12, delayMax: 0.12,
    },
    confetti: {
      n: 30, aMin: -1.3, aMax: -0.6, vMin: 500, vMax: 900, margin: 10, yJitter: 80, g: 260, drag: 1.6,
      sizeMin: 40, sizeMax: 62, life: 4.5, fade: 2, flipMin: 8, flipMax: 14, swayMin: 30, swayMax: 70, delayMax: 0.2,
    },
    firework: { n: 18, jitter: 0.3, vMin: 130, vMax: 340, g: 170, drag: 2.3, sizeMin: 14, sizeMax: 26, life: 1.15, fade: 2.5 },
    puff: { vMin: 40, vMax: 160, g: -30, drag: 2.5, sizeMin: 10, sizeMax: 22, life: 0.9, fade: 2 },
    /** a confetti cannon: paper ribbons shot from a point along an angle */
    cannon: {
      spread: 0.2, vMin: 1050, vMax: 1750, g: 560, drag: 1.25, sizeMin: 46, sizeMax: 76, life: 3.2, fade: 1.6,
      flipMin: 8, flipMax: 15, swayMin: 20, swayMax: 60, delayMax: 0.1,
    },
    /** a coloured firework: streaks that point where they fly, glints between them */
    salvo: { vMin: 150, vMax: 390, g: 150, drag: 2.1, sizeMin: 44, sizeMax: 80, life: 1.15, fade: 2.2, jitter: 0.25, glintEvery: 3, glintSize: 28 },
  },
} as const;
