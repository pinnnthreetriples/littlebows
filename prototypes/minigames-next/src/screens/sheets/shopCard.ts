// A card of the shop of tries: the pack's picture, how many tries, the price of as many single ones struck out, the percent it
// saves, and the green button with the price. The whole card is one button. The chest (the biggest pack) has a card of its
// own across the sheet: light behind it, its name, «ЛУЧШАЯ ЦЕНА», the percent on a hanging tag.
import { Container } from "pixi.js";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { uiLook } from "../../design/parts/ui";
import { palette } from "../../design/tokens";
import { BoxedLight } from "../../fx/boxedLight";
import { D2R } from "../../fx/curves";
import { glow, rays } from "../../fx/textures";
import type { ServerPack } from "../../services/api";
import { num } from "../../services/i18n";
import { capsule, panel } from "../../ui/pixi/frames";
import { pic, pressable } from "../../ui/pixi/kit";
import { Price } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { strikeBar } from "../../ui/pixi/strike";
import { tk } from "./flows";
import { glintMark, pill, PriceTag, type Live } from "./parts";
import { packArt } from "./shopArt";

const SH = sheetsLateLook.shop, C = SH.card, H = SH.hero;

/** the whole percent a pack saves over as many single tries */
export const savedPct = (p: ServerPack): number => (p.was_stars && p.was_stars > p.stars ? Math.round((1 - p.stars / p.was_stars) * 100) : 0);
/** the fan of light behind the chest and behind the marked pack: one picture */
const shopRays = () => rays("shopChest", H.rays.tint, 1);
const pctText = (p: ServerPack): string => `−${savedPct(p)}%`;

/** Where the lines that change with the price stand. */
interface Places { cx: number; was: number | null; btn: { y: number; w: number; h: number }; role: "num" | "numS" }

export class PackCard extends Container {
  private live: ((t: number) => void)[] = [];
  /** the lines made of the price: made again when it changes */
  private sums = new Container({ label: "sums" });
  private sumsTick: ((t: number) => void) | null = null;
  private at: Places;
  private body = new Container();
  /** the chest's card has room for all its lines */
  private full = true;

  /** `hero`: the chest's card. The origin is its middle (it is pressed from there). */
  constructor(private pack: ServerPack, readonly w: number, readonly h: number, private hero: boolean, buy: () => void) {
    super({ label: "pack" });
    this.pivot.set(w / 2, h / 2);
    this.body.addChild(panel(w, h, SH.border));
    this.at = hero ? this.layHero() : this.lay();
    this.addChild(this.body, this.sums);
    this.say();
    pressable(this, buy, { scale: C.press, hit: { x: 0, y: 0, w, h } });
  }
  /** the price the card says now */
  get price(): number {
    return this.pack.stars;
  }
  /** the same in cents, for the dollars of CryptoBot */
  get cents(): number {
    return this.pack.cents;
  }
  /** its price in the game's own stars: no discount of the player's is off it */
  get own(): number {
    return this.pack.wallet_stars ?? this.pack.stars;
  }
  /** another price came while the sheet is open (a discount began or ended) */
  reprice(pack: ServerPack): void {
    const same = pack.stars === this.pack.stars && pack.was_stars === this.pack.was_stars;
    this.pack = pack;
    if (same) return;
    this.sumsTick = null;
    for (const old of this.sums.removeChildren()) old.destroy({ children: true });
    this.say();
  }
  /** the pack covers what the player was short of: the chest's rays turn behind the card and it breathes (nothing new is painted for it).
   *  It goes under the other cards, so that they stand over its light, and the light ends at the sheet's gold (`sheet`: its size). */
  mark(sheet: { w: number; h: number }): void {
    const M = SH.mark, size = Math.max(this.w, this.h) * M.size, light = new BoxedLight(shopRays(), size, size);
    light.label = "marked";
    light.position.set(this.w / 2, this.h / 2);
    light.blendMode = "add";
    light.alpha = M.alpha;
    light.fit(M.inset - this.x, M.inset - this.y, sheet.w - M.inset - this.x, sheet.h - M.inset - this.y);
    this.parent?.setChildIndex(this, 0);
    this.addChildAt(light, 0);
    for (const c of [this.body, this.sums]) {
      c.pivot.copyFrom(light.position);
      c.position.copyFrom(light.position);
    }
    this.live.push((t) => {
      light.turn = (t / M.spin) * Math.PI * 2;
      const k = 1 + M.swell * (0.5 - 0.5 * Math.cos((t / M.period) * Math.PI * 2));
      this.body.scale.set(k);
      this.sums.scale.set(k);
    });
  }
  /** a pack that can be paid for; one that cannot is dim and answers nothing */
  set able(on: boolean) {
    this.alpha = on ? 1 : SH.dim;
    this.eventMode = on ? "static" : "none";
  }
  tick(t: number): void {
    for (let i = 0; i < this.live.length; i++) this.live[i](t);
    this.sumsTick?.(t);
  }

  private add<T extends Live>(c: T): T {
    this.live.push((t) => c.tick(t));
    return c;
  }
  private count(role: "num" | "big", x: number, y: number): void {
    const n = new Sticker({ text: tk("home.triesBadge", { n: num(this.pack.count) }), role });
    n.position.set(x, y);
    this.body.addChild(n);
  }

