// The newbie's three chests («ВЫБЕРИ СУНДУК», games/chest/trio.ts): the scenario's video comes as three closed chests;
// one opens for free, all three for tries, or they are sold for a key. Built from the design system's parts: the deck's
// carnival stage (arch, curtains, spotlights, the podium with its bulbs), the ribbon, the chest rig, the hint bubble, the
// lamp buttons (green «ОТКРЫТЬ ВСЕ» with its price, violet «ПРОДАТЬ»), the key of the «НУЖЕН КЛЮЧ» sheet (its light,
// drift and glints: sheetsLateLook.key). Every value of its look lives here. Sizes in screen px (the chest scene's band
// between the notch and the home bar); seconds.

export const trioLook = {
  layout: {
    /** the grid's margin at both sides; the column (ribbon, bubble, chests on the podium, buttons) starts `top` px down
     *  (under the stage's spotlights, so the ribbon never covers their lit lenses: owner 2026-12-17; `topK` of the height
     *  on a short screen); the chests take what the grid allows, the rest is shared out as equal steps between the parts
     *  and one more above the ribbon (each `stepMin`..`stepMax`) */
    side: 16, top: 190, topK: 0.23, stepMin: 8, stepMax: 80,
    /** a screen too short for chests of `chest.min` that way: the column starts `tightTop` down, steps of `tightStep` */
    tightTop: 4, tightStep: 4,
    /** «ВЫБЕРИ СУНДУК» on the red ribbon: its 362 × 140 box at `k`, narrower on a narrow screen, never under
     *  `minK`; after the choice it names the outcome */
    ribbon: { tone: "legend", w: 362, h: 140, k: 0.9, minK: 0.8 },
    /** the three chests, measured on the rig (its size = the box of 160 units): drawn `wK` of the size wide, the crown
     *  `topK` of the size above the centre, the box's bottom `baseK` below it. The middle one is `mid` times bigger and
     *  stands `forward` px lower; neighbours overlap by `lap` of a side chest's drawn width. Sizes: as big as the grid's
     *  width allows, at most `max` (a side chest's size), at least `min`, at most `hK` of the screen's height. The tap
     *  box is `hitK` of the drawn width; the idle glint `glint` of the deck chest's (it covered a neighbour), twinkling
     *  over the lid's corner at `glintAt` (rig units; behind the lid it peeked out cut off: owner 2026-12-17). The light
     *  under each. The stage's lamps aim from the side chests `aim` of the way towards the middle one (owner 2026-12-17:
     *  closer to the middle). */
    chest: {
      wK: 0.8, topK: 0.49, baseK: 0.425, mid: 1.18, forward: 8, lap: 0.04,
      max: 150, min: 64, hK: 0.17, hitK: 1.05, glint: 0.4, glintAt: { x: -42, y: -30 }, aim: 0.5,
      light: { k: 1.9, alpha: 0.5, tint: "gold3" },
    },
    /** the deck's podium under the chests: as wide as the row × `wK` (its picture `w` wide at scale 1); the chests'
     *  bottoms stand `stand` (× its scale) above the picture's centre; it reaches `below` (× its scale) under that line */
    podium: { wK: 1.12, w: 350, stand: 22, below: 36 },
    /** the light behind the row: the rays picture (its key, colour, alpha, a ray of `on` degrees every `period`,
     *  texture size), its size as a share of the row's width, one turn in `turn` s, its alpha */
    rays: { key: "trio-rays", color: "gold3", alpha: 0.95, on: 4, period: 24, tex: 512, k: 1.5, turn: 40, shown: 0.45 },
    /** the block of the two choices under the chests (owner 2026-12-16: «ужасно, полностью переделай»): two lamp buttons one above the
     *  other, the main one (green «ОТКРЫТЬ ВСЕ») `w` wide at most the grid and `h` tall (`hK` of the screen's height, at least `hMin`),
     *  the other (violet «ПРОДАТЬ») `subK` of that tall (at least `subMin`) and `subW` of its width (both the same: owner 2026-12-17); `gap` between them, `edge` px from
     *  the screen's bottom (`edgeK` of a short screen's height, never under `edgeMin`). What each costs or gives is in the button itself,
     *  in a pocket at the end of its glass (`pocket`), the word centred in what is left. A lamp button's gold frame is lower than its
     *  box (uiLook.lampButton.frame.h), so the boxes stand nearly end to end. The way on after the choice takes the same two places. */
    buttons: { w: 350, h: 76, hMin: 56, hK: 0.11, subK: 1, subMin: 56, subW: 1, gap: -8, edge: 26, edgeK: 0.035, edgeMin: 10 },
    /** the pocket: a dark capsule with a fine gold rim inside the glass; the room around it up and down (`pad`), to the frame's star (`end`), to
     *  the word (`gap`), and from the other star to the word (`start`) */
    pocket: { fill: "ink5", alpha: 0.6, rim: "gold5", rimW: 1.5, pad: 8, end: 11, gap: 7, start: 13 },
    /** the room the line of the outcome needs between the podium and the buttons; its middle stands at least `clear`
     *  under the podium's rim of lamps (on a low screen the rim reaches into that room: the line lay on it) */
    result: { reserve: 28, clear: 12 },
    /** what a sale gives, in its pocket: the key's width and the gap after «+1» */
    line: { key: { w: 46, gap: 2 } },
    /** after a sale: the big key over the row (the «НУЖЕН КЛЮЧ» sheet's key in its light), its width as a share of the
     *  row's width, at most `max`; «+1» beside it (at `numDx`, `numDy` × the key's width from the key's middle) */
    key: { k: 0.6, max: 220, numDx: 0.52, numDy: -0.2 },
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
    open: {
      grow: 1.12, tense: 0.35, lock: 0.7, dim: 0.22, shrink: 0.82, fade: 0.4, each: 0.45, allK: 0.82, openW: 1.3,
      /** how loud the lock and the burst are (the first chest, the ones after it, each `higher`); the music is back `rises` s later */
      sound: { lock: 0.7, first: 0.9, next: 0.75, higher: 0.08, rises: 1.6 },
    },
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
