// The newbie's three chests («ВЫБЕРИ СУНДУК», games/chest/trio.ts): the scenario's video comes as three closed chests;
// one opens for free, all three for stars, or they are sold for a key. Built from the design system's parts: the deck's
// carnival stage (arch, curtains, spotlights, the podium with its bulbs), the ribbon, the chest rig, the hint bubble, the
// lamp buttons (green «ОТКРЫТЬ ВСЕ» with its price, violet «ПРОДАТЬ»), the key of the «НУЖЕН КЛЮЧ» sheet (its light,
// drift and glints: sheetsLook.key). Every value of its look lives here. Sizes in screen px (the chest scene's band
// between the notch and the home bar); seconds.

export const trioLook = {
  layout: {
    /** the grid's margin at both sides; the column (ribbon, bubble, chests on the podium, buttons) starts `top` px down
     *  (under the arch's crown; `topK` of the height on a short screen); the chests take what the grid allows, the rest
     *  is shared out as equal steps between the parts and one more above the ribbon (each `stepMin`..`stepMax`) */
    side: 16, top: 58, topK: 0.07, stepMin: 8, stepMax: 80,
    /** a screen too short for chests of `chest.min` that way: the column starts `tightTop` down, steps of `tightStep` */
    tightTop: 4, tightStep: 4,
    /** «ВЫБЕРИ СУНДУК» on the red ribbon: its 362 × 140 box at `k`, narrower on a narrow screen, its word never under
     *  `minPx` (a main word); after the choice it names the outcome */
    ribbon: { tone: "legend", w: 362, h: 140, k: 0.9, minPx: 16 },
    /** the three chests, measured on the rig (its size = the box of 160 units): drawn `wK` of the size wide, the crown
     *  `topK` of the size above the centre, the box's bottom `baseK` below it. The middle one is `mid` times bigger and
     *  stands `forward` px lower; neighbours overlap by `lap` of a side chest's drawn width. Sizes: as big as the grid's
     *  width allows, at most `max` (a side chest's size), at least `min`, at most `hK` of the screen's height. The tap
     *  box is `hitK` of the drawn width; the idle glint `glint` of the deck chest's (it covered a neighbour). The light
     *  under each. */
    chest: {
      wK: 0.8, topK: 0.49, baseK: 0.425, mid: 1.18, forward: 8, lap: 0.04,
      max: 150, min: 64, hK: 0.17, hitK: 1.05, glint: 0.55,
      light: { k: 1.9, alpha: 0.5, tint: "gold3" },
    },
    /** the deck's podium under the chests: as wide as the row × `wK` (its picture `w` wide at scale 1); the chests'
     *  bottoms stand `stand` (× its scale) above the picture's centre; it reaches `below` (× its scale) under that line */
    podium: { wK: 1.12, w: 350, stand: 22, below: 36 },
    /** the light behind the row: the rays picture (its key, colour, alpha, a ray of `on` degrees every `period`,
     *  texture size), its size as a share of the row's width, one turn in `turn` s, its alpha */
    rays: { key: "trio-rays", color: "gold3", alpha: 0.95, on: 4, period: 24, tex: 512, k: 1.5, turn: 40, shown: 0.45 },
    /** the two buttons, one height (`h`, `hK` of a short screen's height, at least `hMin`), the row at most `rowMax`
     *  wide, their words 16 px (every main button, never squeezed). Side by side when the
     *  row holds both words: the green one gets `greenK` of the row (never less than its word needs); else stacked, both
     *  the grid's width up to `stackW`, the green one above, `stackGap` between the line under one and the next button.
     *  The lower button's centre `bottom` px above the screen's bottom (`bottomK` of the height on a short screen, never
     *  under `bottomMin`). The word fills at most the button's width less `caps` × its height (the round ends). */
    buttons: {
      h: 58, hMin: 46, hK: 0.1, rowMax: 358, gap: 8, greenK: 0.6, stackW: 320, stackGap: 10, bottom: 84, bottomK: 0.1, bottomMin: 66, caps: 0.75,
      tone: { size: 16, sw: 3, depth: 2.5 },
    },
    /** the price on the green button: a gold pill astride its top right corner, «120 ★» (16 px), tilted; its centre at
     *  (`dx`, `dy`) × the button's half size from the button's centre */
    price: { h: 30, padX: 12, dx: 0.78, dy: -0.92, tilt: -0.08, text: { size: 16, sw: 3, depth: 2 } },
    /** the line under each button (12 px, gold, in colour): its gap under the button; the key picture before «+1 ключ» */
    caption: { size: 14, sw: 2.8, depth: 2, dy: 12, key: 28, keyGap: 2 },
    /** after the choice: the line of the outcome, `dy` under the podium */
    result: { size: 16, sw: 3, depth: 2.5, dy: 36 },
    /** after a sale: the big key over the row (the «НУЖЕН КЛЮЧ» sheet's key in its light), its width as a share of the
     *  row's width, at most `max`; «+1» beside it (at `numDx`, `numDy` × the key's width from the key's middle) */
    key: { k: 0.6, max: 220, num: { size: 34, sw: 4, depth: 3 }, numDx: 0.52, numDy: -0.2 },
  },
  motion: {
    unit: { x: 1, y: 1 },
    /** the entrance: the stage, the ribbon, then the chests one by one (stagger), the bubble, the buttons */
    at: { ribbon: 0.1, chests: 0.3, stagger: 0.12, hint: 0.75, buttons: 0.9 },
    stageIn: 0.35,
    /** a chest drops in from this high, at this scale */
    chestIn: { dy: -40, from: 0.6 },
    /** the idle sway, one chest after another: up and down, a tilt (rad), one swing's time, the lag between chests */
    bob: { dy: 5, tilt: 0.05, t: 0.9, lag: 0.3 },
    /** the rig's own idle loop (a shake and a glint, time.loop6 long) runs a third of it apart from chest to chest: the
     *  glints go along the row one after another */
    idleLag: 0.87,
    hintRise: 10,
    buttonRise: 20,
    /** the chosen chest: it grows to `grow` (never past the grid), frets for `tense` s, the lock flies off (`lock` s),
     *  it bursts open; the others fade to `dim` and shrink to `shrink`. All three: first drawn together to `allK` of
     *  their size (an open chest is `openW` × its drawn width with its heap), then open `each` s apart */
    open: { grow: 1.12, tense: 0.35, lock: 0.7, dim: 0.22, shrink: 0.82, fade: 0.4, each: 0.45, allK: 0.82, openW: 1.3 },
    /** the burst: sparks and a fountain from the open chest (counts, power), the flash's peak */
    burst: { sparks: 26, sparksK: 1.1, fountain: 18, fountainK: 0.8, flash: 0.9, flashK: 2.6 },
    /** the ribbon's word turns to the outcome: at `at` s it shrinks away (`out` s), the new one pops in (`pop` s) */
    retitle: { at: 0.2, out: 0.15, pop: 0.45 },
    /** a sale: the chests sink and fade; the key grows in from `keyFrom` of its size; stars fly from it */
    sell: { sink: 24, keyFrom: 0.3, stars: 26 },
    /** the line of the outcome and the way on come this long after the reveal starts (after the burst has flown) */
    resultAt: 1.9, resultAllAt: 2.6, exitAt: 2.2, exitAllAt: 2.9,
  },
} as const;
