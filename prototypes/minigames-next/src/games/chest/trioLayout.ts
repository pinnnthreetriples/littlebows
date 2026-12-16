// Where everything of the three chests' screen stands (games/chest/trio.ts), for any window: the column «ribbon → bubble
// → chests on the podium → buttons» at equal steps, the chests as big as the grid allows. Pure numbers, no drawing.
import { trioLook } from "../../design/parts/trio";
import { uiLook } from "../../design/parts/ui";
import { typeSet } from "../../design/type-set";
import { measure } from "../../ui/pixi/sticker";

const L = trioLook.layout, C = L.chest, D = L.buttons, P = L.podium, B = uiLook.bubble;

export interface Spot { x: number; y: number; w: number }
export interface TrioLayout {
  /** the ribbon's scale and top; the bubble's top */
  rk: number; ribbonY: number; hintY: number;
  /** the chests' sizes (rig units → px), centres; the line their boxes stand on; the row's drawn width */
  sizes: number[]; at: { x: number; y: number }[]; base: number; rowW: number;
  /** the podium's centre and scale */
  podium: { x: number; y: number; k: number };
  /** the buttons: «ПРОДАТЬ», «ОТКРЫТЬ ВСЕ», their height; stacked or side by side; the line of the outcome */
  sell: Spot; all: Spot; h: number; stacked: boolean; resultY: number;
}

const wordW = (text: string) => measure(text, "btn");

/** the badges' centre above a button's middle: their bottom edge stands `gap` above the word's top, so a badge never covers a
 *  letter, whatever the button's height; they straddle the button's top edge */
export const badgeDy = (): number => -(typeSet.btn.size / 2 + L.badge.gap + uiLook.tag.h / 2);

/** the buttons and the top edge of their block (the badges stick out above them) */
function buttons(W: number, H: number, sellText: string, allText: string) {
  const grid = W - 2 * L.side, h = Math.min(D.h, Math.max(D.hMin, H * D.hK));
  // a button's word lies on its glass, between the gold frame's star ends, at most `word` of the glass's width
  const F = uiLook.lampButton.frame, ends = 2 * F.glassX * F.h * h;
  const need = [wordW(sellText), wordW(allText)].map((w) => w / F.word + ends);
  const y = H - Math.max(D.bottomMin, Math.min(D.bottom, H * D.bottomK));
  // the badges' top (they stick out above the buttons)
  const pill = (cy: number) => Math.min(cy - h / 2, cy + badgeDy() - uiLook.tag.h / 2);
  const row = Math.min(grid, D.rowMax) - D.gap;
  if (need[0] + need[1] <= row) {
    const wa = Math.min(row - need[0], Math.max(need[1], row * D.greenK)), ws = row - wa, x0 = W / 2 - (row + D.gap) / 2;
    return { h, stacked: false, sell: { x: x0 + ws / 2, y, w: ws }, all: { x: x0 + ws + D.gap + wa / 2, y, w: wa }, top: pill(y) };
  }
  const w = Math.min(grid, D.stackW), up = y - h - D.stackGap;
  return { h, stacked: true, sell: { x: W / 2, y, w }, all: { x: W / 2, y: up, w }, top: pill(up) };
}

/** the row of chests for a side chest of size `c`: sizes, x offsets, drawn width, height from the crown to the podium */
function row(c: number) {
  const m = c * C.mid, ws = c * C.wK, wm = m * C.wK, rowW = 2 * ws + wm - 2 * C.lap * ws;
  const dx = wm / 2 + ws / 2 - C.lap * ws, pk = (rowW * P.wK) / P.w;
  return { sizes: [c, m, c], dx: [-dx, 0, dx], rowW, pk, h: m * (C.topK + C.baseK) - C.forward + P.below * pk };
}

export function trioLayout(W: number, H: number, sellText: string, allText: string): TrioLayout {
  const btn = buttons(W, H, sellText, allText), cx = W / 2;
  const hintH = B.tip.h + B.tail.h;
  const rk = Math.max(L.ribbon.minK, Math.min(L.ribbon.k, (W - L.side) / L.ribbon.w));
  const rh = L.ribbon.h * rk, unit = row(1);
  const cWide = (W - 2 * L.side) / unit.rowW;
  // a roomy screen keeps the arch's crown clear and steps of `stepMin` at least; a short one packs tight
  const fit = (top: number, step: number) => {
    const room = btn.top - top - rh - hintH - 3 * step;
    const cTall = (room + C.forward) / (unit.h + C.forward);
    return { top, c: Math.min(C.max, cWide, H * C.hK, cTall) };
  };
  let f = fit(Math.min(L.top, H * L.topK), L.stepMin);
  if (f.c < C.min) f = fit(L.tightTop, L.tightStep);
  const r = row(f.c);
  // the steps: equal; a roomy screen gives the arch above the ribbon one step too (no hole over the column), up to
  // stepMax each, and what is still left goes above as well
  const spare = btn.top - f.top - rh - hintH - r.h;
  const step = Math.max(L.tightStep, Math.min(L.stepMax, Math.max(Math.min(spare / 3, L.stepMin), spare / 4)));
  const y0 = f.top + spare - 3 * step;
  const hintY = y0 + rh + step, midTop = hintY + hintH + step;
  const base = midTop + r.sizes[1] * (C.topK + C.baseK) - C.forward;
  const at = r.dx.map((dx, i) => ({ x: cx + dx, y: base + (i === 1 ? C.forward : 0) - r.sizes[i] * C.baseK }));
  const podium = { x: cx, y: base + P.stand * r.pk, k: r.pk };
  const resultY = Math.min(base + P.below * r.pk + L.result.dy, btn.sell.y - btn.h / 2 - L.result.h);
  return { rk, ribbonY: y0, hintY, sizes: r.sizes, at, base, rowW: r.rowW, podium, sell: btn.sell, all: btn.all, h: btn.h, stacked: btn.stacked, resultY };
}
