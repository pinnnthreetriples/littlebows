// The chests of a «Скидка» sector (games/chest/sale.ts): three ruby chests, each with its «−N%» tag, on the newbie's
// stage (design/parts/trio.ts gives the stage, the column, the buttons and every move); a tap on a chest shows its
// blurred piece over it, «ЗАБРАТЬ ВСЕ 3» and «ТОЛЬКО ЭТО» buy at the discounted price, and the cross asks «Скидка сгорит —
// точно закрыть?» before the chests go back. Every value of its look that the trio does not give lives here. Sizes in
// screen px (the chest scene's band between the notch and the home bar); seconds.
import { time } from "../tokens";

export const saleLook = {
  layout: {
    /** the chests are ruby (the free ones are gold): the rig is tinted `tint` while closed (white again once it opens), the
     *  light under each `light` */
    chest: { tint: "red3", light: "red5" },
    /** the «−N%» tag on the front of each chest (clear of its neighbours): its middle `x`, `y` × the chest's size from the chest's middle, turned
     *  `turn` radians, only on a chest drawn `room` times as wide as it (small chests of a short screen
     *  have none: the ribbon and the price say the percent); a dark capsule with a gold rim (`pad` px of room at the ends, `h` tall) round the gold number */
    tag: { x: 0, y: 0.27, turn: -0.09, room: 1.5, h: 28, pad: 9, fill: "ink4", alpha: 0.92, rim: "gold5", rimW: 1.5 },
    /** the line of the price over the buttons: the full price struck out (at `oldAlpha`), the discounted one, «за видео»;
     *  `gap` px between them */
    price: { gap: 8, oldAlpha: 0.72 },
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
  },
} as const;
