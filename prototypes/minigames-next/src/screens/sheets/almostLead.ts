// The «не хватает звёзд» sheet's three looks to choose from (`?almostLay=1|2|3` in the demo), owner 2026-12-18: the old one,
// a column of gold-framed rows with bars and two prices each, read «ужасно, полностью переделать». No video here (owner: «предложение
// о покупке видео убрать»): one try and the pack of five. Every look says what the player has and, far from enough, when the
// free try comes (a live clock: it follows `freeLeft()` every frame and changes once a second).
//   1 «Магазин»: the free try's capsule, the two packs as the shop's cards (the pack chosen), one «ОПЛАТИТЬ».
//   2 «Одно предложение»: the pack of five as the hero (rays, the fan of tickets, its price), «ОПЛАТИТЬ» with «ВЫГОДНО» on its
//     corner, one try as a slim capsule under it, the free try at the bottom.
//   3 «Подожди или купи»: the free try as the hero (a big stopwatch and the clock), then the two buys side by side.
import { Container, Rectangle, Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { D2R } from "../../fx/curves";
import { freeLeft } from "../../services/game";
import { num, time as hms } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { capsule } from "../../ui/pixi/frames";
import { label, pressable } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Stopwatch, type StopwatchLook } from "../../ui/pixi/stopwatch";
import { Sticker } from "../../ui/pixi/sticker";
import type { Rig } from "../../design/catalog";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { pill, RigIcon, roundRays, smallButton, taggedLamp, tickSmall } from "./parts";
import { PackCard } from "./shop";

const K = sheetsLook, A = K.almost, L = A.looks, B = K.layout.border;

/** one thing to buy on the sheet */
export interface Buy { id: "try5" | "try1"; rig: Rig; name: string; short?: string; price: number; hot?: boolean; count: number }
/** what the sheet knows: the stars, the buys, how far the player is from the cheapest, and what a tap on a buy does */
export interface Ask { have: number; buys: Buy[]; short: boolean; near: boolean; act: (b: Buy) => void }

type Ticks = ((t: number) => void)[];

/** «У тебя N ★», in the middle; returns where the next line starts */
function haveLine(s: Sheet, a: Ask, y: number, rows: Container[]): number {
  const line = new StarLine(tk("almost.have", { have: num(a.have) }), "name", { align: 0.5 });
  if (line.textWidth > s.inner) line.scale.set(s.inner / line.textWidth);
  line.position.set(s.bw / 2, y + A.have.h / 2);
  s.content.addChild(line);
  rows.push(line);
  return y + A.have.h;
}

/** The free try: its caption over a capsule with the stopwatch and the live clock (the discount's timer, offer.ts), or one line
 *  «… завтра». `big`: the hero's size (look 3). Returns where the next line starts. */
function freeBlock(s: Sheet, y: number, rows: Container[], ticks: Ticks, big = false): number {
  const cx = s.bw / 2, F = big ? L.free.big : L.free.cap;
  if (freeLeft() === null) {
    const t = new Sticker({ text: tk("almost.freeTomorrow"), role: big ? "head" : "hot", fit: s.inner });
    t.position.set(cx, y + F.line / 2);
    s.content.addChild(t);
    rows.push(t);
    return y + F.line;
  }
  const cap = label(tk("almost.freeIn"), "text", { align: "center" });
  cap.position.set(cx, y + L.free.caption / 2);
  s.content.addChild(cap);
  rows.push(cap);
  y += L.free.caption + L.free.gap;
  const clock = new DigitClock(big ? "big" : "num");
  const tick = (): void => {
    const left = freeLeft();
    if (left !== null) clock.text = hms(left);
  };
  tick();
  const watch = new Stopwatch(F.watch as StopwatchLook), content = F.watch.size + F.gap + clock.span, w = content + F.h - F.pad * 2;
  const box = new Container({ label: "free" });
  box.addChild(capsule(w, F.h));
  const x0 = (w - content) / 2;
  watch.position.set(x0 + F.watch.size / 2, F.h / 2);
  clock.position.set(x0 + F.watch.size + F.gap + clock.span / 2, F.h / 2);
  box.addChild(watch, clock);
  box.position.set(cx - w / 2, y);
  s.content.addChild(box);
  rows.push(box);
  ticks.push((t) => {
    tick();
    watch.tick(t);
  });
  return y + F.h;
}

/** «ВЫГОДНО» on a corner, leaning and rocking a little (the old rows' tag) */
function bestTag(ticks: Ticks): Container {
  const T = L.tag, tag = smallButton(tk("almost.best"), { tight: true, kind: "jelly", h: T.h, sheen: false });
  ticks.push((t) => {
    tag.rotation = -(T.turn + T.tilt * Math.sin((t / T.period) * Math.PI * 2)) * D2R;
    tickSmall(tag, t * 1000);
  });
  return tag;
}

