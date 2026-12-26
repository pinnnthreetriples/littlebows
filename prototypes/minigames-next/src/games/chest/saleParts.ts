// The pieces of the discount's page (games/chest/sale.ts): the price buttons on the chests, the great button of each moment
// (their price turns into the discounted one: salePrice.ts) and the cross. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { legible } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { winLook } from "../../design/parts/win";
import { plate } from "../../ui/pixi/frames";
import { screenHit } from "../../ui/pixi/hit";
import { pressable, sharpPic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { num } from "../../services/i18n";
import { Price } from "../../ui/pixi/starLine";
import { letterSize, Sticker } from "../../ui/pixi/sticker";
import { tk } from "./common";
import type { Box, SaleLayout } from "./saleLayout";
import { SwapPrice } from "./salePrice";
import { keyLine, pocketButton } from "./trioParts";

const S = saleLook.layout;

/** a great button, shown and hidden as one with what is on it */
export interface Bar { bar: Container; lamps: LampButton[]; prices?: SwapPrice[] }

const bar = (label: string, b: LampButton, prices?: SwapPrice[]): Bar => {
  const c = new Container({ label });
  c.addChild(b);
  return { bar: c, lamps: [b], prices };
};
/** «Забрать все», of what is left «Забрать эти» or, of the last one, «Забрать это» (owner 2026-12-26), with its price in the button's pocket */
export function buyBar(lay: SaleLayout, full: number, unit: number, left: number, first: boolean, fn: () => void, n = left): Bar {
  const price = new SwapPrice(full * left, unit * left), key = first ? "sale.all" : "sale.rest";
  return bar("saleBuy", pocketButton(tk(key, { n }), lay.all, false, price, fn, tk(`${key}.short`)), [price]);
}
/** The same for a won video whose first chest is still free: one of the three costs nothing (no pocket), the others `unit` each. */
export function giftBar(lay: SaleLayout, unit: number, n: number, first: boolean, fn: () => void): Bar {
  if (n > 1) return buyBar(lay, unit, unit, n - 1, first, fn, n);
  const { x, y, w, h } = lay.all, b = new LampButton(tk("sale.rest", { n }), w, { onTap: fn, h });
  b.position.set(x, y);
  return bar("saleBuy", b);
}
/** the violet button under the great one: «Продать» with the key it gives, then the way out */
export function underBar(lay: SaleLayout, word: string, key: boolean, fn: () => void): Bar {
  const { x, y, w, h } = lay.lower;
  if (key) return bar("saleUnder", pocketButton(word, lay.lower, true, keyLine(), fn));
  const b = new LampButton(word, w, { violet: true, onTap: fn, h });
  b.position.set(x, y);
  return bar("saleUnder", b);
}
/** nothing is left to buy: the way out */
export function doneBar(lay: SaleLayout, word: string, fn: () => void): Bar {
  const { x, y, w, h } = lay.lower, b = new LampButton(word, w, { onTap: fn, h });
  b.position.set(x, y);
  return bar("saleDone", b);
}

/** the price on one chest: a tap opens the chest, as one on the chest itself */
export interface Tag { node: Container; price: SwapPrice; free: Container | null }
function costless(free: string, room: number): Container {
  const word = new Sticker({ text: free, role: "hot" }), k = Math.min(1, room / word.textWidth);
  if (letterSize("hot") * k >= legible.px) return word.scale.set(k), word;
  word.destroy();
  return new Price(num(0), "numS", { tries: true });
}
/** a button over each chest's feet, the full price on it turning into the discounted one; `free`: the word that stands there while the chest costs nothing; a price of 0 where it could not be read */
export function priceTags(lay: SaleLayout, full: number, unit: number, onTap: (i: number) => void, free?: string): Tag[] {
  return lay.tags.map(({ x, y, w, h }, i) => {
    const price = new SwapPrice(full, unit), node = new Container({ label: `saleTag-${i}` });
    const back = plate(w, h, S.tag.plate);
    back.position.set(-w / 2, -h / 2);
    price.node.scale.set(Math.min(1.25, (w - 2 * uiLook.tag.pad) / price.w)); // not-look: the numbers grow with their button
    node.addChild(back, price.node);
    const word = free ? costless(free, w - 2 * S.said.pad) : null;
    if (word) node.addChild(word);
    node.position.set(x, y);
    pressable(node, () => onTap(i));
    screenHit(node, { x: -w / 2, y: -h / 2, w, h }, { x: S.tag.between / 2, y: S.tag.reach });
    return { node, price, free: word };
  });
}

/** «В чате» on a bought chest, in the place of its price */
export function saidTag(text: string, { w, h }: Box): Container {
  const c = new Container({ label: "saleSaid" }), bg = plate(w, h, S.said.plate);
  bg.position.set(-w / 2, -h / 2);
  c.addChild(bg, new Sticker({ text, role: "hot", fit: w - 2 * S.said.pad }));
  return c;
}

/** the win window's cross at the top right of a screen `W` wide; its × flips now and then */
export function cross(W: number, onTap: () => void): { node: Container; flip: gsap.core.Tween } {
  const C = S.close, node = new Container({ label: "saleClose" });
  const x = sharpPic("cx_x", C.cross);
  node.addChild(sharpPic("cx_base", C.base), x);
  node.position.set(W - C.inset - C.half, C.top + C.half);
  pressable(node, onTap, { hit: { x: -C.hit / 2, y: -C.hit / 2, w: C.hit, h: C.hit } });
  const flip = gsap.to(x.scale, { x: -x.scale.x, ...winLook.motion.close.flip, repeat: -1, yoyo: true });
  return { node, flip };
}
