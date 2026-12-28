// The discount's page (games/chest/sale.ts), the same over the wheel, «Сапёр» and the reels: the red carnival stage of three chests (design/parts/trio.ts gives its podium, its
// chests and their moves), the hanging sign with its ribbon and the great «−25%», three ruby chests, the price on each and «Забрать все». Leaving it asks first (`ask`): the discount
// burns, and it does (`burn`). Every value that the trio does not give lives here. Sizes in screen px (the band between the notch and the home bar); seconds.
import { cta, ease, space, time, touch } from "../tokens";
import { uiLook } from "./ui";

export const saleLook = {
  /** the numbers of a page made ahead of any discount (games/reels/saleOver.ts): the usual ones; nobody sees them */
  sample: { percent: 25, full: 3, unit: 2 },
  /** What is behind it all (games/chest/saleBack.ts): an empty dark theatre in gold light with wine curtains and a wine podium (owner 2026-12-26: «сильно много красного», «4 как было», «подиум винный»): red is left to what is sold; never the night's blue */
  back: {
    dark: "ink7",
    /** the turning rays behind the chests are dimmer than the trio's: the balconies show through them */
    rays: "gold3",
    /** the hall's picture covers the screen, its floor's edge (`floor` of its height) at the podium's foot */
    hall: { floor: 0.637, under: 4 },
    /** the light in the middle of the hall breathes: its place and size as shares of the picture's width and height */
    heart: { x: 0.5, y: 0.47, w: 0.8, h: 0.4, tint: "gold3", alpha: 0.4, sway: 0.18, hz: 0.55 },
    /** the balconies' lamps (left half, shares of the picture): they flicker, each by itself */
    lamps: { at: [[0.036, 0.328], [0.13, 0.369], [0.229, 0.403], [0.04, 0.429], [0.132, 0.45], [0.229, 0.469], [0.036, 0.519], [0.128, 0.523], [0.229, 0.535]], size: 34, tint: "orange3", alpha: 0.75, dip: 0.6, hz: [0.5, 1.3] },
    /** a curtain at each side, down to `foot` px (at u = 1) under the floor's edge: its net, the ripple that runs down it (px), its slow draw inwards */
    drape: { foot: 46, over: 6, net: [4, 14], ripple: 2.6, lift: 1.2, folds: 7, across: 1.1, hz: 0.23, breath: 0.035, breathHz: 0.11, inS: time.xlong4, from: 0.75 },
    /** gold dust in the light: how many, where (shares of the screen), how far each drifts, px */
    dust: { n: 16, x: [0.12, 0.88], y: [0.2, 0.68], drift: [16, 26], size: [3, 7], period: [7, 15], tint: "gold5", alpha: 0.7 },
  },
  layout: {
    /** Everything keeps its share of a 390 × 844 screen: `u` = the least of the two sides' shares, never under `least`, never over `most` */
    of: { w: 390, h: 800, least: 0.72, most: 1.28 },
    side: 16,
    /** The sign hung over the chests on two chains (games/chest/saleSign.ts; ChatGPT, owner 2026-12-26: «нужно чтобы было место под ленту а под ней цифра»): one gilded cartouche `w` px
     *  wide at u = 1, never nearer than `side` to the screen's edges; the crown on its seat, `sink` px into it, `top` px under the screen's top. In shares of its picture: the ribbon's middle,
     *  the number's middle, its widest and the height of its digits; the chains; the bulbs' sockets (the left half, from the top's middle round to the foot's), a socket's size, how many lights run round, how bright a bulb rests; the stones */
    sign: {
      w: 340, /** its smallest scale (a low window) */ least: 0.52, side: 12, top: 5, ratio: 0.715, seat: 0.01, crown: { w: 82, ratio: 0.9375, sink: 4 }, chain: { w: 8, x: 0.24, foot: 0.1, lap: 0.975 },
      ribbon: { y: 0.232, k: 0.97 }, sum: { y: 0.632, w: 0.56, h: 0.29, zoom: 1.42, cap: 58 },
      bulb: { size: 0.026, period: 2.4, trains: 3, idle: 0.06 },
      sockets: [[0.4667, 0.1012], [0.4016, 0.1053], [0.3379, 0.1134], [0.2742, 0.1275], [0.2135, 0.1538], [0.1556, 0.1923], [0.1136, 0.251], [0.102, 0.332], [0.1194, 0.415], [0.1252, 0.5], [0.1208, 0.583], [0.1035, 0.666], [0.1252, 0.7348], [0.1758, 0.7814], [0.2337, 0.8138], [0.2945, 0.834], [0.3553, 0.8482], [0.4117, 0.8704]],
      stones: { list: [{ x: 0.5, y: 0.885, w: 0.24 }, { x: 0.5, y: -0.07, w: 0.2 }], tint: "red5", alpha: 0.6, hz: 0.45 },
    },
    /** the ribbon's words keep to the design system's ribbon; `foot`: what the sign leaves under itself */
    ribbon: { tone: "legend", foot: 8 },
    /** the row: the middle chest `mid` × a side one, `gap` between two as drawn, never bigger than `max`, never smaller than `min` */
    chest: { mid: 1.14, gap: 8, max: 168, min: 64, light: "red5", won: "gold4" },
    podium: { wK: 1.1, edge: 6 },
    /** the price on each chest (owner 2026-12-26: «цена в попытках должна быть почти на сундуках»): the dark pocket with a fine gold rim a price has in a button (`plate`; the green pill was refused the same day, the great button alone is green) over the chest's feet, its middle `up` px above the floor
     *  they stand on; `w` at u = 1, never under `minW`, never wider than the chests' step less `between`; a finger has `reach` px more under it */
    tag: { w: 72, /** with a word on it («Бесплатно») */ wide: 98, h: 30, minW: 62, minH: 26, up: 6, between: 14, reach: 14, /** the row's tags with a word stand nearer */ near: 6, plate: { fill: "ink5", alpha: 0.82, rim: "gold5", rimW: 1.5 } },
    /** «В чате» on a bought chest: the price's own box and plate without the rim: nothing to press; from its end to the letters */
    said: { pad: space[2], plate: { fill: "ink5", alpha: 0.6 } },
    /** the great button: the design system's width of a purchase (`cta.wide`), the height of the newbie's two with a price in their pocket; `foot` from the screen's bottom (`footLow` on a low one); `between` two gold frames */
    button: { between: space[2], w: cta.wide.w, h: 76, minH: 60, foot: 30, footLow: 14, lowAt: 600 },
    /** what is left over is shared: `head` of it over the chests, as much over the button; more than `most` px at either is given to the top */
    air: { head: 0.5, most: 72, least: 4 },
    /** the cross at the top right (the win window's): its middle `inset` px in from the right, `top` px down; the base and
     *  the cross pictures' widths, the tap box */
    close: { inset: 12, top: 10, half: 22, base: 44, cross: 20, hit: 52 },
  },
  /** «Скидка сгорит!» (owner 2026-12-26: no fire here, the gaps of the design system): one column as wide as a sheet's button (`cta.main`), its rows one under another, the panel
   *  as tall as they are. `pad`: from the panel's edge to the column, on all four sides alike; `after`: the gap under the number, the title, the line; `between` the two buttons'
   *  gold frames. The frame is as tall as a finger needs (`touch.min`): a button's box is that much taller (uiLook.lampButton.frame.h) */
  ask: {
    column: cta.main.w, pad: space[10], /** the padding where that column would not fit */ narrow: space[5], side: space[3], border: 22, veil: "ink7", veilAlpha: 0.84, zoom: 1.5,
    after: { sum: space[6], title: space[2], line: space[6] }, between: space[2], button: touch.min / uiLook.lampButton.frame.h,
    motion: { inS: time.long2, from: 0.82, outS: time.medium2 },
  },
  /** The discount burns after «Закрыть»: the number from its feet up with tongues round it, the lamps go out and the chests with them, the ribbon says it, the stage goes dark */
  burn: {
    at: 0.12, s: 0.95, ease: "power1.in", flames: { w: 330, h: 230, foot: 26, inS: 0.22, outAt: 0.75, outS: 0.4 },
    light: { tint: "orange5", w: 1.5, h: 1.5, alpha: 0.5 }, word: 0.42, lamps: { at: 0.45, s: 0.45, tint: "red9" }, chests: { at: 0.4, step: 0.07, s: 0.45, tint: "red9", sink: 8 }, tags: 0.2, out: { at: 1.4, s: 0.32 },
    /** sparks that fly off the burning number: so many a second, from its width; their colours, sizes, speeds and lives */
    embers: { rate: 60, art: "pc_spark", tints: ["gold5", "orange4", "red2"], size: [5, 12], up: [70, 190], side: 46, life: [0.6, 1.3], sway: 26 },
  },
  motion: {
    /** a bar of buttons takes a tap once it stands so clear: never one that goes, nor one he cannot read yet; and none for `deaf` s after a purchase: a finger that goes on tapping buys nothing more */
    taps: 0.9, deaf: 0.8,
    /** a bar of buttons swaps in `swap` s (the old one fades, the new one rises); the prices under the chests come in
     *  `tagIn` s, `tagStep` s apart, and go in `tagOut` s when theirs is bought. Their strikes go one at a time, left to
     *  right, then the total on the button (owner 2026-12-21: «с лево на право по очереди … и в конце зачёркивается на
     *  кнопке как итоговая стоимость»; then «слишком быстрая, глаз не успевает»): the next starts only `beat` s after the
     *  new price of the one before has landed. The price being changed steps forward: it grows to `focus.scale` and rises
     *  `focus.lift` px in `focus.inFor` s, and settles back in `focus.outFor` s once its new price is there */
    swap: time.medium3, tagIn: time.medium3, tagStep: time.short2, tagOut: time.medium2, /** the prices while paid tries are on their way: they answer nothing */ tagWait: 0.5, beat: time.medium2,
    focus: { scale: 1.12, lift: -4, inFor: time.medium2, outFor: time.long1, inEase: ease.out, outEase: ease.pop },
    /** the sign comes down on its chains */
    sign: { s: time.xlong2, ease: ease.pop },
    /** the great number slams in, breathes, and leaves when the chests are gone */
    sum: { at: 0.32, from: 2.1, s: time.long1, breath: 0.022, hz: 2.1, out: time.medium3 },
    /** the cross pops in `crossAt` s into the entrance (it flips as the win window's: winLook.motion.close) */
    crossAt: 1,
    /** the page goes as it closes with something bought */
    leave: time.medium4,
    /** a tap throws a chest's lid back in `inS` s with a few sparks, its video leaps out of it, its middle `lift` × the chest's size
     *  over the chest's, on a low screen lower: `clear` px under the sign; another tap shuts it in `outS` s */
    look: { inS: time.long1, outS: time.medium2, lift: 0.68, clear: space[2], sparks: 10, power: 0.7 },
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
