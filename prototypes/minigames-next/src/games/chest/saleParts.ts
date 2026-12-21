// The pieces of the sale's screen (games/chest/sale.ts) that the newbie's trio does not have: the ruby look of a chest
// with its «−N%» tag, the line of the price (the full one struck out, the discounted one), the bars of lamp buttons for
// each moment (buy, the other two, the soft «закрыть?») and the cross. Look: design/parts/sale.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { winLook } from "../../design/parts/win";
import { palette } from "../../design/tokens";
import { num } from "../../services/i18n";
import { pressable, sharpPic } from "../../ui/pixi/kit";
import { plate } from "../../ui/pixi/frames";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { strikeBar } from "../../ui/pixi/strike";
import { trioLook } from "../../design/parts/trio";
import { tk } from "./common";
import { backWords } from "./from";
import { pocketButton, priceLine, type Chest } from "./trioParts";
import type { TrioLayout } from "./trioLayout";

const S = saleLook.layout, T = S.tag;

/** a bar of lamp buttons, shown and hidden as one */
export interface Bar { bar: Container; lamps: LampButton[] }

/** The chests turn ruby and each gets its «−N%» tag (a child of its slot: it sways, grows and dims with the chest), when
 *  the chest is wide enough to carry it. */
export function rubyChests(row: Chest[], percent: number): Container[] {
  return row.map((c) => {
    c.rig.tint = palette[S.chest.tint];
    c.light.tint = palette[S.chest.light];
    const tag = new Container({ label: "saleTag" }), word = new Sticker({ text: tk("sale.tag", { n: percent }), role: "numS", hot: true });
    const w = word.textWidth + 2 * T.pad;
    if (c.size * trioLook.layout.chest.wK < w * T.room) {
      word.destroy();
      return tag;
    }
    const bg = plate(w, T.h, { fill: T.fill, alpha: T.alpha, rim: T.rim, rimW: T.rimW });
    bg.position.set(-w / 2, -T.h / 2);
    tag.addChild(bg, word);
    tag.position.set(c.size * T.x, c.size * T.y);
    tag.rotation = T.turn;
    c.slot.addChild(tag);
    return tag;
  });
}

/** the chest is gold again once it opens: its heap, coins and light are the free chest's */
export function ungild(c: Chest): void {
  c.rig.tint = palette.white;
}

/** «60★ 45★ за видео»: the full price struck out, the discounted one, the words; origin: its middle */
export function priceRow(price: number, unit: number): Container {
  const P = S.price, row = new Container({ label: "salePrice" });
  const old = new Price(num(price), "num"), now = new Price(num(unit), "num", { live: true }), each = new Sticker({ text: tk("sale.each"), role: "text" });
  old.alpha = P.oldAlpha;
  old.addChild(strikeBar(old.textWidth));
  const w = old.textWidth + now.textWidth + each.textWidth + 2 * P.gap;
  old.x = -w / 2 + old.textWidth / 2;
  now.x = old.x + old.textWidth / 2 + P.gap + now.textWidth / 2;
  each.x = now.x + now.textWidth / 2 + P.gap + each.textWidth / 2;
  row.addChild(old, now, each);
  return row;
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
export function buyBar(lay: TrioLayout, unit: number, count: number, onAll: () => void, onOne: () => void): Bar & { one: LampButton } {
  const all = pocketButton(tk("sale.all", { n: count }), lay.all, false, priceLine(unit * count), onAll);
  const one = pocketButton(tk("sale.one"), lay.sell, true, priceLine(unit), onOne);
  return { ...bar("saleBuy", one, all), one };
}

/** after one was bought: «ЗАБРАТЬ ЕЩЁ 2» (green, their price) and «К КОЛЕСУ» (violet: they go back) */
export function restBar(lay: TrioLayout, unit: number, left: number, onRest: () => void, onWheel: () => void): Bar {
  const take = pocketButton(tk("sale.rest", { n: left }), lay.all, false, priceLine(unit * left), onRest);
  return bar("saleRest", plain(tk(backWords().full), lay.exits.lower, true, onWheel), take);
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
