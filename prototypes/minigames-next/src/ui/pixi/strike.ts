// The line that strikes out an old price (owner 2026-12-17, the discount window; 2026-12-18 the «не хватает звёзд» sheet too): a thin
// bar with round ends, a dark edge, its body shaded top to bottom and a thin light line along its top (design/parts/win.ts price.strike).
import { Sprite, type Texture } from "pixi.js";
import { winLook } from "../../design/parts/win";
import { rgba } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { atlasPiece } from "./atlas";

const P = winLook.discount.price, S = P.strike;

/** one picture per length, in whole px: a price struck at every opening takes no more room in the atlas and nothing goes to the card again */
const bars = new Map<number, Texture>();

/** The bar across a price `width` wide, anchored at its left end and leaning; centred on the price's middle at (0, 0). */
export function strikeBar(width: number): Sprite {
  const sw = Math.round(width) + 2 * P.strikeOver, e = S.edge, H = S.h + 2 * e, W = sw + 2 * e;
  const t = bars.get(W) ?? atlasPiece(W, H, (c) => {
    c.beginPath();
    c.roundRect(0, 0, W, H, H / 2);
    c.fillStyle = rgba(S.outline, 1);
    c.fill();
    const g = c.createLinearGradient(0, e, 0, e + S.h);
    for (const [at, col] of S.shade) g.addColorStop(at, rgba(col, 1));
    c.beginPath();
    c.roundRect(e, e, sw, S.h, S.h / 2);
    c.fillStyle = g;
    c.fill();
    c.beginPath();
    c.moveTo(e + S.h / 2, e + S.gloss.inset);
    c.lineTo(e + sw - S.h / 2, e + S.gloss.inset);
    c.lineCap = "round";
    c.lineWidth = S.gloss.w;
    c.strokeStyle = rgba("white", S.gloss.alpha);
    c.stroke();
  });
  bars.set(W, t);
  const bar = new Sprite(t);
  // it grows from its lower left end, leaning across the price's middle
  const turn = S.turn * D2R;
  bar.label = "strike";
  bar.anchor.set(0, 0.5);
  bar.rotation = turn;
  bar.position.set((-W / 2) * Math.cos(turn), P.strikeY - (W / 2) * Math.sin(turn));
  return bar;
}
