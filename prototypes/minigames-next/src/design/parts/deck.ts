// The deck on its carnival stage (owner's approved mock-up «Карнавальная сцена», 2026-12-14): the video card, the stage
// around it, the counter plaque, the key nest (with the hint), the two choice buttons, the sell burst, the keep
// envelope, and the two small openings (one video: the clapper; two to four: the mini fan). Design system: every value of
// their look lives here. Positions are CSS px of the 390 × 844 mock-up: x from the middle of the screen, y from the top
// (`bottom` = from the bottom), the card zone from the card's centre; the zone scales down on short screens.

import { space } from "../tokens";

export const deckLook = {
  card: {
    /** the card box (px), seconds of random breathing phase */
    size: { w: 270, h: 282 }, phaseSpan: 6,
    frameRadius: 29,
    halo: { k: 1.3, alpha: 0.3 },
    /** the colour wash that grows with the drag: violet for sell, blue for keep (old mock-up .tint) */
    tint: { k: 1.1, alpha: 0.45, sell: "violet5", keep: "blue5" },
    /** the tags in the top corners that grow with the drag: «+1» with a key (sell: the card goes left, the tag is in its right corner), «В ЧАТ» with a video (keep: the left corner) — the corner that stays on the screen */
    tag: { h: 40, inset: 16, y: 16, icon: 26, padL: 9, padR: 14, gap: 5, rot: 10, fit: 110 },
    clapper: { y: -16, bob: 2.2, turn: 6.2832, period: 3.2, scale: 1.12, loop: 6 },
  },
  geo: {
    /** the facing card's width at full size (the card art is drawn at card.size.w) */
    cardW: 230,
    /** the card and the podium fit between these: below the plaque, above the hint bubble (from the bottom) */
    zoneTop: 186, zoneBottom: 240,
    /** at full size the card's centre stands this far above the zone's bottom; the stack rises this far above it */
    below: 162.5, above: 146.5,
    /** the zone never shrinks the card below this (its tags' words would go under 12 px). A screen too short for that
     *  card under the plaque draws the plaque up instead, the zone's top with it, as far as `zoneTopLow` (the plaque at
     *  the screen's top, over the crown): the card covered the counter on 320 × 480 and 320 × 568 */
    minS: 0.6, zoneTopLow: 54,
    /** the stack: each deeper card steps right and up, turns a little, shrinks; deeper than `max` they hide */
    slot: { dx: 7, dy: 9, rot: 4, scale: 0.035, max: 3 },
  },
  stage: {
    /** the warm light behind the card (from the card's centre) */
    glow: { dy: 18, w: 710, h: 560, alpha: 0.55, tint: "orange4" },
    /** the arch: its left half from the middle leftwards (the right half mirrored), top y */
    arch: { w: 205, y: 8 },
    crown: { w: 85, y: -6 },
    /** the curtains hang from the screen's edges, whatever its width (owner 2026-12-18: on a wide screen they stood
     *  away from the edges and from the top): `x` past the left edge (the right one mirrored), top `y` (above the top) */
    curtain: { w: 110, x: -18, y: -8 },
    /** the spotlights hang on the arch (owner 2026-12-17: they hung on nothing): the clamp's rail lies `y` down, the bolt
     *  the lamp turns on `x` from the middle (mirrored on the right); the lamp `w` wide, its bolt and the middle of its
     *  glass, where the beam starts (shares of its picture); the clamp as wide as `mount.w` of the lamp, its bolt at
     *  `mount.at` (shares of its picture: the bolt is under it). The clamp holds still, the lamp turns to its aim */
    spot: { w: 72, x: -134, y: 64, pivot: { x: 0.443, y: 0.1 }, lens: { x: 0.561, y: 0.78 }, mount: { w: 0.795, at: { x: 0.469, y: 1.341 } } },
    /** the spots' light is the game's one spotlight (design/parts/spotlight.ts), aimed at the podium (on the three chests'
     *  screen between the chests): the lamp's own tilt in its picture (degrees: it turns by the rest), the sway (degrees)
     *  and its periods (s) */
    beam: { rot: 28, sway: 4, periodL: 3.2, periodR: 2.7 },
    /** the plaque on two chains with the counter «1 / 5» */
    chain: { w: 11, dx: 32, y: 72 },
    plaque: { w: 130, h: 46, y: 132, fit: 110, bump: 1.18 },
    /** the podium under the card (its centre below the card's centre) and the light on it */
    podium: { w: 350, dy: 118.5 },
    podGlow: { dy: 103.5, w: 300, h: 90, alpha: 0.7, low: 0.6, period: 1.4 },
    /** the bulbs in the sockets of the arch and the podium: size = socket × k (at least min), lit size × onK; the
     *  chase: a bulb flares for `flare` s, one after another `step` s apart, around every `period` s; `idle` = its rest */
    bulbs: { k: 1.25, min: 9, onK: 2.2, idle: 0.35, flare: 0.24, arch: { period: 1.6, step: 0.09 }, podium: { period: 1.4, step: 0.1 } },
    /** the bulb sockets, measured on the pictures: [x, y, size] as shares of the picture's width/height/width (the
     *  podium's rim curves: its end sockets stand higher, owner 2026-12-17) */
    sockets: {
      // the two sockets nearest the middle are under the crown: no bulbs there (owner 2026-12-17: they rode onto it)
      arch: [[0.08, 0.8665, 0.0286], [0.1929, 0.6914, 0.0286], [0.33, 0.5668, 0.0286], [0.48, 0.4926, 0.0286], [0.6329, 0.4451, 0.0286]],
      podium: [[0.045, 0.657, 0.0243], [0.1057, 0.703, 0.0243], [0.1786, 0.733, 0.0243], [0.2571, 0.758, 0.0243], [0.3357, 0.773, 0.0243], [0.4157, 0.779, 0.0243], [0.4986, 0.779, 0.0243], [0.58, 0.779, 0.0243], [0.6629, 0.773, 0.0243], [0.7429, 0.758, 0.0243], [0.8214, 0.733, 0.0243], [0.8929, 0.703, 0.0243], [0.955, 0.657, 0.0243]],
    },
    /** the stage comes in: curtains slide in from the sides, the arch drops */
    show: { curtainDx: 60, archDy: 40 },
  },
  layout: {
    /** the key nest under the podium, `gap` above the two buttons and as wide as their row (choice.side), its height. A capsule of the game's own kind (violet glass, gold rim): a round socket for the key at
     *  its left, then the number (`pad`: left, between, right; `rHint` right of the hint's words); before the first sale the same capsule is wider and
     *  carries the hint's two lines instead of the number, never wider than uiLook.bubble.maxW. */
    nest: {
      gap: 12, h: 46,
      pad: { l: 4, gap: 6, r: 14 },
      /** the hint: the key at the left, its two lines (what to do, what it gives; their own line height apart) from the
       *  left edge after it, their middle on the key's, on the 4 px grid (owner 2026-12-18): `padY` above and below, `padX` at the ends, `gapX` from
       *  the key to the words */
      // `lift`: the letters sit low in their line boxes (room for accents above), so the pair is raised to look centred
      // (owner 2026-12-18: «снизу маленький отступ а сверху большой»; measured: ink 4 px under the boxes' middle)
      hint: { padY: space[3], padX: space[4], gapX: space[2], lift: space[1] },
      /** the socket: its width, the rim, the dark hole and the rim's colours, the key's width inside it,
       *  the empty key's tint and alpha, the glow behind a key, the flash and the ring when a key arrives */
      socket: { d: 40, rim: 2.5, inner: 2, hole: "violet12", holeAlpha: 1, rimColor: "gold8", innerColor: "ink5", key: 32, keyRot: -40, ghost: "white", ghostAlpha: 0.85, glow: { w: 56, alpha: 0.55, tint: "gold5" }, flash: { w: 76, tint: "gold3" }, ring: { w: 64 } },
      /** the number: the room it keeps (the digits grow), its look while the nest is empty */
      num: { minW: 14, empty: 0.55 },
    },
    /** the two choice buttons on the grid: the width they have on the 390 phone (narrower on a narrower screen, so that
     *  both stand inside the margins `side` with `gutter` between), centre from the bottom */
    choice: { w: 173, side: 16, gutter: 12, bottom: 94 },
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
    ready: { buttonsRise: 30, gap: 0.08 },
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
    /** sell: the card lifts, spins up small and bursts into a key that flies to the key nest */
    sell: {
      lift: { dx: -20, dy: -8, rot: -6, s: 1.05, t: 0.14 },
      rise: { rot: -160, s: 0.22, t: 0.34 }, fade: 0.08, fadeLap: 0.06, sound: 0.6,
      stars: { n: 14, k: 1.1 }, glints: { n: 8, k: 0.7 },
      ring: { from: 0.2, to: 2.2, t: 0.6 },
      /** the key: pops out of the burst, then flies on a curve (its bend sideways `dx`, at `cy` of the way down; every
       *  second key bends the other way), turning a little (`wobble` degrees) and settling upright into the socket; a
       *  trail of `n` glints behind it (`size`, `life` s, drifting `drift` px/s) */
      key: { from: 0.2, rot: -30, grow: 1.15, tilt: 14, growT: 0.22, flyT: 0.55, arc: { dx: 130, cy: 0.1 }, wobble: 18, trail: { n: 5, size: 16, life: 0.4, drift: 40, art: "fx_glint" } },
      arrive: { n: 6, k: 0.4 },
    },
    /** a key arrives in the nest: the socket squashes and springs back, the number bumps, the flash and the ring, the key
     *  lights; the first key says so in the nest (the hint's place), then the nest closes to its small size */
    nest: {
      squash: 0.78, bump: 1.4, pop: 1.3, popT: 0.5, flash: { from: 0.3, t: 0.4 }, ring: { from: 0.3, to: 1.4, t: 0.5 },
      in: { rise: 12, from: 0.9, t: 0.4, delay: 0.4 },
      /** the first key: the words, held for `hold`, then the nest closes over `close` (the words fade over `fade`) */
      first: { hold: 2.4, close: 0.35, fade: 0.2, bump: 1.12, t: 0.5 },
      out: { t: 0.3, dy: 10 },
    },
    /** keep: the envelope rises under the card, the card slides in, the flap closes, the seal stamps, it flies to the button */
    /** the sound of a key that has come: every next one higher by `step`, up to `most`; of a kept card */
    keyTone: { step: 0.06, most: 0.36 }, keptSound: { level: 0.6, rate: 0.9 },
    keep: {
      rise: { dy: 50, t: 0.3 }, lift: { dy: -95, s: 0.68, t: 0.32 }, sink: { dy: 18, at: 0.36, t: 0.26 },
      squash: { at: 0.6, sy: 0.94, t: 0.08 }, flap: { at: 0.64, t: 0.18 }, hide: 0.8,
      seal: { at: 0.84, from: 2.4, t: 0.2 }, glints: { at: 1.04, n: 10, k: 0.6, dy: 10 }, pop: { s: 1.1, t: 0.1 },
      fly: { at: 1.4, s: 0.25, rot: 25, t: 0.5 }, arrive: { at: 1.85, n: 8, k: 0.6 },
    },
    advance: { duration: 0.45, gap: 0.04, release: 0.35, reset: 0.3 },
    /** the last card's show ends before the summary comes */
    endWait: 1.9,
    /** one video: a golden clapper drops in, claps, shrinks into the card (~1.3 s) */
    clapper: { size: 170, dy: -20, from: 0.2, popT: 0.4, clapAt: 0.3, sparks: { n: 16, k: 1.1 }, shrinkAt: 1, shrinkT: 0.3, dealAt: 1 },
    /** two to four videos: a flash of light, the cards fan out of it, then gather */
    miniFan: { ring: 3, ringT: 0.6, sparks: { n: 14, k: 0.9 }, fanAt: 0.1, size: 60, dealAt: 1.3 },
  },
} as const;
