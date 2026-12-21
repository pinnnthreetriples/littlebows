// The chests of a «Скидка» sector (games/chest/sale.ts): three ruby chests (the ribbon says the percent) on the newbie's
// stage (design/parts/trio.ts gives the stage, the column, the buttons and every move); a tap on a chest shows its
// blurred piece over it, «ЗАБРАТЬ ВСЕ 3» and «ТОЛЬКО ЭТО» buy at the discounted price, and the cross asks «Скидка сгорит —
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
    /** the chest a tap picked («ТОЛЬКО ЭТО» buys it) grows to `pick` of its size, the others stand at `rest` */
    pick: 1.08, rest: 0.94,
  },
  motion: {
    /** a picked chest grows or shrinks back in `pick` s; a bar of buttons swaps in `swap` s (the old one fades, the new one rises) */
    pick: time.medium2, swap: time.medium3,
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
