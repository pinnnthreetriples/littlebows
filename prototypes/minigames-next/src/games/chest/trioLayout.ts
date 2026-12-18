// Where everything of the three chests' screen stands (games/chest/trio.ts), for any window: the column «ribbon → bubble
// → chests on the podium → buttons» at equal steps, the chests as big as the grid allows. Pure numbers, no drawing.
import { trioLook } from "../../design/parts/trio";
import { uiLook } from "../../design/parts/ui";

const L = trioLook.layout, C = L.chest, D = L.buttons, P = L.podium, B = uiLook.bubble;

/** a part's middle and size */
export interface Box { x: number; y: number; w: number; h: number }
export interface TrioLayout {
  /** the ribbon's scale and top; the bubble's top */
  rk: number; ribbonY: number; hintY: number;
  /** the chests' sizes (rig units → px), centres; the line their boxes stand on; the row's drawn width */
  sizes: number[]; at: { x: number; y: number }[]; base: number; rowW: number;
  /** the podium's centre and scale */
  podium: { x: number; y: number; k: number };
  /** the two choices («ПРОДАТЬ», «ОТКРЫТЬ ВСЕ»), the way on after them (the upper one, the lower one), the line of the outcome */
  sell: Box; all: Box; exits: { upper: Box; lower: Box }; resultY: number;
}

/** the choices, the way on, and the top edge of the block */
function buttons(W: number, H: number) {
  const grid = W - 2 * L.side, edge = Math.max(D.edgeMin, Math.min(D.edge, H * D.edgeK)), bottom = H - edge;
  const w = Math.min(grid, D.w), hm = Math.min(D.h, Math.max(D.hMin, H * D.hK)), hs = Math.max(D.subMin, Math.round(hm * D.subK));
  const sell = { x: W / 2, y: bottom - hs / 2, w: w * D.subW, h: hs }, all = { x: W / 2, y: bottom - hs - D.gap - hm / 2, w, h: hm };
  // the way on after the choice: the same two places, both at the main one's width
  const exits = { upper: all, lower: { ...sell, w } };
  return { sell, all, exits, top: all.y - hm / 2 };
}

/** the row of chests for a side chest of size `c`: sizes, x offsets, drawn width, height from the crown to the podium */
function row(c: number) {
  const m = c * C.mid, ws = c * C.wK, wm = m * C.wK, rowW = 2 * ws + wm - 2 * C.lap * ws;
  const dx = wm / 2 + ws / 2 - C.lap * ws, pk = (rowW * P.wK) / P.w;
  return { sizes: [c, m, c], dx: [-dx, 0, dx], rowW, pk, h: m * (C.topK + C.baseK) - C.forward + P.below * pk };
}

export function trioLayout(W: number, H: number): TrioLayout {
  const btn = buttons(W, H), cx = W / 2;
  const blockTop = btn.top;
  const hintH = B.tip.h + B.tip.below;
  const rk = Math.max(L.ribbon.minK, Math.min(L.ribbon.k, (W - L.side) / L.ribbon.w));
  const rh = L.ribbon.h * rk, unit = row(1);
  const cWide = (W - 2 * L.side) / unit.rowW;
  // a roomy screen keeps the arch's crown clear and steps of `stepMin` at least; a short one packs tight
  const fit = (top: number, step: number) => {
    const room = blockTop - L.result.reserve - top - rh - hintH - 3 * step;
    const cTall = (room + C.forward) / (unit.h + C.forward);
    return { top, c: Math.min(C.max, cWide, H * C.hK, cTall) };
  };
  let f = fit(Math.min(L.top, H * L.topK), L.stepMin);
  if (f.c < C.min) f = fit(L.tightTop, L.tightStep);
  const r = row(f.c);
  // the steps: equal; a roomy screen gives the arch above the ribbon one step too (no hole over the column), up to
  // stepMax each, and what is still left goes above as well
  const spare = blockTop - L.result.reserve - f.top - rh - hintH - r.h;
  const step = Math.max(L.tightStep, Math.min(L.stepMax, Math.max(Math.min(spare / 3, L.stepMin), spare / 4)));
  const y0 = f.top + spare - 3 * step;
  const hintY = y0 + rh + step, midTop = hintY + hintH + step;
  const base = midTop + r.sizes[1] * (C.topK + C.baseK) - C.forward;
  const at = r.dx.map((dx, i) => ({ x: cx + dx, y: base + (i === 1 ? C.forward : 0) - r.sizes[i] * C.baseK }));
  const podium = { x: cx, y: base + P.stand * r.pk, k: r.pk };
  // in its room over the buttons; a low screen packs the podium into that room, so the line goes down clear of its rim
  // (after a choice the upper button's frame starts lower than its box)
  const resultY = Math.max(blockTop - L.result.reserve / 2, podium.y + P.below * r.pk + L.result.clear);
  return { rk, ribbonY: y0, hintY, sizes: r.sizes, at, base, rowW: r.rowW, podium, sell: btn.sell, all: btn.all, exits: btn.exits, resultY };
}
