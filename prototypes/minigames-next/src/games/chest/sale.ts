// The discount's page, one for the wheel, «Сапёр» and the reels: three ruby chests with videos at the won discount, here and now only. The great «−25%» hangs over them on a sign, under its ribbon. A tap on a
// chest (or on its price) opens it and its blurred piece leaps out, another tap shuts it (nothing is paid to look; owner 2026-12-26: as the reels' own page had it). The great button takes the open
// ones, «Забрать это», «эти», or all that are left while none is open. Each price shows the full one struck out and the discounted one landing. Too few tries: the shop of tries, and the purchase goes on once they are there. Back
// (and the cross, where Telegram has no Back) asks «Скидка сгорит!» while nothing is bought (saleAsk.ts); closed, the discount burns before his eyes and the chests go back (no timer: the server only keeps them half an hour
// for a page that never says). The bought videos go to the chat and never into a deck: they cannot be sold for keys. The server decides, and its answer is what is shown.
// What differs from game to game is asked of its shop (saleShop.ts). A won video comes to the same page: its first chest is free, and under the great button stands «Продать» (`gift`). Chests and moves: trioParts.ts, moves.ts; where all stands: saleLayout.ts; the rest: saleParts.ts.
import gsap from "gsap";
import { Container, RenderLayer, type TextureSource } from "pixi.js";
import { layout, onLayout } from "../../core/viewport";
import type { Step } from "../../core/ahead";
import { nextFrame, onFrame, setWaiting } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { accent, cue } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { peekLook } from "../../design/parts/peek";
import { soundLook } from "../../design/parts/sound";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { ease, palette, time } from "../../design/tokens";
import { mixTint } from "../../fx/curves";
import { Emitter, sparks } from "../../fx/particles";
import { isUndecided } from "../../services/api";
import { triesToPay } from "../../services/game";
import { notice, noticeError } from "../../ui/notice";
import { pressable, sourcesOf } from "../../ui/pixi/kit";
import type { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Sheen } from "../../ui/pixi/sheen";
import { measure } from "../../ui/pixi/sticker";
import { killDeep, tk } from "./common";
import { burstOpen, enter, fitsOpen, retitle, swayOf } from "./moves";
import { dropPieces } from "./peek";
import type { Passage } from "./passage";
import { SaleAsk } from "./saleAsk";
import { saleLayout } from "./saleLayout";
import { Podium } from "./podium";
import { SaleBack } from "./saleBack";
import { type Bar, buyBar, cross, doneBar, giftBar, priceTags, saidTag, underBar } from "./saleParts";
import { SwapPrice } from "./salePrice";
import type { SaleShop } from "./saleShop";
import { SaleSign, SignTitle } from "./saleSign";
import { SaleSum } from "./saleSum";
import { bigKey, chests as makeChests, exits, raysBehind } from "./trioParts";
import { TrioPeek } from "./trioPeek";

const L = trioLook.layout, M = trioLook.motion, O = M.open, PK = peekLook.trio, SL = saleLook.layout, SM = saleLook.motion, BN = saleLook.burn;
const ALL = [0, 1, 2], UNIT = M.unit;

interface Size { w: number; h: number }
export interface SalePage {
  root: Container;
  /** It comes on the screen. Resolves with how many chests he bought, once the page has gone dark; null: the deck's Back was taken from under it (`leave`), and it is gone at once. */
  enter: (host: Container, leave: Promise<void>) => Promise<number | null>;
  /** it was made only for its pictures: nobody sees it */
  drop: () => void;
}
/** what one frame gives to a page made behind a passage, ms */
const SLICE = 2.5; // not-look: a share of the 16.7 ms frame
/** The page made and shown at once (its pictures are in the caches by then: `saleAhead`). `passage`: something hides it meanwhile and brings it (passage.ts): it is made a few parts a frame then. */
export async function openSale(host: Container, shop: SaleShop, size: Size, leave: Promise<void>, passage?: Passage): Promise<number | null> {
  const parts = makeSale(shop, size, passage);
  let part = parts.next(), since = performance.now();
  for (; !part.done; part = parts.next()) {
    if (!passage || performance.now() - since < SLICE) continue;
    await nextFrame();
    since = performance.now();
  }
  return part.value.enter(host, leave);
}
/** Ahead of the discount: a page nobody sees is made, a part a step, and taken down. What its parts bake and write (pictures at their size, words, glass, rays) stays in the shared caches, and the
 *  real page draws nothing when it opens. The bundles «win», «chest» and «sale» must be here. `made`: before it goes (its pictures can be sent to the graphics card). */
