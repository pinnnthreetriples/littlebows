// The newbie's three chests («ВЫБЕРИ СУНДУК», games/chest/trio.ts): the scenario's video comes as three closed chests;
// one opens for free, all three for stars, or they are sold for a key. Built from the design system's parts: the ribbon,
// the chest rig, the hint bubble, the lamp buttons (green «ОТКРЫТЬ ВСЕ», violet «ПРОДАТЬ»). Every value of its look lives
// here. Sizes in screen px (the screen is the chest scene's band between the notch and the home bar); seconds.

export const trioLook = {
  layout: {
    /** the grid's margin at both sides, the gap between the stacked parts, the top of the first part */
    side: 16, gap: 14, top: 22,
    /** spare height above and below the stack (ribbon, bubble, chests) is shared out: this much of it goes above */
    centerK: 0.42,
    /** «ВЫБЕРИ СУНДУК» on the red ribbon: its 362 × 140 box at `k`, narrower on a narrow screen, its word never under
     *  `minPx` (a main word) */
    ribbon: { tone: "legend", w: 362, h: 140, k: 0.9, minPx: 16 },
    /** a screen too short for the chests at their `min` keeps only this share of the gaps around the stack */
    squeeze: 0.4,
    /** the three chests: at most `max` px each, `gap` apart, at most `hK` of the screen's height; the tap box is this
     *  much bigger than the chest; the light under each. A short screen shrinks the ribbon first (its letters never
     *  under 11 px) so the chests keep `min` px, then the chests */
    chest: { max: 112, min: 64, gap: 12, hK: 0.2, hitK: 1.15, light: { k: 1.9, alpha: 0.45, tint: "gold3" } },
    /** the light behind the row: the rays picture (its key, colour, alpha, a ray of `on` degrees every `period`,
     *  texture size), its size as a share of the row's width, one turn in `turn` s, its alpha */
    rays: { key: "trio-rays", color: "gold3", alpha: 0.95, on: 4, period: 24, tex: 512, k: 1.25, turn: 40, shown: 0.32 },
    /** the two buttons side by side (as the deck's way on), `gap` apart on the grid, each as wide as its word needs
     *  (the word fills `fit` of the button) plus a share of the spare room, at most `max`; their words 16 px (every main
     *  button, never squeezed); the lower button's centre `bottom` px above the screen's bottom. A row too narrow for
     *  both words at 16 px stacks them: «ОТКРЫТЬ ВСЕ» above, both `stackW` wide (at most the grid), `stackGap` between
     *  one button's bottom and the next one's top (room for the line under it) */
    buttons: { max: 220, gap: 8, bottom: 104, fit: 0.82, tone: { size: 16, sw: 3, depth: 2.5 }, stackW: 200, stackGap: 30,
      /** a short screen brings them lower: `bottomK` of its height, never under `bottomMin` (room for the line under) */
      bottomK: 0.15, bottomMin: 70 },
    /** the line under each button: its size (never under 11 px), its gap from the button */
    caption: { size: 12, dy: 12 },
    /** the stack keeps this much clear above the buttons' top edge */
    clear: 14,
    /** after the choice: the line under the chests, `dy` under the row */
    result: { size: 16, dy: 26 },
    /** after a sale: the key that pops over the row, its size; «+1» beside it */
    key: { size: 64, dx: 46, num: { size: 28, sw: 4, depth: 3 } },
    /** the way on: one button (`w`), its centre `bottom` px above the screen's bottom */
    exit: { w: 220, bottom: 84 },
  },
  motion: {
    unit: { x: 1, y: 1 },
    /** the entrance: the ribbon, then the chests one by one (stagger), the bubble, the buttons */
    at: { ribbon: 0.05, chests: 0.2, stagger: 0.12, hint: 0.65, buttons: 0.8 },
    /** a chest drops in from this high, at this scale */
    chestIn: { dy: -40, from: 0.6 },
    /** the idle sway, one chest after another: up and down, a tilt (rad), one swing's time, the lag between chests */
    bob: { dy: 6, tilt: 0.05, t: 0.9, lag: 0.3 },
    /** the hint bubble rises this much as it comes in */
    hintRise: 10,
    /** buttons rise this much as they come in */
    buttonRise: 20,
    /** the chosen chest: it grows to `grow`, frets for `tense` s, the lock flies off (`lock` s), it bursts open; the
     *  others fade to `dim` and shrink to `shrink`; all three open one after another (`each` s apart) */
    open: { grow: 1.16, tense: 0.35, lock: 0.7, dim: 0.22, shrink: 0.82, fade: 0.4, each: 0.45 },
    /** the burst: sparks and a fountain from the open chest (counts, power), the flash's peak */
    burst: { sparks: 26, sparksK: 1.1, fountain: 18, fountainK: 0.8, flash: 0.9, flashK: 2.6 },
    /** a sale: the chests sink and fade, the key pops in */
    sell: { sink: 24, keyFrom: 0.3, stars: 20 },
    /** the result line and the way on come this long after the reveal starts */
    resultAt: 1.2, exitAt: 1.5,
  },
} as const;
