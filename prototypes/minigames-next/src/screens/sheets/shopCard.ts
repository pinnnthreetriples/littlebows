// A card of the shop of tries: the pack's picture, how many tries, the price of as many single ones struck out, the percent it
// saves, and the green button with the price; each line has a room of its own. The whole card is one button. The chest (the biggest
// pack) has a card of its own across the sheet: light behind it, its name, «ЛУЧШАЯ ЦЕНА», the percent beside the struck price.
import { Container } from "pixi.js";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { uiLook } from "../../design/parts/ui";
import { legible, palette } from "../../design/tokens";
import { BoxedLight } from "../../fx/boxedLight";
import { glow, rays } from "../../fx/textures";
import type { ServerPack } from "../../services/api";
import { num } from "../../services/i18n";
import { capsule, panel } from "../../ui/pixi/frames";
import { pressable } from "../../ui/pixi/kit";
import { Price } from "../../ui/pixi/starLine";
import { letterSize, Sticker } from "../../ui/pixi/sticker";
import { strikeBar } from "../../ui/pixi/strike";
import { tk } from "./flows";
import { pill, PriceTag } from "./parts";
import { glintMark, type Live } from "../../ui/pixi/glint";
import { packArt } from "./shopArt";

const SH = sheetsLateLook.shop, C = SH.card, H = SH.hero;

/** the whole percent a pack saves over as many single tries */
export const savedPct = (p: ServerPack): number => (p.was_stars && p.was_stars > p.stars ? Math.round((1 - p.stars / p.was_stars) * 100) : 0);
/** the fan of light behind the chest and behind the marked pack: one picture */
const shopRays = () => rays("shopChest", H.rays.tint, 1);
const pctText = (p: ServerPack): string => `−${savedPct(p)}%`;

/** Where the lines that change with the price stand. */
interface Places { cx: number; was: number | null; btn: { y: number; w: number; h: number; pad: number }; role: "num" | "numS" }