  /** A usual card, from the bottom up: the button, the struck price (where there is room), the count over the foot of the picture. */
  private lay(): Places {
    const { w, h } = this, cx = w / 2, B = C.btn, was = h >= C.was.from, side = h < C.side.under, bh = side ? C.side.btn : B.h;
    let y = h - B.bottom - bh;
    const btn = { y: y + bh / 2, w: w - 2 * B.side, h: bh };
    if (was) y -= C.was.h;
    const wasY = was ? y + C.was.h / 2 : null;
    this.count("num", side ? cx + w * C.side.count : cx, y - C.count / 2);
    const room = y - C.top - (side ? 0 : C.count - C.lap), art = this.add(packArt(this.pack.count, room));
    art.position.set(side ? cx - w * C.side.art : cx, C.top + room / 2);
    this.body.addChildAt(art, 1);
    return { cx, was: wasY, btn, role: "numS" };
  }

  private layHero(): Places {
    const { w, h } = this, ax = w * H.art.x, ay = h * H.art.y, cx = w * H.words.x, ww = w * H.words.w, R = H.rays, G = H.glow;
    // the light is cut to the card's glass by its own box, not by a mask (fx/boxedLight.ts)
    const fan = new BoxedLight(shopRays(), R.size, R.size), light = new BoxedLight(glow(), G.w, G.h);
    fan.alpha = R.alpha;
    light.tint = palette[G.tint];
    light.alpha = G.alpha;
    for (const l of [fan, light]) {
      l.blendMode = "add";
      l.position.set(ax, ay);
      l.fit(R.inset - ax, R.inset - ay, w - R.inset - ax, h - R.inset - ay);
      this.body.addChild(l);
    }
    this.live.push((t) => (fan.turn = (t / R.spin) * Math.PI * 2));
    const art = this.add(packArt(this.pack.count, h - C.top));
    art.position.set(ax, ay);
    this.body.addChild(art);
    for (const g of H.glints) {
      const m = this.add(glintMark(g.size, g.lag));
      m.position.set(w * g.x, h * g.y);
      this.body.addChild(m);
    }
    this.full = h >= H.full;
    if (this.full) {
      const name = new Sticker({ text: tk("shop.chest"), role: "head", fit: w * H.words.w });
      name.position.set(cx, h * H.name.y);
      // words too long for the column at the smallest letters are left out: the picture and the count say it
      if (name.over) name.destroy();
      else this.body.addChild(name);
    }
    this.count("big", cx, h * (this.full ? H.count : H.low.count));
    return { cx, was: h * (this.full ? H.was : H.low.was), btn: { y: h * (this.full ? H.btn.y : H.low.btn), w: ww, h: this.full ? H.btn.h : C.btn.h }, role: "num" };
  }

  /** The price, the struck one and the percent. */
  private say(): void {
    const { cx, was, btn, role } = this.at, p = this.pack, off = savedPct(p), glass = pill(btn.w, btn.h, "jelly"), price = new Price(num(p.stars), role);
    glass.position.set(cx - btn.w / 2, btn.y - btn.h / 2);
    price.position.set(cx, btn.y);
    price.scale.set(Math.min(1, (btn.w - 2 * C.btn.pad) / price.textWidth));
    this.sums.addChild(glass, price);
    if (!off) return;
    if (was !== null) {
      const old = new Price(num(p.was_stars!), "numS");
      old.addChild(strikeBar(old.textWidth));
      old.alpha = SH.dim;
      old.position.set(cx, was);
      this.sums.addChild(old);
    }
    const tag = this.hero ? this.hanging(pctText(p)) : this.corner(pctText(p));
    this.sums.addChild(tag);
    this.sumsTick = (t) => tag.tick(t);
    if (this.hero && this.full) this.best(cx);
  }
  private corner(text: string): Live {
    const T = SH.tag, tag = new PriceTag(text), k = this.w < this.h ? T.k : 1, box = new Container({ label: "off" }) as unknown as Live;
    box.addChild(tag);
    box.scale.set(k);
    box.position.set(this.w - T.right - (tag.w / 2) * k, T.up);
    box.tick = (t) => tag.tick(t);
    return box;
  }
  private hanging(text: string): Live {
    const T = H.tag, tag = new Container({ label: "off" }) as Live, body = pic("pt_tag", T.w, 0.5, T.pivotY), pct = new Sticker({ text, role: "numS", fit: T.pct.fit });
    pct.y = T.pct.y;
    tag.addChild(body, pct);
    tag.position.set(T.x, T.y);
    tag.tick = (t) => (tag.rotation = T.deg * D2R * Math.sin((t / T.period) * Math.PI * 2));
    return tag;
  }
  /** «ЛУЧШАЯ ЦЕНА» on the card's top edge, where its words stand in the room up to the card's side */
  private best(cx: number): void {
    const fit = 2 * (this.w - cx - H.best.pad), word = new Sticker({ text: tk("shop.best"), role: "btnS", fit });
    if (word.over) return void word.destroy();
    const w = word.textWidth + 2 * H.best.pad, bg = capsule(w, uiLook.tag.h);
    bg.position.set(-w / 2, -uiLook.tag.h / 2);
    const c = new Container({ label: "best" });
    c.addChild(bg, word);
    c.position.set(cx, H.best.y);
    this.sums.addChild(c);
  }
}
