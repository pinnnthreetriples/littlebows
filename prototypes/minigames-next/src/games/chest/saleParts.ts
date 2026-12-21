// The pieces of the sale's screen (games/chest/sale.ts) that the newbie's trio does not have: the ruby look of a chest
// (no tag: the ribbon says the percent), the buying buttons (their price turns into the discounted one: salePrice.ts), the bars of lamp buttons for
// each moment (buy, the other two, the soft «закрыть?») and the cross. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { winLook } from "../../design/parts/win";
import { palette } from "../../design/tokens";
import { pressable, sharpPic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { tk } from "./common";
import { backWords } from "./from";
import { SwapPrice } from "./salePrice";
import { pocketButton, type Chest } from "./trioParts";
import type { Box, TrioLayout } from "./trioLayout";

const S = saleLook.layout;

/** a bar of lamp buttons, shown and hidden as one */
export interface Bar { bar: Container; lamps: LampButton[]; prices?: SwapPrice[] }

/** The chests turn ruby (the ribbon says the percent: no tag on them, owner 2026-12-21) */
export function rubyChests(row: Chest[]): void {
  for (const c of row) {
    c.rig.tint = palette[S.chest.tint];
    c.light.tint = palette[S.chest.light];
  }
}

/** the chest is gold again once it opens: its heap, coins and light are the free chest's */
export function ungild(c: Chest): void {
  c.rig.tint = palette.white;
}

/** a buying button: what it costs in its pocket, the full price turning into the discounted one (salePrice.ts) */
function buyButton(text: string, box: Box, violet: boolean, full: number, now: number, fn: () => void): { b: LampButton; price: SwapPrice } {
  const price = new SwapPrice(full, now);
  return { b: pocketButton(text, box, violet, price, fn), price };
}

function plain(text: string, at: { x: number; y: number; w: number; h: number }, violet: boolean, fn: () => void): LampButton {
  const b = new LampButton(text, at.w, { violet, onTap: fn, h: at.h });
  b.position.set(at.x, at.y);
  return b;
}
function bar(label: string, ...lamps: LampButton[]): Bar {
  const c = new Container({ label });
  c.addChild(...lamps);
  return { bar: c, lamps };
}

/** before a purchase: «ЗАБРАТЬ ВСЕ 3» (green, the three's price in it) and, once a chest is picked, «ТОЛЬКО ЭТО» (violet,
 *  one's price); `one` is the lower button, hidden until then */
export function buyBar(lay: TrioLayout, full: number, unit: number, count: number, onAll: () => void, onOne: () => void): Bar & { one: LampButton; onePrice: SwapPrice } {
  const all = buyButton(tk("sale.all", { n: count }), lay.all, false, full * count, unit * count, onAll);
  const one = buyButton(tk("sale.one"), lay.sell, true, full, unit, onOne);
  return { ...bar("saleBuy", one.b, all.b), prices: [all.price], one: one.b, onePrice: one.price };
}

/** after one was bought: «ЗАБРАТЬ ЕЩЁ 2» (green, their price) and «К КОЛЕСУ» (violet: they go back) */
export function restBar(lay: TrioLayout, full: number, unit: number, left: number, onRest: () => void, onWheel: () => void): Bar {
  const take = buyButton(tk("sale.rest", { n: left }), lay.all, false, full * left, unit * left, onRest);
  return { ...bar("saleRest", plain(tk(backWords().full), lay.exits.lower, true, onWheel), take.b), prices: [take.price] };
}

/** «Скидка сгорит — точно закрыть?»: «ОСТАТЬСЯ» (green, above) and «ЗАКРЫТЬ» (violet) */
export function askBar(lay: TrioLayout, onStay: () => void, onClose: () => void): Bar {
  return bar("saleAsk", plain(tk("sale.close"), lay.exits.lower, true, onClose), plain(tk("sale.stay"), lay.exits.upper, false, onStay));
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
