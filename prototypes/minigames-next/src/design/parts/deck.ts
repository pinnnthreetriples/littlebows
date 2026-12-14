// The deck on its carnival stage (owner's approved mock-up «Карнавальная сцена», 2026-12-14): the video card, the stage
// around it, the counter plaque, the key counter, the hint bubble, the two choice buttons, the sell burst, the keep
// envelope, and the two small openings (one video: the clapper; two to four: the mini fan). Design system: every value of
// their look lives here. Positions are CSS px of the 390 × 844 mock-up: x from the middle of the screen, y from the top
// (`bottom` = from the bottom), the card zone from the card's centre; the zone scales down on short screens.

export const deckLook = {
  card: {
    /** the card box (px), seconds of random breathing phase */
    size: { w: 270, h: 282 }, phaseSpan: 6,
    frameRadius: 29,
    halo: { k: 1.3, alpha: 0.3 },
    /** the colour wash that grows with the drag: violet for sell, blue for keep (old mock-up .tint) */
    tint: { k: 1.1, alpha: 0.45, sell: "violet5", keep: "blue5" },
    /** the tags in the top corners that grow with the drag: «+1» with a key (sell: the card goes left, the tag is in its right corner), «В ЧАТ» with a video (keep: the left corner) — the corner that stays on the screen */
    tag: { h: 40, inset: 16, y: 16, icon: 26, size: 17, sw: 3, depth: 2, padL: 9, padR: 14, gap: 5, rot: 10, fit: 110 },
    clapper: { y: -16, bob: 2.2, turn: 6.2832, period: 3.2, scale: 1.12, loop: 6 },
  },
  geo: {
    /** the facing card's width at full size (the card art is drawn at card.size.w) */
    cardW: 230,
    /** the card and the podium fit between these: below the plaque, above the hint bubble (from the bottom) */
    zoneTop: 186, zoneBottom: 240,
    /** at full size the card's centre stands this far above the zone's bottom; the stack rises this far above it */
    below: 162.5, above: 146.5,
    /** the zone never shrinks the card below this */
    minS: 0.6,
    /** the stack: each deeper card steps right and up, turns a little, shrinks; deeper than `max` they hide */
    slot: { dx: 7, dy: 9, rot: 4, scale: 0.035, max: 3 },
  },
  stage: {
    /** the warm light behind the card (from the card's centre) */
    glow: { dy: 18, w: 710, h: 560, alpha: 0.55, tint: "orange4" },
    /** the arch: its left half from the middle leftwards (the right half mirrored), top y */
    arch: { w: 205, y: 8 },
    crown: { w: 85, y: -6 },
    /** the curtains: left edge x (the right one mirrored), top y */
    curtain: { w: 110, x: -213, y: 14 },
    /** the spotlights: left edge x (mirrored on the right), top y; the lens the beam starts at (share of the picture) */
    spot: { w: 70, x: -169, y: 112, lens: { x: 0.77, y: 0.49 } },
    /** the light beams from the spots: size, alpha, angle (degrees, towards the middle), sway and its periods (s) */
    beam: { w: 330, h: 470, alpha: 0.6, rot: 21, sway: 4, periodL: 3.2, periodR: 2.7 },
    /** the plaque on two chains with the counter «1 / 5» */
    chain: { w: 11, dx: 32, y: 72 },
    plaque: { w: 130, h: 46, y: 132, text: 20, sw: 3, depth: 2, fit: 110, bump: 1.18 },
    /** the podium under the card (its centre below the card's centre) and the light on it */
    podium: { w: 350, dy: 118.5 },
    podGlow: { dy: 103.5, w: 300, h: 90, alpha: 0.7, low: 0.6, period: 1.4 },
    /** the bulbs in the sockets of the arch and the podium: size = socket × k (at least min), lit size × onK; the
     *  chase: a bulb flares for `flare` s, one after another `step` s apart, around every `period` s; `idle` = its rest */
    bulbs: { k: 1.25, min: 9, onK: 2.2, idle: 0.35, flare: 0.24, arch: { period: 1.6, step: 0.09 }, podium: { period: 1.4, step: 0.1 } },
    /** the bulb sockets, measured on the pictures: [x, y, size] as shares of the picture's width/height/width */
    sockets: {
      arch: [[0.08, 0.8665, 0.0286], [0.1929, 0.6914, 0.0286], [0.33, 0.5668, 0.0286], [0.48, 0.4926, 0.0286], [0.6329, 0.4451, 0.0286], [0.79, 0.4155, 0.0286], [0.95, 0.4125, 0.0286]],
      podium: [[0.0429, 0.7016, 0.0243], [0.1057, 0.7016, 0.0243], [0.1786, 0.7016, 0.0243], [0.2571, 0.7016, 0.0243], [0.3357, 0.7016, 0.0243], [0.4157, 0.7016, 0.0243], [0.4986, 0.7016, 0.0243], [0.58, 0.7016, 0.0243], [0.6629, 0.7016, 0.0243], [0.7429, 0.7016, 0.0243], [0.8214, 0.7016, 0.0243], [0.8929, 0.7016, 0.0243], [0.9557, 0.7016, 0.0243]],
    },
    /** the stage comes in: curtains slide in from the sides, the arch drops */
    show: { curtainDx: 60, archDy: 40 },
  },
  layout: {
    /** the key counter: left edge x, top y, size; the key and the number in it */
    keys: { x: 67, y: 214, w: 116, h: 42, key: 52, keyX: 34, num: 18, numX: 84, sw: 3, depth: 2 },
    /** the hint bubble: its top from the bottom; the tail points at this x (the sell button) */
    hint: { bottom: 232, aim: -96 },
    /** the two choice buttons on the grid (margins 16, gutter 12 on the 390 phone): width, centre x (∓), centre from the
     *  bottom */
    choice: { w: 173, dx: 92.5, bottom: 94 },
    /** the hand that shows the swipe until the first touch (from the card's centre) */
    hand: { size: 55, dx: 22, dy: 38 },
    /** the envelope: width, its top from the card's centre; the seal's width */
    envelope: { w: 210, dy: -49.5, seal: 56, flapLap: 6, sealUp: 36 },
    /** the sold card bursts into a key here (from the card's centre); the key's size and the light ring's */
    burst: { dy: -150, key: 110, ring: 160 },
  },
  motion: {
    /** scale back to normal */
    unit: { x: 1, y: 1 },
    /** a timeline step that starts with the one before it */
    with: "<",
    /** the first cards leave the open chest (or the light, for two to four) as a fan; up to `max` a wave */
    fan: { arcStart: -90, max: 5, rx: 100, ry: 96, rxDiv: 0.81, rxMargin: 54, ryMargin: 64, ryK: 0.08, scale: 0.92, scaleW: 92, startY: 12, startScale: 0.03, spread: 27, rotSpread: 40, rotBase: -180, rotEnd: 13, gap: 0.08, duration: 0.55, bob: 7, bobStart: 0.56, bobBase: 0.5, bobGap: 0.05 },
    deal: { duration: 0.55, gap: 0.08, rot: -90, zBase: 6, readyBase: 0.6 },
    /** the stage fades in with the deal */
    stageIn: 0.5,
    ready: { hintDelay: 0.4, hintRise: 12, hintFrom: 0.9, bob: 4, bobPeriod: 0.9, bobDelay: 1, buttonsRise: 30, gap: 0.08 },
    rest: { y: -5, duration: 1.3 },
    calm: 0.15,
    /** the finger moves the card 1:1 (y by dyK), it tilts rotK degrees per px; tags, wash and the button of that side
     *  grow over `range` px; past `threshold` px, or a flick faster than `flick` px/s (over the last `flickWindow` s)
     *  and at least `flickMin` px, the choice is made; otherwise the card springs back */
    drag: {
      dyK: 0.3, rotK: 0.07, range: 90, threshold: 90, flick: 500, flickMin: 25, flickWindow: 0.09,
      back: { duration: 0.5, ease: "elastic.out(1,0.55)" },
    },
    /** a tap on a button: the card leans that way first */
    nudge: { dx: 70, duration: 0.18 },
    /** the hand shows a swipe left then right, then rests; it stops at the first touch */
    hand: { delay: 1.2, rest: 2.2, show: 0.25, left: -70, right: 60, cardLeft: -38, cardRight: 34, rot: 5, swing: 0.6, back: 1, out: 0.5, hold: 0.2 },
    /** the decided card is drawn above the stack */
    topZ: 100,
    /** sell: the card lifts, spins up small and bursts into a key that flies to the key counter */
    sell: {
      lift: { dx: -20, dy: -8, rot: -6, s: 1.05, t: 0.14 },
      rise: { rot: -160, s: 0.22, t: 0.34 }, fade: 0.08, fadeLap: 0.06,
      stars: { n: 14, k: 1.1 }, glints: { n: 8, k: 0.7 },
      ring: { from: 0.2, to: 2.2, t: 0.6 },
      key: { from: 0.2, rot: -30, grow: 1.25, tilt: 8, growT: 0.35, settle: 1.1, settleT: 0.2, end: 0.42, flyT: 0.5 },
      keysIn: { from: 0.4, t: 0.45 }, keysBump: 1.35, arrive: { n: 6, k: 0.4 },
    },
    /** keep: the envelope rises under the card, the card slides in, the flap closes, the seal stamps, it flies to the button */
    keep: {
      rise: { dy: 50, t: 0.3 }, lift: { dy: -95, s: 0.68, t: 0.32 }, sink: { dy: 18, at: 0.36, t: 0.26 },
      squash: { at: 0.6, sy: 0.94, t: 0.08 }, flap: { at: 0.64, t: 0.18 }, hide: 0.8,
      seal: { at: 0.84, from: 2.4, t: 0.2 }, glints: { at: 1.04, n: 10, k: 0.6, dy: 10 }, pop: { s: 1.1, t: 0.1 },
      fly: { at: 1.4, s: 0.25, rot: 25, t: 0.5 }, arrive: { at: 1.85, n: 8, k: 0.6 },
    },
    /** the button of the chosen side flashes */
    press: { flash: 0.45, t: 0.5, from: 1.1, popT: 0.45 },
    advance: { duration: 0.45, gap: 0.04, release: 0.35, reset: 0.3 },
    /** after the first key the hint says so, then goes */
    firstKey: { bump: 1.12, t: 0.5, hold: 2.4, out: 0.35, dy: 10 },
    /** the last card's show ends before the summary comes */
    endWait: 1.9,
    /** one video: a golden clapper drops in, claps, shrinks into the card (~1.3 s) */
    clapper: { size: 170, dy: -20, from: 0.2, popT: 0.4, clapAt: 0.3, sparks: { n: 16, k: 1.1 }, shrinkAt: 1, shrinkT: 0.3, dealAt: 1 },
    /** two to four videos: a flash of light, the cards fan out of it, then gather */
    miniFan: { ring: 3, ringT: 0.6, sparks: { n: 14, k: 0.9 }, fanAt: 0.1, size: 60, dealAt: 1.3 },
  },
} as const;
