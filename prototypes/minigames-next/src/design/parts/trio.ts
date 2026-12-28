// The three chests of the red page (games/chest/sale.ts): how they are drawn, their podium, the rays behind them, the pocket of a button, the key of a sold video, and how all of it
// moves. Where they stand: design/parts/sale.ts. Sizes in screen px (the chest scene's band between the notch and the home bar); seconds.
import { ease, time } from "../tokens";

export const trioLook = {
  layout: {
    /** the grid's margin at both sides; the ribbon's own box */
    side: 16, ribbon: { w: 362 },
    /** a chest, measured on the rig (its size = the box of 160 units): drawn `wK` of the size wide, the crown `topK` of the size above the centre, the box's
     *  bottom `baseK` below it. The tap box is `hitK` of the drawn width; the idle glint `glint` of the deck chest's (it covered a neighbour), twinkling over the
     *  lid's corner at `glintAt` (rig units; behind the lid it peeked out cut off: owner 2026-12-17). The light under each. */
    chest: {
      wK: 0.8, topK: 0.49, baseK: 0.425, hitK: 1.05, glint: 0.4, glintAt: { x: -42, y: -30 },
      light: { k: 1.9, alpha: 0.5, tint: "gold3" },
    },
    /** the deck's podium under the chests: as wide as the row × `wK` (its picture `w` wide at scale 1); the chests'
     *  bottoms stand `stand` (× its scale) above the picture's centre; it reaches `below` (× its scale) under that line */
    podium: { wK: 1.12, w: 350, stand: 22, below: 36 },
    /** the light behind the row: the rays picture (its key, colour, alpha, a ray of `on` degrees every `period`,
     *  texture size), its size as a share of the row's width, one turn in `turn` s, its alpha */
    rays: { key: "trio-rays", color: "gold3", alpha: 0.95, on: 4, period: 24, tex: 512, k: 1.5, turn: 40, shown: 0.45 },
    /** the pocket: a dark capsule with a fine gold rim inside the glass; the room around it up and down (`pad`), to the frame's star (`end`), to
     *  the word (`gap`), and from the other star to the word (`start`) */
    pocket: { fill: "ink5", alpha: 0.6, rim: "gold5", rimW: 1.5, pad: 8, end: 11, gap: 7, start: 13 },
    /** what a sale gives, in its pocket: the key's width and the gap after «+1» */
    line: { key: { w: 46, gap: 2 } },
    /** after a sale: the big key over the row (the «НУЖЕН КЛЮЧ» sheet's key in its light), its width as a share of the row's width, at most `max` */
    key: { k: 0.6, max: 220 },
  },
  motion: {
    unit: { x: 1, y: 1 },
    /** the entrance: the ribbon, then the chests one by one (stagger), the buttons */
    at: { ribbon: 0.1, chests: 0.3, stagger: 0.12, buttons: 0.9 },
    /** a chest drops in from this high, at this scale */
    chestIn: { dy: -40, from: 0.6 },
    /** a chest that something else has brought (games/chest/passage.ts): it opens out from edge-on, sits down so heavily, springs up */
    fall: { from: { x: 0.04, y: 1.12 }, squash: { x: 1.16, y: 0.8 }, inS: time.short3, inEase: ease.out, s: time.long3, ease: ease.spring },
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
    /** a sale: the chests sink and fade; the key grows in from `keyFrom` of its size */
    sell: { sink: 24, keyFrom: 0.3 },
    /** the way on comes this long after the reveal starts (after the burst has flown) */
    exitAt: 2.2, exitAllAt: 2.9,
  },
} as const;