export class PackCard extends Container {
  private live: ((t: number) => void)[] = [];
  /** the lines made of the price: made again when it changes */
  private sums = new Container({ label: "sums" });
  private sumsTick: ((t: number) => void) | null = null;
  private at: Places;
  private body = new Container();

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
  /** A pack that can be paid for; one that cannot is dim and answers nothing. What is on the card gets dim, not the card: its own alpha
   *  is the sheet's while it comes in, and the server's answer in the middle of that made the last row blink. */
  set able(on: boolean) {
    this.body.alpha = this.sums.alpha = on ? 1 : SH.dim;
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
  private count(role: "num" | "big", x: number, y: number, fit: number): void {
    const n = new Sticker({ text: tk("home.triesBadge", { n: num(this.pack.count) }), role, fit });
    n.position.set(x, y);
    this.body.addChild(n);
  }

  /** A usual card, from the bottom up: the button, the struck price (where there is room), the count, the picture in what is left. */
  private lay(): Places {
    const { w, h } = this, cx = w / 2, R = C.row, row = h < R.under, B = row ? R.btn : C.btn, side = row ? R.side : C.side, was = h >= C.was.from, inner = w - 2 * side;
    let y = h - B.bottom - B.h;
    const btn = { y: y + B.h / 2, w: w - 2 * B.side, h: B.h, pad: B.pad };
    y -= C.gap;
    const wasY = was ? y - C.was.h / 2 : null;
    if (was) y -= C.was.h;
    const top = row ? R.top : C.top;
    if (row) {
      const aw = inner * R.art, cw = inner - aw - R.gap, cy = (top + y) / 2;
      this.picture(aw, y - top, side + aw / 2, cy);
      this.count("num", w - side - cw / 2, cy, cw);
    } else {
      this.count("num", cx, y - C.count / 2, inner);
      y -= C.count + C.gap;
      this.picture(inner, y - top, cx, (top + y) / 2);
    }
    return { cx, was: wasY, btn, role: "numS" };
  }
  /** the pack's picture, whole inside `w` × `h` round (x, y) */
  private picture(w: number, h: number, x: number, y: number): void {
    const art = this.add(packArt(this.pack.count, w, h));
    art.position.set(x, y);
    this.body.addChild(art);
  }

  private layHero(): Places {
    const { w, h } = this, inner = w - 2 * H.side, ww = inner * H.words.w, aw = inner - ww - H.words.gap, cx = w - H.side - ww / 2, R = H.rays, G = H.glow;
    const ax = H.side + aw / 2, ay = (H.top + h - H.bottom) / 2;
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
    this.picture(aw, h - H.top - H.bottom, ax, ay);
    for (const g of H.glints) {
      const m = this.add(glintMark(g.size, g.lag));
      m.position.set(w * g.x, h * g.y);
      this.body.addChild(m);
    }
    // the lines as one block; the name goes on a card too low for it, and the rest stand in the middle of the room
    const room = h - H.top - H.bottom, whole = H.count.h + H.count.gap + H.was.h + H.was.gap + H.btn.h, low = room < whole;
    const bh = low ? C.btn.h : H.btn.h, gap = low ? 0 : H.count.gap, wasGap = low ? 0 : H.was.gap;
    const lines = H.count.h + gap + H.was.h + wasGap + bh, named = lines + H.name.h + H.name.gap;
    const name = room >= named ? new Sticker({ text: tk("shop.chest"), role: "head", fit: ww }) : null;
    // words too long for the column at the smallest letters are left out: the picture and the count say it
    const full = !!name && !name.over;
    let y = low ? (h - lines) / 2 : H.top + (room - (full ? named : lines)) / 2;
    if (name && full) {
      name.position.set(cx, y + H.name.h / 2);
      this.body.addChild(name);
      y += H.name.h + H.name.gap;
    } else name?.destroy();
    this.count("big", cx, y + H.count.h / 2, ww);
    y += H.count.h + gap;
    const was = y + H.was.h / 2;
    return { cx, was, btn: { y: y + H.was.h + wasGap + bh / 2, w: ww, h: bh, pad: C.btn.pad }, role: "num" };
  }

  /** The price, the struck one and the percent. */
  private say(): void {
    const { cx, was, btn, role } = this.at, p = this.pack, off = savedPct(p), glass = pill(btn.w, btn.h, "jelly"), price = new Price(num(p.stars), role);
    glass.position.set(cx - btn.w / 2, btn.y - btn.h / 2);
    price.position.set(cx, btn.y);
    price.scale.set(Math.min(1, (btn.w - 2 * btn.pad) / price.textWidth));
    this.sums.addChild(glass, price);
    if (!off) return;
    let old: Price | null = null;
    if (was !== null) {
      old = new Price(num(p.was_stars!), "numS");
      old.addChild(strikeBar(old.textWidth));
      old.alpha = C.was.alpha;
      old.position.set(cx, was);
      this.sums.addChild(old);
    }
    const tag = new PriceTag(pctText(p));
    this.sumsTick = (t) => tag.tick(t);
    if (this.hero && old) this.beside(old, tag, btn.w);
    else {
      const T = SH.tag, row = this.h < C.row.under, { k, down } = row ? T.row : T, dx = T.side + (tag.w / 2) * k;
      this.held(tag, k).position.set(row ? dx : this.w - dx, down);
    }
    if (this.hero) this.best();
  }
  /** the percent at its size here (the tag breathes by its own scale) */
  private held(tag: PriceTag, k: number): Container {
    const box = new Container({ label: "off" });
    box.addChild(tag);
    box.scale.set(k);
    return this.sums.addChild(box);
  }
  /** the struck price and the percent as one line, whole inside `w`; the percent alone where they would be too small to read */
  private beside(old: Price, tag: PriceTag, w: number): void {
    const O = H.off, tw = tag.w * O.k, all = old.textWidth + O.gap + tw, k = Math.min(1, w / all), left = old.x - (all * k) / 2;
    if (letterSize("numS") * O.k * k < legible.px) {
      this.held(tag, O.k).position.copyFrom(old.position);
      return old.destroy({ children: true });
    }
    old.scale.set(k);
    old.x = left + (old.textWidth * k) / 2;
    this.held(tag, O.k * k).position.set(left + (all - tw / 2) * k, old.y);
  }
  /** «ЛУЧШАЯ ЦЕНА» in the middle of the card's top edge, clear of the ribbon's tails */
  private best(): void {
    const word = new Sticker({ text: tk("shop.best"), role: "btnS", fit: this.w - 2 * (H.best.side + H.best.pad) });
    if (word.over) return void word.destroy();
    const w = word.textWidth + 2 * H.best.pad, bg = capsule(w, uiLook.tag.h);
    bg.position.set(-w / 2, -uiLook.tag.h / 2);
    const c = new Container({ label: "best" });
    c.addChild(bg, word);
    c.x = this.w / 2;
    this.sums.addChild(c);
  }
}
