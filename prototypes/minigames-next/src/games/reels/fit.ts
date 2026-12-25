// Where the theatre of «Барабаны» stands on a screen, and its two corner buttons: the reels and the discount's page of the other games (games/sale/stand.ts) stand alike.
import type { Layout } from "../../core/layout";
import { reelsLook } from "../../design/parts/reels";
import { topLook } from "../../design/parts/reelsTop";
import { uiLook } from "../../design/parts/ui";

const S = reelsLook.stage;
/** its corner on the screen, its height, px; `s`: px a unit */
export interface Seat { x: number; y: number; h: number; s: number }
export function seatOf(l: Layout): Seat {
  const y = l.safe.top, h = l.height - y - Math.max(0, l.safe.bottom - S.foot), s = Math.min(l.width, h * S.ratio) / S.w;
  return { x: (l.width - S.w * s) / 2, y, h, s };
}
/** the way back's corner button and the one across from it, their height, px of the screen */
export function corners(l: Layout, { y, s }: Seat): { back: number; across: number; y: number } {
  const BK = topLook.back, one = (S.w * s) / BK.of, side = Math.max(BK.x * one, uiLook.back.size / 2 + BK.air), back = l.rtl ? l.width - side : side;
  return { back, across: l.width - back, y: y + (l.safe.top > 0 ? BK.under : Math.max(BK.y * one, side)) };
}
/** the discount's cross, units of the stage: on a wide screen it does not hang alone in the far corner */
export function crossAt(l: Layout, seat: Seat): { x: number; y: number } {
  const { aside } = reelsLook.sale.cross, at = corners(l, seat);
  return { x: Math.max(-aside, Math.min(S.w + aside, (at.across - seat.x) / seat.s)), y: (at.y - seat.y) / seat.s };
}
