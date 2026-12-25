// Where everything of the discount's page stands, for any window: the number under the arch with its ribbon, the chests on their podium, a price button under each, the great button at
// the foot; what is left over lies between them. Pure numbers, no drawing. What the newbie's chests share with it (stage, rig, moves) reads the same fields: trioLayout.ts.
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { Ribbon } from "../../ui/pixi/ribbon";
import type { Box, TrioLayout } from "./trioLayout";

const L = saleLook.layout, C = L.chest, T = trioLook.layout, R = T.chest, P = T.podium;

export interface SaleLayout extends TrioLayout {
  /** the share of its full size everything has on this screen */
  u: number;
  sum: { y: number; k: number };
  /** the price buttons: their middles, their size */
  tags: Box[];
}

/** `sumWide`: how wide the great number is at zoom 1 */
export function saleLayout(W: number, H: number, sumWide: number): SaleLayout {
  const cx = W / 2, u = Math.max(L.of.least, Math.min(L.of.most, W / L.of.w, H / L.of.h)), grid = W - 2 * L.side;
  // the foot
  const B = L.button, h = Math.max(B.minH, B.h * u), w = Math.min(grid, B.w * Math.max(1, u)), foot = H < B.lowAt ? B.footLow : B.foot * u;
  const all: Box = { x: cx, y: H - foot - h / 2, w, h }, upper: Box = { ...all, y: all.y - h };
  // the head
  const sumY = L.sum.crown + L.sum.gap * u + (L.sum.h * u) / 2, rk = Math.max(L.ribbon.minK, L.ribbon.k * u);
  const titleY = sumY + (L.sum.h * u) / 2 + L.ribbon.dy * rk, headFoot = titleY + L.ribbon.foot * rk;
  // the row: as wide as the grid gives, or as high as is left
  const tagH = Math.max(L.tag.minH, L.tag.h * u), gapT = L.tag.gap * u, gap = C.gap * u, per = 2 + C.mid;
  const over = (c: number): number => { // the row's drawn width → the podium's scale
    return ((c * R.wK * per + 2 * gap) * L.podium.wK) / P.w;
  };
  const tall = (c: number): number => c * C.mid * (R.topK + R.baseK) + (P.stand + P.below) * over(c) + gapT + tagH;
  const room = all.y - h / 2 - headFoot;
  let c = Math.min(C.max, (grid - 2 * L.podium.edge - 2 * gap) / (R.wK * per));
  // (its height grows straight with its size)
  const fixed = tall(0), slope = tall(1) - fixed;
  c = Math.max(C.min, Math.min(c, (room - 2 * L.air.least - fixed) / slope));
  const free = Math.max(0, room - tall(c)), above = Math.min(L.air.most * u, free * L.air.head), below = Math.min(L.air.most * u, free - above), spare = free - above - below;
  // what is still left makes the number greater, and what that leaves lowers the head
  const sumW = sumWide * L.sum.zoom * u, grown = Math.max(1, Math.min(L.sum.grow, (W - 2 * L.sum.side) / sumW, 1 + spare / (L.sum.h * u))), down = spare - (grown - 1) * L.sum.h * u;
  const midY = sumY + down + ((grown - 1) * L.sum.h * u) / 2, K = L.sum.lamps;
  const sumK = midY - (L.sum.h * u * grown) / 2 < K.foot ? Math.min(u * grown, K.room / (sumWide * L.sum.zoom)) : u * grown;
  const m = c * C.mid, dx = ((c + m) * R.wK) / 2 + gap, rowW = c * R.wK * per + 2 * gap, pk = over(c);
  const base = headFoot + spare + above + m * (R.topK + R.baseK);
  const sizes = [c, m, c], at = sizes.map((s, i) => ({ x: cx + (i - 1) * dx, y: base - s * R.baseK }));
  const podium = { x: cx, y: base + P.stand * pk, k: pk }, tagY = base + (P.stand + P.below) * pk + gapT + tagH / 2;
  const tagW = Math.min(L.tag.w * Math.max(1, u), dx - L.tag.between);
  return {
    u, rk, ribbonY: titleY + spare - Ribbon.mid.y * rk, hintY: 0, sizes, at, base, rowW, podium, sell: all, all, exits: { upper, lower: all }, resultY: tagY,
    sum: { y: midY, k: sumK }, tags: at.map(({ x }) => ({ x, y: tagY, w: tagW, h: tagH })),
  };
}
