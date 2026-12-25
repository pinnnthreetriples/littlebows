// The «не хватает звёзд» sheet (owner 2026-12-18: the old column of gold-framed rows read «ужасно, полностью переделать»; of three
// new looks he chose «Одно предложение», then asked for it plainer; the line «У тебя N ★» and the word «выгодно» went: the stars are
// on the top bar, and the saving reads as the price of five single tries struck out). From the top: the pack of five (its tickets on
// soft rays, its name, its price, struck one first when it is cheaper a try), two plain glass buttons (green «ОПЛАТИТЬ» for the pack,
// violet with one try's word and price), and, far from enough, when the free try comes: a small caption over a capsule with the
// stopwatch and the live clock (it follows `freeLeft()` every frame and changes once a second). No video here.
import { Container, Sprite } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { sheetsLateLook } from "../../design/parts/sheetsLate";
import { freeLeft } from "../../services/game";
import { num, time as hms } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { capsule } from "../../ui/pixi/frames";
import { screenHit } from "../../ui/pixi/hit";
import { label, pressable } from "../../ui/pixi/kit";
import { Price } from "../../ui/pixi/starLine";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import { strikeBar } from "../../ui/pixi/strike";
import { Sticker } from "../../ui/pixi/sticker";
import type { Rig } from "../../design/catalog";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { pill, RigIcon, roundRays } from "./parts";

const K = sheetsLook, A = sheetsLateLook.almost, H = A.hero, B = K.layout.border;

/** one thing to buy on the sheet */
export interface Buy { id: "try5" | "try1"; rig: Rig; name: string; short?: string; price: number; hot?: boolean; count: number }
/** what the sheet knows: the stars, the buys, how far the player is from the cheapest, and what a tap on a buy does */
export interface Ask { have: number; buys: Buy[]; short: boolean; near: boolean; act: (b: Buy) => void }

type Ticks = ((t: number) => void)[];

/** The pack's price line: when it is cheaper a try, the price of as many single tries first, dimmed and struck out */
function priceLine(s: Sheet, main: Buy, one: Buy | undefined, y: number, rows: Container[]): number {
  const P = H.price, now = new Price(num(main.price), "num"), box = new Container({ label: "price" });
  const was = main.hot && one ? new Price(num(one.price * main.count), "numS") : null;
  const span = now.textWidth + (was ? was.textWidth + P.gap : 0);
  let x = -span / 2;
  if (was) {
    was.alpha = P.dim;
    was.position.set(x + was.textWidth / 2, 0);
    was.addChild(strikeBar(was.textWidth));
    box.addChild(was);
    x += was.textWidth + P.gap;
  }
  now.position.set(x + now.textWidth / 2, 0);
  box.addChild(now);
  box.position.set(s.bw / 2, y + P.h / 2);
  s.content.addChild(box);
  rows.push(box);
  return y + P.h;
}

/** The free try: a small caption over a capsule with the stopwatch and the live clock, or one line «… завтра». Returns where the
 *  next line starts. */
function freeBlock(s: Sheet, y: number, rows: Container[], ticks: Ticks): number {
  const cx = s.bw / 2, F = H.free;
  if (freeLeft() === null) {
    const t = label(tk("almost.freeTomorrow"), "text", { align: "center" });
    t.position.set(cx, y + F.line / 2);
    s.content.addChild(t);
    rows.push(t);
    return y + F.line;
  }
  const cap = label(tk("almost.freeIn"), "line", { align: "center" });
  cap.position.set(cx, y + F.caption / 2);
  s.content.addChild(cap);
  rows.push(cap);
  y += F.caption + F.gap;
  const clock = new DigitClock("numS");
  const tick = (): void => {
    const left = freeLeft();
    if (left !== null) clock.text = hms(left);
  };
  tick();
  const C = F.cap, watch = new Stopwatch(C.watch), content = C.watch.size + C.gap + clock.span, w = content + C.h - C.pad * 2;
  const box = new Container({ label: "free" });
  box.addChild(capsule(w, C.h));
  const x0 = (w - content) / 2;
  watch.position.set(x0 + C.watch.size / 2, C.h / 2 + C.watchDy);
  clock.position.set(x0 + C.watch.size + C.gap + clock.span / 2, C.h / 2);
  box.addChild(watch, clock);
  box.position.set(cx - w / 2, y);
  s.content.addChild(box);
  rows.push(box);
  ticks.push((t) => {
    tick();
    watch.tick(t);
  });
  return y + C.h;
}

/** A plain glass button for one buy: green «ОПЛАТИТЬ» for the pack the sheet offers (its price is over it), violet for the other with
 *  its word and price side by side, the two in the middle */
function buyButton(b: Buy, w: number, main: boolean, act: () => void): Container {
  const P = H.buy, h = P.h, row = new Container({ label: `buy-${b.id}` });
  row.addChild(pill(w, h, main ? "jelly" : "cap"));
  const word = new Sticker({ text: main ? tk("sheets.starsBtn") : b.name, role: "btnS", anchor: 0 });
  const price = main ? null : new Price(num(b.price), "numS");
  const span = word.textWidth + (price ? P.wordGap + price.textWidth : 0), x = (w - span) / 2;
  word.position.set(x, h / 2);
  row.addChild(word);
  if (price) {
    price.position.set(x + word.textWidth + P.wordGap + price.textWidth / 2, h / 2);
    row.addChild(price);
  }
  row.pivot.set(w / 2, h / 2);
  pressable(row, act, { scale: P.press });
  // at least `touch.min` on the screen; the other row is `gap` away, so each may take half of it
  screenHit(row, { x: 0, y: 0, w, h }, { y: P.gap / 2 });
  return row;
}

/** Lays the sheet out; returns the panel's height. */
export function layAlmost(s: Sheet, a: Ask, rows: Container[], ticks: Ticks): number {
  const lay = layAlmostIn(s, a, rows, ticks);
  for (;;) {
    const r = lay.next();
    if (r.done) return r.value;
  }
}

/** The same, in pieces: it stops after each line of the sheet, so a scene drawing it ahead does one line a frame. */
export function* layAlmostIn(s: Sheet, a: Ask, rows: Container[], ticks: Ticks): Generator<void, number> {
  const cx = s.bw / 2, cw = s.inner, bw = Math.min(H.buy.w, cw);
  const main = a.buys.find((b) => b.hot) ?? a.buys[a.buys.length - 1], rest = a.buys.filter((b) => b !== main);
  let y = s.top + H.top;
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
  yield;
  const name = new Sticker({ text: main.name, short: main.short, role: "head", fit: cw });
  name.position.set(cx, y + H.name / 2);
  s.content.addChild(name);
  rows.push(name);
  y += H.name;
  yield;
  y = priceLine(s, main, rest.find((b) => b.count === 1), y, rows);
  y += H.buyTop;
  const slot = y, above = rows.length;
  yield;
  for (const b of [main, ...rest]) {
    const isMain = b === main, h = H.buy.h;
    const row = buyButton(b, bw, isMain, () => a.act(b));
    row.position.set(cx, y + h / 2);
    s.content.addChild(row);
    rows.push(row);
    y += h + H.buy.gap;
    yield;
  }
  if (a.short && !a.near) y = freeBlock(s, y + H.freeTop, rows, ticks);
  s.errorSlot(slot, rows.slice(above)); // a refusal stands right over the buttons
  return y + H.bottom + B;
}
