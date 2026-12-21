// The chests of a «Скидка» sector (games/chest/sale.ts): three ruby chests (the ribbon says the percent) on the newbie's
// stage (design/parts/trio.ts gives the stage, the column, the buttons and every move); a tap on a chest shows its
// blurred piece over it, the price under a chest buys that one and «ЗАБРАТЬ ВСЕ 3» the three, and the cross asks «Скидка сгорит —
// точно закрыть?» before the chests go back. Every value of its look that the trio does not give lives here. Sizes in
// screen px (the chest scene's band between the notch and the home bar); seconds.
import { ease, time } from "../tokens";

export const saleLook = {
  layout: {
    /** the chests are ruby (the free ones are gold): the rig is tinted `tint` while closed (white again once it opens), the
     *  light under each `light` */
    chest: { tint: "red3", light: "red5" },
    /** the cross at the top right (the win window's): its middle `inset` px in from the right, `top` px down; the base and
     *  the cross pictures' widths, the tap box */
    close: { inset: 12, top: 10, half: 22, base: 44, cross: 20, hit: 52 },
    /** the price under each chest (owner 2026-12-21: «своя цена под каждым сундуком»; a tap on it buys that chest): a
     *  dark capsule with a gold rim, `h` tall with `pad` px at the ends, its middle `drop` × its height below the chest's box;
     *  chests standing close (a low screen) shrink them to keep `gap` px between two */
    tag: { h: 30, pad: 12, drop: 0.1, gap: 6, fill: "ink4", alpha: 0.92, rim: "gold5", rimW: 2 },
  },
  motion: {
    /** a bar of buttons swaps in `swap` s (the old one fades, the new one rises); the prices under the chests come in
     *  `tagIn` s, `tagStep` s apart, and go in `tagOut` s when theirs is bought. Their strikes go one by one, left to right,
     *  `strikeStep` s apart (a line is drawn before the next starts), then the total on the button (owner 2026-12-21: «с лево
     *  на право по очереди … и в конце зачёркивается на кнопке как итоговая стоимость») */
    swap: time.medium3, tagIn: time.medium3, tagStep: time.short2, tagOut: time.medium2, strikeStep: time.long2,
    /** the cross pops in `crossAt` s into the entrance (it flips as the win window's: winLook.motion.close) */
    crossAt: 1,
    /** the price in a buying button's pocket (games/chest/salePrice.ts), `after` s once its bar has risen: a line strikes
     *  the full price in `line` s, it dims to `dim` and hops to `hop`; `hold` s later it sinks `sink` px shrinking to
     *  `shrink` and fades, and `landAt` s after that the discounted price slams in (fading in for `inFor`), its star
     *  spinning in from `turn` degrees */
    strike: {
      after: time.medium2, line: time.medium3, lineEase: ease.inOut, dim: 0.5, dimFor: time.short4,
      hop: 1.08, hopFor: time.short3, hopEase: ease.out, hold: time.medium3,
      sink: 9, shrink: 0.78, sinkFor: time.medium2, sinkEase: ease.in, landAt: time.short2, inFor: time.short3,
      star: { turn: -120, duration: time.long1, ease: ease.popStrong, turnEase: ease.outStrong },
    },
  },
} as const;
