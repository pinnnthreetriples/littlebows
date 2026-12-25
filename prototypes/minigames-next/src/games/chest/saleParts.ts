// The pieces of the discount's page (games/chest/sale.ts) that the newbie's trio does not have: its wine-red back, the price buttons under the chests, the great button of each moment
// (their price turns into the discounted one: salePrice.ts) and the cross. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { uiLook } from "../../design/parts/ui";
import { winLook } from "../../design/parts/win";
import { palette, touch } from "../../design/tokens";
import { glow } from "../../fx/textures";
import { pill } from "../../screens/sheets/parts";
import { screenHit } from "../../ui/pixi/hit";
import { pressable, sharpPic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { tk } from "./common";
import type { SaleLayout } from "./saleLayout";
import { SwapPrice } from "./salePrice";
import { pocketButton } from "./trioParts";

const S = saleLook.layout;

/** a great button, shown and hidden as one with what is on it */
export interface Bar { bar: Container; lamps: LampButton[]; prices?: SwapPrice[] }

/** the warm light behind it all, on the page's own dark (the shade of the deck: open.ts) */
export function backLight(W: number, lay: SaleLayout): Sprite {
  const B = saleLook.back, s = new Sprite(glow());
  s.anchor.set(0.5);
  s.tint = palette[B.light];
  s.alpha = B.lightAlpha;
  s.setSize(W * B.lightW, lay.base * B.lightH);
  s.position.set(W / 2, lay.at[1].y);
  return s;
}

const bar = (label: string, b: LampButton, prices?: SwapPrice[]): Bar => {
  const c = new Container({ label });
  c.addChild(b);
  return { bar: c, lamps: [b], prices };
};
/** «Забрать все 3», after one was bought «Забрать ещё 2»: what is left, with its price in the button's pocket */
export function buyBar(lay: SaleLayout, full: number, unit: number, left: number, first: boolean, fn: () => void): Bar {
  const price = new SwapPrice(full * left, unit * left), key = first ? "sale.all" : "sale.rest";
  return bar("saleBuy", pocketButton(tk(key, { n: left }), lay.all, false, price, fn, tk(`${key}.short`, { n: left })), [price]);
}
/** nothing is left to buy: the way out */
export function doneBar(lay: SaleLayout, word: string, fn: () => void): Bar {
  const { x, y, w, h } = lay.all, b = new LampButton(word, w, { onTap: fn, h });
  b.position.set(x, y);
  return bar("saleDone", b);
}

/** the price under one chest: a tap buys it */
export interface Tag { node: Container; price: SwapPrice }
/** a button under each chest, the full price on it turning into the discounted one */
export function priceTags(lay: SaleLayout, full: number, unit: number, onTap: (i: number) => void): Tag[] {
  return lay.tags.map(({ x, y, w, h }, i) => {
    const price = new SwapPrice(full, unit), node = new Container({ label: `saleTag-${i}` });
    const back = pill(w, h, "cap");
    back.position.set(-w / 2, -h / 2);
    price.node.scale.set(Math.min(1.25, (w - 2 * uiLook.tag.pad) / price.w)); // not-look: the numbers grow with their button
    node.addChild(back, price.node);
    node.position.set(x, y);
    pressable(node, () => onTap(i));
    screenHit(node, { x: -w / 2, y: -h / 2, w, h }, { x: S.tag.between / 2, y: [S.tag.gap, touch.gap] });
    return { node, price };
  });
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