/** look 1 «Магазин» */
function shopLook(s: Sheet, a: Ask, rows: Container[], ticks: Ticks): number {
  const M = L.shop, cw = s.inner, cx = s.bw / 2;
  let y = haveLine(s, a, s.top, rows) + s.gap;
  if (a.short && !a.near) y = freeBlock(s, y, rows, ticks) + M.afterFree;
  const colW = (cw - M.gap) / a.buys.length - (a.buys.length > 1 ? M.gap / a.buys.length : 0);
  let pick = Math.max(0, a.buys.findIndex((b) => b.hot));
  const cards = a.buys.map((b, i) => {
    const c = new PackCard({ count: b.count, stars: b.price, cents: 0 }, colW);
    c.position.set(B + i * (colW + M.gap), y);
    c.on("pointertap", () => {
      haptic("press");
      pick = i;
      cards.forEach((o, j) => o.choose(j === i, true));
    });
    if (b.hot) {
      const tag = bestTag(ticks);
      tag.position.set(M.tag.x, M.tag.y);
      c.addChild(tag);
    }
    s.content.addChild(c);
    rows.push(c);
    ticks.push((t) => c.tick(t));
    return c;
  });
  cards.forEach((c, i) => c.choose(i === pick, false));
  y += M.cardH + M.ctaTop;
  const cta = new LampButton(tk("sheets.starsBtn"), Math.min(M.ctaW, cw), { onTap: () => a.act(a.buys[pick]) });
  cta.position.set(cx, y + cta.h / 2);
  s.content.addChild(cta);
  rows.push(cta);
  ticks.push((t) => cta.update(t));
  return y + cta.h + M.ctaBottom;
}

/** look 2 «Одно предложение» */
function heroLook(s: Sheet, a: Ask, rows: Container[], ticks: Ticks): number {
  const H = L.hero, cx = s.bw / 2, cw = s.inner;
  const main = a.buys.find((b) => b.hot) ?? a.buys[0], rest = a.buys.filter((b) => b !== main);
  let y = haveLine(s, a, s.top, rows) + H.afterHave;
  const pic = new Container({ label: "hero" });
  const rays = new Sprite(roundRays("winrays"));
  rays.anchor.set(0.5);
  rays.blendMode = "add";
  rays.alpha = H.raysAlpha;
  rays.width = rays.height = H.rays;
  const fan = new RigIcon(main.rig, H.fan);
  pic.addChild(rays, fan);
  pic.position.set(cx, y + H.h / 2);
  s.content.addChild(pic);
  rows.push(pic);
  ticks.push((t) => {
    rays.rotation = (t / H.spin) * Math.PI * 2;
    fan.tick(t);
  });
  y += H.h;
  const name = new Sticker({ text: main.name, short: main.short, role: "big", fit: cw });
  name.position.set(cx, y + H.name / 2);
  const price = new Price(num(main.price), "num");
  price.position.set(cx, y + H.name + H.price / 2);
  s.content.addChild(name, price);
  rows.push(name, price);
  y += H.name + H.price + H.ctaTop;
  const cta = taggedLamp(tk("sheets.starsBtn"), Math.min(H.ctaW, cw), { tag: tk("almost.best"), onTap: () => a.act(main) });
  y += cta.above;
  cta.position.set(cx, y + cta.h / 2);
  s.content.addChild(cta);
  rows.push(cta);
  ticks.push((t) => {
    cta.update(t);
    cta.tag.tick(t);
  });
  y += cta.h + H.ctaBottom;
  for (const b of rest) {
    const w = Math.min(H.alt.w, cw), row = new Container({ label: `buy-${b.id}` });
    row.addChild(pill(w, H.alt.h, "cap"));
    const word = new StarLine(`${b.name} · ${num(b.price)} ★`, "row", { align: 0.5 });
    word.position.set(w / 2, H.alt.h / 2);
    row.addChild(word);
    row.pivot.set(w / 2, H.alt.h / 2);
    row.position.set(cx, y + H.alt.h / 2);
    row.hitArea = new Rectangle(0, 0, w, H.alt.h);
    pressable(row, () => a.act(b), { scale: H.alt.press });
    s.content.addChild(row);
    rows.push(row);
    y += H.alt.h + H.alt.gap;
  }
  if (a.short && !a.near) y = freeBlock(s, y + H.freeTop, rows, ticks);
  return y + H.bottom;
}

/** look 3 «Подожди или купи» */
function waitLook(s: Sheet, a: Ask, rows: Container[], ticks: Ticks): number {
  const W = L.wait, cw = s.inner;
  let y = s.top;
  if (a.short && !a.near) y = freeBlock(s, y, rows, ticks, true) + W.afterFree;
  else y = haveLine(s, a, y, rows) + s.gap;
  const or = new StarLine(tk("almost.have", { have: num(a.have) }), "text", { align: 0.5 });
  if (a.short && !a.near) {
    or.position.set(s.bw / 2, y + W.have / 2);
    s.content.addChild(or);
    rows.push(or);
    y += W.have + W.haveGap;
  }
  const n = a.buys.length, w = (cw - W.gap * (n - 1)) / n;
  a.buys.forEach((b, i) => {
    const c = new Container({ label: `buy-${b.id}` });
    c.addChild(pill(w, W.h, b.hot ? "jelly" : "cap"));
    const name = new Sticker({ text: b.name, short: b.short, role: "row", fit: w - W.pad * 2 });
    name.position.set(w / 2, W.nameY);
    const price = new Price(num(b.price), "num");
    price.position.set(w / 2, W.priceY);
    c.addChild(name, price);
    if (b.hot) {
      const tag = bestTag(ticks);
      tag.position.set(W.tag.x, W.tag.y);
      c.addChild(tag);
    }
    c.pivot.set(w / 2, W.h / 2);
    c.position.set(B + i * (w + W.gap) + w / 2, y + W.h / 2);
    c.hitArea = new Rectangle(0, 0, w, W.h);
    pressable(c, () => a.act(b), { scale: W.press });
    s.content.addChild(c);
    rows.push(c);
  });
  return y + W.h + W.bottom;
}

/** Lays the sheet out in the look asked for; returns the panel's height. */
export function layAlmost(s: Sheet, a: Ask, look: number, rows: Container[], ticks: Ticks): number {
  const y = look === 2 ? heroLook(s, a, rows, ticks) : look === 3 ? waitLook(s, a, rows, ticks) : shopLook(s, a, rows, ticks);
  return y + B;
}