export function saleAhead(shop: SaleShop, size: Size, made?: (pictures: TextureSource[]) => void): Step[] {
  const pictures = made && new Set<TextureSource>();
  let parts: ReturnType<typeof makeSale> | null = null;
  const q: Step[] = [], step = (): void => {
    const part = (parts ??= makeSale(shop, size, undefined, pictures)).next();
    if (!part.done) return void q.unshift(step);
    if (pictures && made) {
      // Include what only shows after a purchase (the open chests, «В чате» and the way out).
      sourcesOf(part.value.root, pictures);
      made([...pictures]);
    }
    part.value.drop();
  };
  q.push(step);
  return q;
}

function* makeSale(shop: SaleShop, size: Size, passage?: Passage, pictures?: Set<TextureSource>): Generator<void, SalePage, void> {
  const W = size.w, H = size.h, cx = W / 2, { count, full, unit, gift } = shop;
  const ctx = gsap.context(() => undefined);
  const run = <T,>(fn: () => T): T => {
    let r!: T;
    ctx.add(() => void (r = fn()));
    return r;
  };
  const root = new Container({ label: "sale" }), fx = new Emitter(), embers = new Emitter(true);
  const off = gift ? tk("feed.videos", { n: 1 }) : tk("sale.sum", { n: shop.percent }), lay = saleLayout(W, H, measure(off, "win"), !!gift);

  // ---- the stage, the number and its ribbon, the ruby chests with their prices, the button ----
  const hall = new SaleBack(lay, W, H), rays = raysBehind(lay, cx), sign = new SaleSign(cx, lay), podium = new Podium(cx, lay.podium.y, lay.podium.k, "sale_podium");
  rays.tint = palette[saleLook.back.rays];
  hall.place(layout());
  yield;
  // what the sculpted banner says, and shorter where a small one has no room for it
  const both = (key: string): [string, string] => [tk(key), tk(`${key}.short`)];
  const title = gift ? new SignTitle(tk("trio.title"), SL.ribbon.tone, lay.rk, lay.sign.w, tk("trio.title.short")) : new SignTitle(tk("sale.word"), SL.ribbon.tone, lay.rk, lay.sign.w);
  title.scale.set(lay.rk);
  title.position.set(0, lay.ribbonY - lay.sign.y);
  const sum = new SaleSum(off, SL.sign.sum.zoom, BN.flames, embers);
  sum.y = lay.sum.y - lay.sign.y;
  sum.scale.set(lay.sum.k);
  yield;
  const row = makeChests(lay, (i) => look(i), (c, fn, hit) => pressable(c, fn, { hit, surface: "paper" }));
  for (const c of row) {
    c.light.tint = palette[SL.chest.light];
    if (pictures) c.rig.collectSources(pictures);
  }
  for (const c of row) c.rig.s.bare = c.rig.s.calm = true;
  yield;
  const peek = new TrioPeek(row, lay, SM.look.lift, lay.sign.y + lay.sign.h + SM.look.clear);
  const tags = priceTags(lay, full, unit, gift ? tk("home.free") : undefined);
  // a page opened again after a purchase begins with what is left
  const was = shop.taken(), left = (): number[] => ALL.slice(0, count).filter((i) => !shop.taken().includes(i));
  // the chests he has opened to look: the button takes these, or all that are left while none is open (owner 2026-12-26)
  const looked = new Set<number>(), wanted = (): number[] => (looked.size ? [...looked].sort((a, b) => a - b) : left());
  yield;
  // a button for each number of videos there can be, the way out, «В чате» for each chest: made now, shown when their time comes
  const all = count - was.length, bars: Bar[] = [];
  for (let n = 1; n <= all; n++) {
    bars[n] = buyBar(lay, full, unit, n, n === count, () => press(n));
    // the full price is struck once, as the page comes in: on the bars that come later the discounted one stands
    if (n < all) for (const p of bars[n].prices ?? []) p.landed();
    yield;
  }
  // a won video: while its first chest is free the buttons ask one price less, and under them stands «Продать», later the way out
  const gifts: Bar[] = [];
  if (gift) for (let n = 1; n <= count; n++) {
    gifts[n] = giftBar(lay, unit, n, n === count, () => press(n));
    for (const p of gifts[n].prices ?? []) p.landed();
    yield;
  }
  const free = (): boolean => !!gift && !shop.taken().length, barOf = (n: number): Bar => (free() ? gifts : bars)[n];
  const sell = gift ? underBar(lay, tk("trio.sell"), true, () => void sellIt()) : null, away = gift ? underBar(lay, tk(shop.exit), false, () => void (busy || finish())) : null;
  let under: Bar | null = sell;
  if (gift) for (const [i, g] of tags.entries()) {
    g.price.landed();
    if (!was.includes(i)) g.price.node.visible = false;
  }
  const start = barOf(all), out = doneBar(lay, tk(shop.exit), () => finish());
  const notes = lay.tags.map((box) => saidTag(tk("sale.inChat"), box));
  yield;
  const question = gift ? null : new SaleAsk(W, H, shop.percent, stay, () => burn());
  yield;
  // (its × turns from now on: no part is left after it, so a page given up half made leaves nothing running)
  const x = run(() => cross(W, () => ask()));
  // the words the ribbon will say are written once
  title.ahead([[tk("trio.doneOne")], both("trio.doneAll"), gift ? both("trio.doneKey") : [tk("sale.burnt")]], pictures);
  const lamps = new Set<LampButton>([...start.lamps, ...(sell?.lamps ?? [])]);
  // the ribbon over the number: its flames rise behind the cloth
  sign.addChild(sum, title);
  root.addChild(hall, rays, podium, row[0].slot, row[2].slot, row[1].slot);
  const every = [...gifts, ...bars, sell, away, out].flatMap((b) => (b ? [b.bar] : []));
  // all that shines under the buttons is drawn together, then all that shines over them: two buttons cost no more draw calls than one (games/reels/states/board.ts)
  const lowLight = new RenderLayer(), highLight = new RenderLayer(), buttons = [...gifts, ...bars, sell, away, out].flatMap((b) => b?.lamps ?? []);
  root.addChild(...tags.map((g) => g.node), ...notes, sign, lowLight, ...every, highLight, ...(x ? [x] : []), ...(question ? [question] : []), embers);
  const shine = buttons.flatMap((b) => b.children.filter((c) => c.blendMode === "add")), lows = buttons.map((b) => b.children[0]);
  lowLight.attach(...lows);
  for (const run of [false, true]) highLight.attach(...shine.filter((c) => !lows.includes(c) && c instanceof Sheen === run));
  for (const c of [...notes, ...every]) c.visible = c === start.bar || c === sell?.bar;
  if (sell) sell.bar.alpha = 0;
  start.bar.alpha = sum.alpha = 0;
  if (x) x.alpha = 0;
  for (const g of tags) g.node.alpha = 0;

  /** the ways on after a sale */
  let ways: ReturnType<typeof exits> | null = null;
  let clock = 0, keyTick: ((t: number) => void) | null = null;
  const frame = (dt: number, now: number): void => {
    const t = now / 1000;
    clock += dt / 1000;
    hall.update(t);
    sign.update(t);
    podium.update(t);
    for (let i = 0; i < row.length; i++) row[i].rig.update(dt, now + i * M.idleLag * 1000);
    for (const l of lamps) l.update(t);
    title.update(t);
    sum.update(t, dt);
    sum.word.scale.set(UNIT.x + SM.sum.breath * Math.sin(clock * SM.sum.hz));
    question?.update(t);
    keyTick?.(t);
    peek.update(t);
    fx.step(dt);
    embers.step(dt);
    rays.rotation += (dt / 1000 / L.rays.turn) * Math.PI * 2;
  };

  const sways: gsap.core.Tween[] = [];
  let entrance: gsap.core.Timeline | null = null;
  const comeIn = (): gsap.core.Timeline => run(() => {
    const tl = enter({ rays, title, row, bar: start.bar, rk: lay.rk }, run, sways, passage?.at.chests);
    const S = { ...SM.sum, ...(passage && { at: passage.at.sum }) }, k = lay.sum.k;
    if (passage) {
      hall.drawn = 1;
      tl.add(sign.enter(), passage.at.sign);
    } else {
      sign.enter();
      tl.add(hall.enter(), 0);
    }
    tl.fromTo(sum, { alpha: 0 }, { alpha: 1, duration: S.s / 2, ease: ease.out, immediateRender: false }, S.at);
    tl.fromTo(sum.scale, { x: k * S.from, y: k * S.from }, { x: k * UNIT.x, y: k * UNIT.y, duration: S.s, ease: ease.pop, immediateRender: false }, S.at);
    tl.add(() => {
      haptic("press");
      if (entrance === tl) accent("sign");
    }, S.at + S.s / 2);
    if (x) tl.to(x, { alpha: 1, duration: time.medium3 }, SM.crossAt);
    if (sell) tl.fromTo(sell.bar, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop, immediateRender: false }, M.at.buttons + SM.tagStep);
    // the prices come under their chests with the button; then one at a time, left to right, each steps forward, is
    // struck and turns into the discounted one, and last the total on the button
    const F = SM.focus, step = SwapPrice.lands + SM.beat;
    let at = M.at.buttons + SM.strike.after;
    tags.forEach((g, i) => {
      if (was.includes(i)) return;
      const { node } = g, y = node.y;
      tl.to(node, { alpha: 1, duration: SM.tagIn, ease: ease.out }, M.at.buttons + i * SM.tagStep);
      if (gift) return;
      tl.to(node.scale, { x: F.scale, y: F.scale, duration: F.inFor, ease: F.inEase }, at - F.inFor);
      tl.to(node, { y: y + F.lift, duration: F.inFor, ease: F.inEase }, at - F.inFor);
      g.price.play(tl, at);
      tl.add(() => {
        if (entrance === tl) accent("price", 1 + (i - 1) * soundLook.sale.pitch, (i - 1) * soundLook.sale.pan);
      }, at + SwapPrice.lands);
      tl.to(node.scale, { ...UNIT, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
      tl.to(node, { y, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
      at += step;
    });
    for (const p of start.prices ?? []) p.play(tl, at);
    // the chests bought before the page was opened again open as it comes in
    if (was.length) tl.add(() => land(true), M.at.buttons);
    return tl;
  });
  /** a choice made while the entrance plays ends it where it was going */
  const settle = (): void => {
    const old = entrance;
    entrance = null; // skip price accents when all remaining marks are crossed at once
    old?.progress(1).kill();
  };

  // ---- the state: the open chests by the server's last word, the bar on the screen ----
  let shown: Bar | null = start;
  /** the page's clock when the button hears again after a purchase */
  let deaf = 0;
  let busy = false, waiting = false, closed = false, asking = false, armed = false, over = false, dark = false, burned = false;
  const opened = new Set<number>();
  // they only wait for a tap (loops and tweens), but for a chest that opens: it moves by its own clock
  const settled = (c: (typeof row)[number]): boolean => c.rig.settled;
  const still = (): boolean => fx.count === 0 && !asking && !dark && row.every(settled);
  const stops: (() => void)[] = [];

  // Back asks, and so does the cross where there is one: the screen keeps its own entry on the overlays while it can ask
  const arm = () => void (armed || ((armed = true), pushOverlay("modal", "sale", () => ((armed = false), ask()))));
  const disarm = () => void (armed && ((armed = false), popOverlay("sale")));
  const report = (): Record<string, unknown> => ({
    state: over ? "done" : opened.size ? "rest" : "held", bought: shop.taken().length, taken: shop.taken(), looked: [...looked], asking, title: title.title.text,
    canBuy: clock >= deaf && !busy && !waiting && !closed && !asking && !over && !dark && accepts(wanted().length),
    chests: row.map((c) => c.slot.getGlobalPosition()),
    tags: tags.map((g) => ({ ...g.node.getGlobalPosition(), shown: g.node.visible && g.node.alpha > 0 })),
    buttons: (asking && question ? question.lamps : [...(shown?.lamps ?? []), ...(under?.lamps ?? []), ...(ways?.lamps ?? [])]).map((b) => ({ ...b.getGlobalPosition(), w: b.w, h: b.h, word: b.word.text })),
    cross: x?.getGlobalPosition() ?? null,
  });

  /** a tap on a chest or its price: it opens and its video leaps out, another tap shuts it. The button follows. */
  function look(i: number): void {
    if (closed || asking || busy || waiting || over || opened.has(i)) return;
    haptic("press");
    settle();
    // the entrance it ended may have opened this very chest: bought before the page was opened again
    if (opened.has(i)) return;
    deaf = 0;
    const on = !looked.has(i);
    if (on) looked.add(i);
    else looked.delete(i);
    accent(on ? "sparkle" : "back");
    if (on) sparks(fx, row[i].slot.x, row[i].slot.y, SM.look.sparks, SM.look.power);
    run(() => ajar(i, on));
    choose();
  }
  function ajar(i: number, on: boolean): void {
    gsap.to(row[i].rig.s, { ajar: on ? 1 : 0, duration: on ? SM.look.inS : SM.look.outS, ease: on ? ease.pop : ease.in, overwrite: true }); // not-look: open, shut
    peek.look(i, on);
  }
  /** which chest is the free one now: the first he looks into, any of them while he has not; none once he has taken it */
  function reprice(): void {
    if (!gift) return;
    const first = free() ? [...looked][0] : -1;
    tags.forEach(({ price, free: word }, i) => {
      const now = free() && (first === undefined || first === i);
      if (!word || word.visible === now) return;
      word.visible = now;
      price.node.visible = !now;
    });
  }
  /** what he looked into and did not buy is shut again */
  function shutAll(): void {
    for (const i of looked) ajar(i, false);
    looked.clear();
  }
  /** the button for as many videos as he wants now */
  let swap: gsap.core.Timeline | null = null;
  function choose(): void {
    reprice();
    const next = barOf(wanted().length);
    if (next === shown) return;
    swap?.progress(1);
    run(() => show(next, (swap = gsap.timeline())));
  }

  /** The button for `n` videos buys what it says and nothing else: one that goes, or is not there yet, takes no tap (a second quick tap after a purchase would have bought the chests left). */
  function accepts(n: number): boolean {
    return !!shown && barOf(n) === shown && shown.bar.alpha >= SM.taps;
  }
  function press(n: number): void {
    if (clock < deaf) return void (deaf = clock + SM.deaf);
    const want = wanted();
    if (want.length !== n || !accepts(n)) return;
    void act(want);
  }
  async function act(chests: number[]): Promise<void> {
    if (busy || waiting || closed || asking || over || dark || !chests.length || chests.some((i) => opened.has(i))) return;
    busy = true;
    haptic("press");
    settle();
    const need = unit * (chests.length - (free() ? 1 : 0)); // not-look: the free one
    let short = false;
    try {
      const r = await shop.buy(chests);
      short = r === "short";
      if (!closed && need > 0 && r === "bought") accent("debit");
      if (!short && !closed) run(() => (gift?.sold ? sold() : r === "gone" && !shop.taken().some((i) => !opened.has(i)) ? gone() : land()));
    } catch (e) {
      noticeError(e);
      // a refusal: the way on. A failure of the server is none, nor another price: the discount stands, the next tap asks again
      if (!isUndecided(e) && !(e instanceof Error && "code" in e && e.code === "price_changed") && !closed) run(() => gone(true));
    } finally {
      busy = false;
    }
    // (the page may have been taken down while the server answered)
    if (!short || closed || dark) return;
    // the shop of tries; the purchase goes on once they are there. Until then nothing else is bought (the button is dim), the way out still works
    const pay = [...(shown?.prices ? shown.lamps : []), ...(under === sell ? (sell?.lamps ?? []) : [])], dim = (on: boolean): void => pay.forEach((l) => l.setOff(on));
    const come = await shop.topup(need, () => {
      waiting = true;
      if (closed) return;
      dim(true);
      dimTags(SM.tagWait);
    });
    waiting = false;
    if (closed || dark) return;
    dim(false);
    dimTags(1);
    if (come && triesToPay() >= need) void act(chests);
  }

  /** the prices of the chests still closed: they answer nothing while they are dim */
  const dimTags = (alpha: number): void => tags.forEach((g, i) => void (opened.has(i) || run(() => gsap.to(g.node, { alpha, duration: SM.tagOut, overwrite: "auto" }))));

  /** the server's word: the chests it sold open with their pieces (their prices go), the ribbon names it, the way on comes. `again`: they were bought before the page was opened again */
  function land(again = false): void {
    const fresh = shop.taken().filter((i) => !opened.has(i));
    if (!fresh.length) return;
    fresh.forEach((i) => {
      opened.add(i);
      row[i].slot.eventMode = "none"; // nothing is left to tap on it
    });
    const tl = gsap.timeline(), done = opened.size >= count || !!shop.over?.();
    swap?.progress(1);
    // whose windows are out stay, then sink into their chests
    const stayed = new Set(fresh.filter((i) => looked.delete(i)));
    if (gift) beneath(done ? null : away);
    if (done) {
      show(null, tl);
      // the others went back
      if (opened.size < count) dimTags(0);
    } else if (!again) {
      deaf = clock + SM.deaf;
      choose();
    }
    const name: [string, string?] = opened.size >= count ? both("trio.doneAll") : [tk("trio.doneOne")];
    if (gift && opened.size > 1) tl.add(() => write(tk("feed.videos", { n: opened.size })), O.tense + O.lock); // not-look: the sign says one from the first
    if (title.title.text !== name[0]) retitle(title, name, tl, lay.rk);
    over = done;
    // three open heaps side by side keep inside the grid only drawn together first
    const together = fresh.length === count, k = Math.min(O.allK, (W - 2 * L.side) / (lay.rowW * O.openW));
    if (together) row.forEach((c, i) => tl.to(c.slot, { x: cx + (lay.at[i].x - cx) * k, duration: time.medium3, ease: ease.out }, 0));
    (together ? [1, 0, 2] : fresh).forEach((i, n) => {
      const c = row[i], at = n * O.each, burst = at + O.tense + O.lock;
      // a chest that is his shines gold
      c.light.tint = palette[SL.chest.won];
      burstOpen(c, n, at, tl, together ? k : Math.min(1, fitsOpen(c, c.slot.x, W)), fx, () => swayOf(sways, i)?.kill());
      tl.to(tags[i].node, { alpha: 0, duration: SM.tagOut, ease: ease.in, onComplete: () => void (tags[i].node.visible = false) }, at);
      if (stayed.has(i)) peek.take(tl, i, burst);
      else peek.ownShow(tl, i, burst + PK.ownAt, together ? PK.own / 2 : PK.own);
      said(i, together ? k : 1, tl, burst + SM.tagOut);
    });
    if (done) tl.add(() => show(out, gsap.timeline()), together ? M.exitAllAt : M.exitAt);
  }

  /** the sign says something else */
  function write(text: string): void {
    sum.word.text = text;
    sum.scale.set(saleLayout(W, H, measure(text, "win"), true).sum.k);
    sum.alpha = 1;
    slam(sum.word);
  }

  /** the button under the great one changes */
  function beneath(next: Bar | null): void {
    const old = under;
    if (old === next) return;
    under = next;
    if (old) {
      old.lamps.forEach((l) => lamps.delete(l));
      gsap.to(old.bar, { alpha: 0, duration: SM.swap, ease: ease.in, onComplete: () => void (old.bar.visible = false) });
    }
    if (!next) return;
    next.bar.visible = true;
    next.lamps.forEach((l) => lamps.add(l));
    gsap.fromTo(next.bar, { alpha: 0 }, { alpha: 1, duration: SM.swap, ease: ease.out });
  }

  /** «Продать»: the chests stay shut and sink, the key comes up in their middle, and the way on leads into the secret room too */
  async function sellIt(): Promise<void> {
    if (!gift || busy || waiting || closed || over || dark || !free()) return;
    busy = true;
    haptic("press");
    settle();
    try {
      await gift.sell();
      if (!closed) run(() => (gift.sold ? sold() : land()));
    } catch (e) {
      noticeError(e);
      if (!isUndecided(e) && !closed) run(() => gone(true));
    } finally {
      busy = false;
    }
  }
  function sold(): void {
    over = true;
    shutAll();
    dimTags(0);
    beneath(null);
    const tl = gsap.timeline(), S = M.sell, { key, tick } = bigKey(lay, cx);
    ways = gift!.rooms ? exits(lay, () => finish(), () => {
      gift!.room = true;
      finish();
    }) : null;
    show(null, tl);
    retitle(title, both("trio.doneKey"), tl, lay.rk);
    row.forEach((c, i) => {
      c.slot.eventMode = "none";
      swayOf(sways, i)?.kill();
      tl.to(c.slot, { alpha: O.dim, y: c.slot.y + S.sink, duration: O.fade }, 0);
      tl.to(c.slot.scale, { x: O.shrink, y: O.shrink, duration: O.fade, ease: ease.out }, 0);
    });
    key.alpha = 0;
    root.addChild(key);
    // the sign says what he got instead
    tl.to(sum, { alpha: 0, duration: SM.sum.out, ease: ease.in }, 0);
    keyTick = tick;
    tl.fromTo(key.scale, { x: S.keyFrom, y: S.keyFrom }, { ...UNIT, duration: time.long2, ease: ease.popStrong }, O.fade);
    tl.to(key, { alpha: 1, duration: time.medium1 }, O.fade);
    cue(tl, "take", O.fade + time.medium3);
    tl.add(() => {
      write("+1");
      haptic("land");
      sparks(fx, key.x, key.y, SM.look.sparks, SM.look.power);
    }, O.fade + time.medium3);
    if (!ways) return void tl.add(() => show(out, gsap.timeline()), M.exitAt);
    ways.ways.alpha = 0;
    root.addChild(ways.ways);
    ways.lamps.forEach((l) => lamps.add(l));
    tl.fromTo(ways.ways, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop, immediateRender: false }, M.exitAt);
  }

  /** a bought chest says where its video is, in the place of its price (`k`: how near the chests stand together) */
  function said(i: number, k: number, tl: gsap.core.Timeline, when: number): void {
    const { x, y } = lay.tags[i], node = notes[i];
    node.position.set(cx + (x - cx) * k, y);
    node.alpha = 0;
    node.visible = true;
    tl.fromTo(node, { alpha: 0, y: y + M.hintRise }, { alpha: 1, y, duration: time.long1, ease: ease.pop, immediateRender: false }, when);
  }

  /** the bar on the screen goes. `next` comes over it, on the same place: only what is written changes; with nothing under it, it rises */
  function show(next: Bar | null, tl: gsap.core.Timeline): void {
    const old = shown;
    shown = next;
    const off = (b: Bar): void => {
      b.bar.visible = false;
      b.lamps.forEach((l) => lamps.delete(l));
    };
    if (old && !next) tl.to(old.bar, { alpha: 0, duration: SM.swap, ease: ease.in, onComplete: () => off(old) }, 0);
    if (!next) return;
    // it may still be on its way out
    gsap.killTweensOf(next.bar);
    next.bar.visible = true;
    next.bar.alpha = 0;
    next.lamps.forEach((l) => lamps.add(l));
    if (!old) {
      next.bar.y = M.buttonRise;
      tl.to(next.bar, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop }, 0);
      return;
    }
    next.bar.y = 0;
    if (root.getChildIndex(next.bar) < root.getChildIndex(old.bar)) root.swapChildren(next.bar, old.bar);
    tl.to(next.bar, { alpha: 1, duration: SM.swap, ease: ease.out, onComplete: () => off(old) }, 0);
  }

  /** the chests are gone (the server's time ran out, or a refusal): said, unless he was `told` it in the server's own words, and the way on */
  function gone(told = false): void {
    over = true;
    beneath(null);
    if (!told) notice("alert", tk("trio.restGone"));
    dimTags(0);
    shutAll();
    // (a won video that is his stays on the sign)
    if (!gift || !opened.size) gsap.to(sum, { alpha: 0, duration: SM.sum.out, ease: ease.in });
    show(out, gsap.timeline());
  }

  // ---- «Скидка сгорит!» while nothing is bought; after a purchase Back just closes ----
  function ask(): void {
    if (closed || asking || dark) return;
    if (busy) return arm();
    // a won video waits for him: there is nothing to ask
    if (over || opened.size || !question) return finish();
    settle();
    disarm();
    asking = true;
    haptic("press");
    run(() => {
      question.open();
      gsap.to(sum, { alpha: 0, duration: SM.swap, ease: ease.out, overwrite: "auto" });
    });
    pushOverlay("modal", "saleAsk", stay);
  }
  function stay(): void {
    if (!asking || closed) return;
    asking = false;
    popOverlay("saleAsk");
    run(() => {
      question?.shut();
      gsap.to(sum, { alpha: 1, duration: SM.swap, ease: ease.out, overwrite: "auto" });
    });
    arm();
  }

  /** He gives it up: the number burns away, the lamps go out, the chests sink into the dark. A tap hurries it. */
  function burn(): void {
    if (!asking || closed) return;
    asking = false;
    dark = burned = true;
    popOverlay("saleAsk");
    shop.leave();
    root.interactiveChildren = false;
    haptic("big");
    run(() => {
      question?.shut();
      for (const s of sways) s.kill();
      const cold = [0, 0, 0], tl = gsap.timeline(), F = BN.flames, E = BN.embers, C = BN.chests, P = BN.lamps;
      tl.to(sum, { alpha: 1, duration: BN.at }, 0);
      tl.fromTo(sum, { heat: 0 }, { heat: 1, duration: F.inS, ease: ease.out }, BN.at);
      tl.fromTo(sum, { burnt: 0 }, { burnt: 1, duration: BN.s, ease: BN.ease }, BN.at);
      tl.add(() => void (sum.sparks = E.rate), BN.at);
      tl.to(sum, { heat: 0, duration: F.outS, ease: ease.in, overwrite: false }, BN.at + F.outAt);
      tl.add(() => void (sum.sparks = 0), BN.at + BN.s);
      tl.to(x ? [x, shown!.bar] : shown!.bar, { alpha: 0, duration: BN.tags, ease: ease.in }, 0);
      tags.forEach((g, i) => tl.to(g.node, { alpha: 0, duration: BN.tags, ease: ease.in }, C.at + i * C.step));
      tl.to(peek.layer, { alpha: 0, duration: BN.tags }, 0);
      shutAll();
      accent("fall");
      tl.add(() => retitle(title, [tk("sale.burnt")], gsap.timeline(), lay.rk), BN.word - M.retitle.at);
      tl.to(hall, { lit: 0, duration: P.s, ease: ease.in }, P.at);
      tl.to([rays, ...sign.shine, ...podium.shine], { alpha: 0, duration: P.s, ease: ease.in }, P.at);
      row.forEach((c, i) => {
        tl.to(cold, { [i]: 1, duration: C.s, ease: ease.out, onUpdate: () => void (c.rig.tint = mixTint(palette.white, palette[C.tint], cold[i])) }, C.at + i * C.step);
        tl.to(c.light, { alpha: 0, duration: C.s }, C.at + i * C.step);
        tl.to(c.slot, { y: `+=${C.sink}`, duration: C.s, ease: ease.in }, C.at + i * C.step);
      });
      tl.add(() => goes(BN.out.s, () => finish(true)), BN.out.at);
    });
  }

  /** it goes off the screen in its own way */
  function goes(s: number, gone: () => void): void {
    if (passage) void passage.leave().then(gone);
    else run(() => gsap.to(root, { alpha: 0, duration: s, ease: ease.in, onComplete: gone }));
  }
  function close(): void {
    if (closed) return;
    closed = true;
    // closed before all the chests were bought: the others go back now, not when the server's half hour runs out
    if (!burned && !over) shop.leave();
    popOverlay("saleAsk");
    disarm();
    for (const stop of stops) stop();
    probeHook("sale", null);
    if (x) gsap.killTweensOf(x.sign.scale);
    killDeep(root, gsap);
    ctx.revert();
    peek.close();
    dropPieces();
  }
  function finish(now = false): void {
    if (closed) return;
    const end = (): void => {
      if (closed) return;
      close();
      // (what `close` puts back is not seen again)
      root.visible = false;
      tell(shop.taken().length);
    };
    if (now) return end();
    if (dark) return;
    dark = true;
    root.interactiveChildren = false;
    if (gift?.room) {
      // the way into the room begins over the page itself: it stands until `leave`
      disarm();
      return tell(shop.taken().length);
    }
    goes(SM.leave, end);
  }
  let tell: (bought: number | null) => void = () => undefined;
  return {
    root,
    enter: async (host, leave) => {
      host.addChild(root, fx);
      root.addChildAt(peek.layer, root.getChildIndex(question ?? embers));
      void peek.load(shop.peeks);
      hall.place(layout());
      if (passage) {
        // Draw the first frame and prepare the moves under the closed curtain. Its rise used to do both at once.
        root.interactiveChildren = false;
        entrance = comeIn().pause();
        const ready = await Promise.race([passage.ready().then(() => true), leave.then(() => false)]);
        if (!ready) {
          close();
          return null;
        }
        root.interactiveChildren = true;
        passage.enter(entrance, { root, places: [...lay.at.map(({ x, y }, i) => ({ x, y, w: lay.sizes[i] * L.chest.wK })), { x: cx, y: lay.sum.y, w: lay.sign.w }] });
        entrance.play();
      } else {
        entrance = comeIn();
      }
      stops.push(onLayout((l) => hall.place(l)), onFrame(frame), setWaiting(still));
      arm();
      probeHook("sale", report);
      void leave.then(() => {
        if (closed) return;
        close();
        tell(null);
      });
      return new Promise((resolve) => (tell = resolve));
    },
    drop: () => {
      if (x) gsap.killTweensOf(x.sign.scale);
      ctx.revert();
      root.destroy({ children: true, context: true });
      fx.destroy({ children: true });
    },
  };
}
