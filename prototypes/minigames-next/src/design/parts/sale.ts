// The discount's page (games/chest/sale.ts), the same over the wheel, «Сапёр» and the reels: the red carnival stage of the newbie's chests (design/parts/trio.ts gives its podium, its
// chests and their moves), the great «−25%» under the arch with its ribbon, three ruby chests, a price button under each and «Забрать все 3». Leaving it asks first (`ask`): the discount
// burns, and it does (`burn`). Every value that the trio does not give lives here. Sizes in screen px (the band between the notch and the home bar); seconds.
import { ease, time } from "../tokens";

export const saleLook = {
  /** the dark round the stage and the warm light in it: wine, never the night's blue (owner 2026-12-26) */
  back: { dark: "ink7", light: "red8", lightAlpha: 0.5, lightW: 2.1, lightH: 1.15 },
  layout: {
    /** Everything keeps its share of a 390 × 844 screen: `u` = the least of the two sides' shares, never under `least`, never over `most` */
    of: { w: 390, h: 800, least: 0.72, most: 1.28 },
    side: 16,
    /** the great number: its foot-to-head size at u = 1 (`h`, its letters `zoom` × the role's), the middle of it `y` px under the arch's crown (`crown`: where that ends) */
    sum: { zoom: 1.42, h: 58, crown: 74, gap: 10 },
    /** the ribbon under it: its scale at u = 1, its title's middle `dy` below the number's foot */
    ribbon: { tone: "legend", k: 0.86, minK: 0.6, dy: 33, foot: 50 },
    /** the row: the middle chest `mid` × a side one, `gap` between two as drawn, never bigger than `max`, never smaller than `min` */
    chest: { mid: 1.14, gap: 8, max: 168, min: 64, light: "red5" },
    podium: { wK: 1.1, edge: 6 },
    /** the price button under each chest: under the podium's rim by `gap`; `w` at u = 1, never wider than the chests' step less `between` */
    tag: { w: 104, h: 48, minH: 46, gap: 10, between: 10 },
    /** the great button: `foot` from the screen's bottom (`footLow` on a low one) */
    button: { w: 350, h: 72, minH: 56, foot: 40, footLow: 14, lowAt: 600 },
    /** what is left over is shared: `head` of it over the chests, the rest over the button; more than `most` px at either is given to the top */
    air: { head: 0.42, most: 76, least: 6 },
    /** the cross at the top right (the win window's): its middle `inset` px in from the right, `top` px down; the base and
     *  the cross pictures' widths, the tap box */
    close: { inset: 12, top: 10, half: 22, base: 44, cross: 20, hit: 52 },
  },
  /** «Скидка сгорит!»: the panel, at most `w` wide, with the burning number half out of its top (px of the panel; it grows with u, never under 1 × `least`) */
  ask: {
    w: 330, h: 316, side: 14, border: 22, veil: "ink7", veilAlpha: 0.84,
    sum: { y: 48, zoom: 1.5, flames: { w: 300, h: 190, foot: 32 } }, title: 122, line: 153, pad: 26,
    stay: { w: 278, h: 66, y: 204 }, close: { w: 278, h: 66, y: 266 },
    /** how far the number is charred while it is asked: it breathes between the two */
    char: { from: 0.1, to: 0.2, s: 1.7 }, tongues: 0.62, light: { tint: "orange5", w: 1.5, h: 1.5, alpha: 0.5 },
    motion: { inS: time.long2, from: 0.82, outS: time.medium2, lightS: time.long4 },
  },
  /** The discount burns after «Закрыть»: the number from its feet up with tongues round it, the lamps go out and the chests with them, the ribbon says it, the stage goes dark */
  burn: {
    at: 0.12, s: 0.95, ease: "power1.in", flames: { w: 330, h: 230, foot: 26, inS: 0.22, outAt: 0.75, outS: 0.4 },
    word: 0.42, lamps: { at: 0.45, s: 0.45, dim: 0.1 }, chests: { at: 0.4, step: 0.07, s: 0.45, tint: "red9", sink: 8 }, tags: 0.2, out: { at: 1.4, s: 0.32 },
    /** sparks that fly off the burning number: so many a second, from its width; their colours, sizes, speeds and lives */
    embers: { rate: 60, calm: 14, art: "pc_spark", tints: ["gold5", "orange4", "red2"], size: [5, 12], up: [70, 190], side: 46, life: [0.6, 1.3], sway: 26 },
  },
  motion: {
    /** a bar of buttons swaps in `swap` s (the old one fades, the new one rises); the prices under the chests come in
     *  `tagIn` s, `tagStep` s apart, and go in `tagOut` s when theirs is bought. Their strikes go one at a time, left to
     *  right, then the total on the button (owner 2026-12-21: «с лево на право по очереди … и в конце зачёркивается на
     *  кнопке как итоговая стоимость»; then «слишком быстрая, глаз не успевает»): the next starts only `beat` s after the
     *  new price of the one before has landed. The price being changed steps forward: it grows to `focus.scale` and rises
     *  `focus.lift` px in `focus.inFor` s, and settles back in `focus.outFor` s once its new price is there */
    swap: time.medium3, tagIn: time.medium3, tagStep: time.short2, tagOut: time.medium2, /** the prices while paid tries are on their way: they answer nothing */ tagWait: 0.5, beat: time.medium2,
    focus: { scale: 1.12, lift: -4, inFor: time.medium2, outFor: time.long1, inEase: ease.out, outEase: ease.pop },
    /** the great number slams in, breathes, and leaves once nothing is left to buy */
    sum: { at: 0.32, from: 2.1, s: time.long1, breath: 0.022, hz: 2.1, out: time.medium3 },
    /** the cross pops in `crossAt` s into the entrance (it flips as the win window's: winLook.motion.close) */
    crossAt: 1,
    /** the page goes as it closes with something bought */
    leave: time.medium4,
    /** the price in a buying button's pocket (games/chest/salePrice.ts), `after` s once its bar has risen: a line strikes
     *  the full price in `line` s, it dims to `dim` and hops to `hop`; `hold` s later it sinks `sink` px shrinking to
     *  `shrink` and fades, and `landAt` s after that the discounted price slams in (fading in for `inFor`), its star
     *  spinning in from `turn` degrees */
    strike: {
      after: time.medium2, line: time.long2, lineEase: ease.inOut, dim: 0.45, dimFor: time.medium1,
      hop: 1.08, hopFor: time.short4, hopEase: ease.out, hold: time.long1,
      sink: 9, shrink: 0.78, sinkFor: time.medium3, sinkEase: ease.in, landAt: time.short3, inFor: time.short4,
      star: { turn: -120, duration: time.long1, ease: ease.popStrong, turnEase: ease.outStrong },
    },
  },
} as const;
