// Where everything of the discount's page stands, for any window: the hanging sign with its ribbon and the number, the chests on their podium with a price on each, the great button at
// the foot; what is left over lies between them. Pure numbers, no drawing.
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { uiLook } from "../../design/parts/ui";

const L = saleLook.layout, C = L.chest, T = trioLook.layout, R = T.chest, P = T.podium;

/** a part's middle and size */
export interface Box { x: number; y: number; w: number; h: number }
export interface SaleLayout {
  /** the share of its full size everything has on this screen */
  u: number;
  /** the chests' sizes (rig units → px), centres; the row's drawn width */
  sizes: number[]; at: { x: number; y: number }[]; rowW: number;
  /** the podium's centre and scale */
  podium: { x: number; y: number; k: number };
  /** the great button; the one under it (the same place, if there is none) */
  all: Box; lower: Box;
  /** the ribbon's scale */
  rk: number; ribbonY: number;
  /** the hanging sign: the top of its picture, its size, its scale, whether there is room for its crown; `ribbonY`: the middle of its ribbon's title */
  sign: { y: number; w: number; h: number; k: number; crown: boolean };
  sum: { y: number; k: number };
  /** the prices: their middles, their size; `foot`: how far down a finger finds the chest its price stands on */
  tags: Box[]; foot: number;
}

/** `sumWide`: how wide the great number is at zoom 1; `two`: a second button stands under the great one (a won video: «Продать», then the way out), beside it in a low wide window */
export function saleLayout(W: number, H: number, sumWide: number, two = false): SaleLayout {
  const cx = W / 2, u = Math.max(L.of.least, Math.min(L.of.most, W / L.of.w, H / L.of.h)), grid = W - 2 * L.side;
  // the foot
  const B = L.button, h = Math.max(B.minH, B.h * u), w = Math.min(grid, B.w * Math.max(1, u)), foot = H < B.lowAt ? B.footLow : B.foot * u;
  // (two frames stand `between` apart: a button's box is taller than its gold frame)
  const row = two && H < B.lowAt && grid >= 2 * B.w + B.between, side = row ? (w + B.between) / 2 : 0;
  const lower: Box = { x: cx + side, y: H - foot - h / 2, w, h }, all: Box = two ? { ...lower, x: cx - side, y: row ? lower.y : lower.y - h * uiLook.lampButton.frame.h - B.between } : lower;
  // the row: as wide as the grid gives, or as high as is left
  const tagH = Math.max(L.tag.minH, L.tag.h * u), gap = C.gap * u, per = 2 + C.mid;
  const over = (c: number): number => { // the row's drawn width → the podium's scale
    return ((c * R.wK * per + 2 * gap) * L.podium.wK) / P.w;
  };
  const tall = (c: number): number => c * C.mid * (R.topK + R.baseK) + (P.stand + P.below) * over(c);
  // the sign: its crown under the screen's top, the ribbon and the number in it. On a low window it gives way to the smallest chests: first its crown goes, then it shrinks
  const N = L.sign, most = Math.min((W - 2 * N.side) / N.w, u), left = all.y - h / 2 - N.top - L.ribbon.foot * u - 2 * L.air.least - tall(C.min);
  const tallK = N.w * N.ratio, seatK = N.crown.w * N.crown.ratio - N.crown.sink, crown = left >= (tallK + seatK) * most, crownK = crown ? seatK : 0;
  const k = Math.min(most, Math.max(N.least, left / (tallK + crownK))), signW = N.w * k, signH = signW * N.ratio;
  const signY = N.top + crownK * k, headFoot = signY + signH + L.ribbon.foot * u;
  const room = all.y - h / 2 - headFoot;
  let c = Math.min(C.max, (grid - 2 * L.podium.edge - 2 * gap) / (R.wK * per));
  // (its height grows straight with its size)
  const fixed = tall(0), slope = tall(1) - fixed;
  c = Math.max(C.min, Math.min(c, (room - 2 * L.air.least - fixed) / slope));
  const free = Math.max(0, room - tall(c)), above = Math.min(L.air.most * u, free * L.air.head), below = Math.min(L.air.most * u, free - above), spare = free - above - below;
  // the rest lets the sign down on its chains
  const top = signY + spare;
  // (the smallest chests stand wider apart, for a price under each)
  const m = c * C.mid, dx = Math.max(((c + m) * R.wK) / 2 + gap, L.tag.minW + L.tag.between), rowW = 2 * dx + c * R.wK, pk = (rowW * L.podium.wK) / P.w;
  const base = headFoot + spare + above + m * (R.topK + R.baseK);
  const sizes = [c, m, c], at = sizes.map((s, i) => ({ x: cx + (i - 1) * dx, y: base - s * R.baseK }));
  const podium = { x: cx, y: base + P.stand * pk, k: pk }, tagY = base - L.tag.up * u;
  const tagW = Math.min(Math.max(L.tag.minW, (two ? L.tag.wide : L.tag.w) * u), dx - (two ? L.tag.near : L.tag.between));
  return {
    u, rk: N.ribbon.k * k, ribbonY: top + N.ribbon.y * signH, sizes, at, rowW, podium, all, lower,
    sign: { y: top, w: signW, h: signH, k, crown },
    sum: { y: top + N.sum.y * signH, k: Math.min((N.sum.w * signW) / (sumWide * N.sum.zoom), (N.sum.h * signH) / N.sum.cap) }, tags: at.map(({ x }) => ({ x, y: tagY, w: tagW, h: tagH })),
    foot: Math.min(tagY + tagH / 2 + L.tag.reach, all.y - h / 2),
  };
}
