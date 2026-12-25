// The pieces of the sale's screen (games/chest/sale.ts) that the newbie's trio does not have: the ruby look of a chest
// (no tag: the ribbon says the percent), the buying buttons (their price turns into the discounted one: salePrice.ts), the bars of lamp buttons for
// each moment (buy, the other two, the soft «закрыть?») and the cross. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { winLook } from "../../design/parts/win";
import { palette } from "../../design/tokens";
import { pressable, sharpPic } from "../../ui/pixi/kit";
import { plate } from "../../ui/pixi/frames";
import { LampButton } from "../../ui/pixi/lampButton";
import { tk } from "./common";
import { backWords } from "./from";
import { SwapPrice } from "./salePrice";
import { pocketButton, type Chest } from "./trioParts";
import type { Box, TrioLayout } from "./trioLayout";

const S = saleLook.layout, TG = S.tag, BASE = trioLook.layout.chest.baseK;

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
function buyButton(text: string, short: string, box: Box, violet: boolean, full: number, now: number, fn: () => void): { b: LampButton; price: SwapPrice } {
  const price = new SwapPrice(full, now);
  return { b: pocketButton(text, box, violet, price, fn, short), price };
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

/** before a purchase: «ЗАБРАТЬ ВСЕ 3» (green, the three's price in it); one chest is bought by the price under it */
export function buyBar(lay: TrioLayout, full: number, unit: number, count: number, onAll: () => void): Bar {
  const all = buyButton(tk("sale.all", { n: count }), tk("sale.all.short", { n: count }), lay.all, false, full * count, unit * count, onAll);
  return { ...bar("saleBuy", all.b), prices: [all.price] };
}

/** the price under one chest: a tap buys it */
export interface Tag { node: Container; price: SwapPrice }
/** a price under each chest (its middle under the chest's box), the full one turning into the discounted one */
export function priceTags(row: Chest[], lay: TrioLayout, full: number, unit: number, onTap: (i: number) => void): Tag[] {
  const prices = row.map(() => new SwapPrice(full, unit)), w = prices[0].w + 2 * TG.pad;
  // chests standing close (a low screen): the prices shrink to keep a gap between two
  const k = Math.min(1, (Math.abs(lay.at[1].x - lay.at[0].x) - TG.gap) / w);
  return row.map((c, i) => {
    const price = prices[i], node = new Container({ label: `saleTag-${i}` });
    const bg = plate(w, TG.h, { fill: TG.fill, alpha: TG.alpha, rim: TG.rim, rimW: TG.rimW });
    bg.position.set(-w / 2, -TG.h / 2);
    node.addChild(bg, price.node);
    node.scale.set(k);
    node.position.set(lay.at[i].x, lay.at[i].y + c.size * BASE + TG.h * k * TG.drop);
    pressable(node, () => onTap(i), { hit: { x: -w / 2, y: -TG.h / 2, w, h: TG.h } });
    return { node, price };
  });
}

/** after one was bought: «ЗАБРАТЬ ЕЩЁ 2» (green, their price) and «К КОЛЕСУ» (violet: they go back); the last one is
 *  bought by its price alone, so then only «К КОЛЕСУ» */
export function restBar(lay: TrioLayout, full: number, unit: number, left: number, onRest: () => void, onWheel: () => void): Bar {
  const wheel = plain(tk(backWords().full), lay.exits.lower, true, onWheel);
  if (left < 2) return bar("saleRest", wheel);
  const take = buyButton(tk("sale.rest", { n: left }), tk("sale.rest.short", { n: left }), lay.all, false, full * left, unit * left, onRest);
  return { ...bar("saleRest", wheel, take.b), prices: [take.price] };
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
