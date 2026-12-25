// The discount's page, one for the wheel, «Сапёр» and the reels: three ruby chests with videos at the won discount, here and now only. The great «−25%» hangs over them on a sign, under its ribbon. A tap on a
// chest shows its blurred piece over it (nothing is paid to look); the price button under a chest buys that one (any, in any order: owner 2026-12-21, «"только это" это какое?»), the great
// button all that are left. Each price shows the full one struck out and the discounted one landing. Too few tries: the shop of tries, and the purchase goes on once they are there. The cross
// (and Back) asks «Скидка сгорит!» while nothing is bought (saleAsk.ts); closed, the discount burns before his eyes and the chests go back (no timer: the server only keeps them half an hour
// for a page that never says). The bought videos go to the chat and never into a deck: they cannot be sold for keys. The server decides, and its answer is what is shown.
// What differs from game to game is asked of its shop (saleShop.ts). Stage and moves: the newbie's trio (trioParts.ts, moves.ts); where all stands: saleLayout.ts; the rest: saleParts.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { layout, onLayout } from "../../core/viewport";
import { onFrame, setWaiting } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { haptic } from "../../core/telegram";
import { peekLook } from "../../design/parts/peek";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { ease, palette, time } from "../../design/tokens";
import { mixTint } from "../../fx/curves";
import { Emitter } from "../../fx/particles";
import { isUndecided } from "../../services/api";
import { triesToPay } from "../../services/game";
import { notice, noticeError } from "../../ui/notice";
import { pressable } from "../../ui/pixi/kit";
import type { LampButton } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { measure, Sticker } from "../../ui/pixi/sticker";
import { killDeep, tk } from "./common";
import { burstOpen, enter, fitsOpen, retitle, swayOf } from "./moves";
import { demoPeek, dropPieces } from "./peek";
import { SaleAsk } from "./saleAsk";
import { saleLayout } from "./saleLayout";
import { Podium } from "./podium";
import { SaleBack } from "./saleBack";
import { type Bar, buyBar, cross, doneBar, priceTags } from "./saleParts";
import { SwapPrice } from "./salePrice";
import type { SaleShop } from "./saleShop";
import { SaleSign } from "./saleSign";
import { SaleSum } from "./saleSum";
import { chests as makeChests, raysBehind } from "./trioParts";
import { TrioPeek } from "./trioPeek";

const L = trioLook.layout, M = trioLook.motion, O = M.open, PK = peekLook.trio, SL = saleLook.layout, SM = saleLook.motion, BN = saleLook.burn;
const ALL = [0, 1, 2], UNIT = M.unit;

/** Resolves with how many chests he bought, once the page has gone dark; null: the deck's Back was taken from under it (`leave`), and it is gone at once. */
export function openSale(host: Container, shop: SaleShop, size: { w: number; h: number }, leave: Promise<void>): Promise<number | null> {
  return new Promise((resolve) => {
    const W = size.w, H = size.h, cx = W / 2, { count, full, unit } = shop;
    const ctx = gsap.context(() => undefined);
    const run = <T,>(fn: () => T): T => {
      let r!: T;
      ctx.add(() => void (r = fn()));
      return r;
    };
    const root = new Container({ label: "sale" }), fx = new Emitter(), embers = new Emitter(true);
    host.addChild(root, fx);
    const off = tk("sale.sum", { n: shop.percent }), lay = saleLayout(W, H, measure(off, "win"));

    // ---- the stage, the number and its ribbon, the ruby chests with their prices, the button, the cross ----
    const hall = new SaleBack(lay, W, H), rays = raysBehind(lay, cx), sign = new SaleSign(cx, lay), podium = new Podium(cx, lay.podium.y, lay.podium.k);
    rays.tint = palette[saleLook.back.rays];
    hall.place(layout());
    const stopFit = onLayout((l) => hall.place(l));
    const title = new Ribbon(tk("sale.word"), SL.ribbon.tone, lay.rk);
    title.scale.set(lay.rk);
    title.pivot.set(Ribbon.mid.x, Ribbon.mid.y);
    title.position.set((Ribbon.mid.x - L.ribbon.w / 2) * lay.rk, lay.ribbonY - lay.sign.y);
    const sum = new SaleSum(off, SL.sign.sum.zoom, W, BN.flames, embers);
    sum.y = lay.sum.y - lay.sign.y;
    sum.scale.set(lay.sum.k);
    const row = makeChests(lay, (i) => void look(i), (c, fn, hit) => pressable(c, fn, { hit }));
    for (const c of row) c.light.tint = palette[SL.chest.light];
    const peek = shop.peeks?.some(Boolean) || demoPeek() ? new TrioPeek(row, lay, { peeks: shop.peeks?.map((p) => p ?? "") }) : null;
    const tags = priceTags(lay, full, unit, (i) => void act([i]));
    // a page opened again after a purchase begins with what is left
    const was = shop.taken(), left = (): number[] => ALL.slice(0, count).filter((i) => !shop.taken().includes(i));
    const start = buyBar(lay, full, unit, count - was.length, !was.length, () => void act(left()));
    const x = run(() => cross(W, () => ask()));
    const question = new SaleAsk(W, H, shop.percent, embers, stay, () => burn());
    const lamps = new Set<LampButton>(start.lamps);
    // the ribbon over the number: its flames rise behind the cloth
    sign.addChild(sum, title);
    root.addChild(hall, rays, podium, row[0].slot, row[2].slot, row[1].slot);
    for (const g of tags) root.addChild(g.node);
    root.addChild(sign, start.bar, x.node);
    if (peek) root.addChild(peek.layer);
    root.addChild(question, embers);
    start.bar.alpha = x.node.alpha = sum.alpha = 0;
    for (const g of tags) g.node.alpha = 0;

    let clock = 0;
    const offFrame = onFrame((dt, now) => {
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
      question.update(t, dt);
      peek?.update(t);
      fx.step(dt);
      embers.step(dt);
      rays.rotation += (dt / 1000 / L.rays.turn) * Math.PI * 2;
    });

    const sways: gsap.core.Tween[] = [], nothing = new Container();
    let entrance: gsap.core.Timeline | null = run(() => {
      const tl = enter({ scenery: { show: () => void sign.enter() }, rays, title, row, hint: nothing, bar: start.bar, rk: lay.rk, hintY: 0 }, run, sways);
      const S = SM.sum, k = lay.sum.k;
      tl.add(hall.enter(), 0);
      tl.fromTo(sum, { alpha: 0 }, { alpha: 1, duration: S.s / 2, ease: ease.out, immediateRender: false }, S.at);
      tl.fromTo(sum.scale, { x: k * S.from, y: k * S.from }, { x: k * UNIT.x, y: k * UNIT.y, duration: S.s, ease: ease.pop, immediateRender: false }, S.at);
      tl.add(() => haptic("press"), S.at + S.s / 2);
      tl.to(x.node, { alpha: 1, duration: time.medium3 }, SM.crossAt);
      // the prices come under their chests with the button; then one at a time, left to right, each steps forward, is
      // struck and turns into the discounted one, and last the total on the button
      const F = SM.focus, step = SwapPrice.lands + SM.beat;
      let at = M.at.buttons + SM.strike.after;
      tags.forEach((g, i) => {
        if (was.includes(i)) return;
        const { node } = g, y = node.y;
        tl.to(node, { alpha: 1, duration: SM.tagIn, ease: ease.out }, M.at.buttons + i * SM.tagStep);
        tl.to(node.scale, { x: F.scale, y: F.scale, duration: F.inFor, ease: F.inEase }, at - F.inFor);
        tl.to(node, { y: y + F.lift, duration: F.inFor, ease: F.inEase }, at - F.inFor);
        g.price.play(tl, at);
        tl.to(node.scale, { ...UNIT, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
        tl.to(node, { y, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
        at += step;
      });
      for (const p of start.prices ?? []) p.play(tl, at);
      // the chests bought before the page was opened again open as it comes in
      if (was.length) tl.add(() => land(), M.at.buttons);
      return tl;
    });
    /** a choice made while the entrance plays ends it where it was going */
    const settle = () => void (entrance?.progress(1).kill(), (entrance = null));

    // ---- the state: the open chests by the server's last word, the bar on the screen ----
    let shown: Bar | null = start, result: Sticker | null = null;
    let busy = false, waiting = false, closed = false, asking = false, armed = false, over = false, dark = false;
    const looked = new Set<number>(), opened = new Set<number>();
    // they only wait for a tap (loops and tweens), but for a chest that opens: it moves by its own clock
    const settled = (c: (typeof row)[number]): boolean => c.rig.settled;
    const stopWaiting = setWaiting(() => fx.count === 0 && !asking && !dark && row.every(settled));

    // Back asks as the cross does: the screen keeps its own entry on the overlays while it can ask
    const arm = () => void (armed || ((armed = true), pushOverlay("modal", "sale", () => ((armed = false), ask()))));
    const disarm = () => void (armed && ((armed = false), popOverlay("sale")));
    arm();

    probeHook("sale", () => ({
      state: over ? "done" : opened.size ? "rest" : "held", bought: shop.taken().length, taken: shop.taken(), asking, title: title.title.text,
      chests: row.map((c) => c.slot.getGlobalPosition()),
      tags: tags.map((g) => ({ ...g.node.getGlobalPosition(), shown: g.node.visible && g.node.alpha > 0 })),
      buttons: (asking ? question.lamps : (shown?.lamps ?? [])).map((b) => ({ ...b.getGlobalPosition(), w: b.w, h: b.h, word: b.word.text })),
      cross: x.node.getGlobalPosition(),
    }));

    /** a tap on a chest: its piece shows over it (the price under it buys it) */
    async function look(i: number): Promise<void> {
      if (closed || asking || busy || over || opened.has(i)) return;
      haptic("press");
      settle();
      if (!peek || looked.has(i)) return;
      looked.add(i);
      await peek.settled();
      if (!closed && !opened.has(i)) run(() => peek.crack(gsap.timeline(), i, 0));
    }

    async function act(chests: number[]): Promise<void> {
      if (busy || waiting || closed || asking || over || !chests.length || chests.some((i) => opened.has(i))) return;
      busy = true;
      haptic("press");
      settle();
      const need = unit * chests.length;
      let short = false;
      try {
        const r = await shop.buy(chests);
        short = r === "short";
        if (!short && !closed) run(() => (r === "gone" && !shop.taken().some((i) => !opened.has(i)) ? gone() : land()));
      } catch (e) {
        noticeError(e);
        // a refusal: the way on. A failure of the server is none, nor another price: the discount stands, the next tap asks again
        if (!isUndecided(e) && !(e instanceof Error && "code" in e && e.code === "price_changed") && !closed) run(() => gone());
      } finally {
        busy = false;
      }
      if (!short) return;
      // the shop of tries; the purchase goes on once they are there. Until then nothing else is bought (the button is dim), the cross still works
      const pay = shown?.prices ? shown.lamps[0] : null;
      const come = await shop.topup(need, () => {
        waiting = true;
        if (closed) return;
        pay?.setOff(true);
        dimTags(SM.tagWait);
      });
      waiting = false;
      if (closed) return;
      pay?.setOff(false);
      dimTags(1);
      if (come && triesToPay() >= need) void act(chests);
    }

    /** the prices of the chests still closed: they answer nothing while they are dim */
    const dimTags = (alpha: number): void => tags.forEach((g, i) => void (opened.has(i) || run(() => gsap.to(g.node, { alpha, duration: SM.tagOut, overwrite: "auto" }))));

    /** the server's word: the chests it sold open with their pieces (their prices go), the ribbon names it, the way on comes */
    function land(): void {
      const fresh = shop.taken().filter((i) => !opened.has(i));
      if (!fresh.length) return;
      fresh.forEach((i) => opened.add(i));
      const tl = gsap.timeline(), done = opened.size >= count, again = !done && shown === start && opened.size === was.length;
      // the bar goes only when it changes: that of a page opened again stays as it came
      if (!again) show(null, tl);
      const name = tk(fresh.length === count ? "trio.doneAll" : "trio.doneOne");
      if (title.title.text !== name) retitle(title, name, tl, lay.rk);
      if (done) {
        over = true;
        disarm();
        tl.to(sum, { alpha: 0, duration: SM.sum.out, ease: ease.in }, 0);
      }
      peek?.hideChests(tl, 0, [...fresh]);
      // three open heaps side by side keep inside the grid only drawn together first
      const together = fresh.length === count, k = Math.min(O.allK, (W - 2 * L.side) / (lay.rowW * O.openW));
      if (together) row.forEach((c, i) => tl.to(c.slot, { x: cx + (lay.at[i].x - cx) * k, duration: time.medium3, ease: ease.out }, 0));
      (together ? [1, 0, 2] : fresh).forEach((i, n) => {
        const c = row[i], at = n * O.each, burst = at + O.tense + O.lock;
        burstOpen(c, n, at, tl, together ? k : Math.min(1, fitsOpen(c, c.slot.x, W)), fx, () => swayOf(sways, i)?.kill());
        tl.to(tags[i].node, { alpha: 0, duration: SM.tagOut, ease: ease.in, onComplete: () => void (tags[i].node.visible = false) }, at);
        peek?.ownShow(tl, i, burst + PK.ownAt, together ? PK.own / 2 : PK.own);
        if (!together) said(tk("sale.inChat"), lay.tags[i].x, lay.at[1].x - lay.at[0].x, tl, burst + SM.tagOut);
      });
      if (together) said(tk("trio.toChatAll", { n: fresh.length }), cx, W - 2 * L.side, tl, M.resultAllAt);
      const next = done ? doneBar(lay, tk(shop.exit), () => finish()) : again ? null : buyBar(lay, full, unit, count - opened.size, false, () => void act(left()));
      if (next) tl.add(() => show(next, gsap.timeline()), together ? M.exitAllAt : done ? M.exitAt : O.tense + O.lock);
    }

    /** the outcome in the place of the prices: under one chest, or one line for the three */
    function said(text: string, at: number, fit: number, tl: gsap.core.Timeline, when: number): void {
      result = new Sticker({ text, role: "hot", fit });
      result.position.set(at, lay.resultY);
      result.alpha = 0;
      root.addChildAt(result, root.getChildIndex(sign));
      tl.fromTo(result, { alpha: 0, y: lay.resultY + M.hintRise }, { alpha: 1, y: lay.resultY, duration: time.long1, ease: ease.pop, immediateRender: false }, when);
    }

    /** the bar on the screen goes, `next` (if any) rises in its place */
    function show(next: Bar | null, tl: gsap.core.Timeline): void {
      const old = shown;
      shown = next;
      if (old) tl.to(old.bar, { alpha: 0, duration: SM.swap, ease: ease.in, onComplete: () => {
        old.bar.visible = false;
        old.lamps.forEach((l) => lamps.delete(l));
      } }, 0);
      if (!next) return;
      root.addChildAt(next.bar, root.getChildIndex(x.node));
      next.bar.alpha = 0;
      next.bar.y = M.buttonRise;
      next.lamps.forEach((l) => lamps.add(l));
      tl.to(next.bar, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop }, SM.swap);
      for (const p of next.prices ?? []) p.play(tl, SM.swap + SM.strike.after);
    }

    /** the chests are gone (the server's time ran out, or a refusal): said, and the way on */
    function gone(): void {
      over = true;
      notice("alert", tk("trio.restGone"));
      disarm();
      dimTags(0);
      gsap.to(sum, { alpha: 0, duration: SM.sum.out, ease: ease.in });
      show(doneBar(lay, tk(shop.exit), () => finish()), gsap.timeline());
    }

    // ---- «Скидка сгорит!» while nothing is bought; after a purchase the cross just closes ----
    function ask(): void {
      if (closed || asking || dark) return;
      if (busy) return arm();
      if (over || opened.size) return finish();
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
        question.shut();
        gsap.to(sum, { alpha: 1, duration: SM.swap, ease: ease.out, overwrite: "auto" });
      });
      arm();
    }

    /** He gives it up: the number burns away, the lamps go out, the chests sink into the dark. A tap hurries it. */
    function burn(): void {
      if (!asking || closed) return;
      asking = false;
      dark = true;
      popOverlay("saleAsk");
      shop.leave();
      root.interactiveChildren = false;
      haptic("big");
      run(() => {
        question.shut();
        for (const s of sways) s.kill();
        const cold = [0, 0, 0], tl = gsap.timeline({ onComplete: () => finish(true) }), F = BN.flames, E = BN.embers, C = BN.chests, P = BN.lamps;
        tl.to(sum, { alpha: 1, duration: BN.at }, 0);
        tl.fromTo(sum, { heat: 0 }, { heat: 1, duration: F.inS, ease: ease.out }, BN.at);
        tl.fromTo(sum, { burnt: 0 }, { burnt: 1, duration: BN.s, ease: BN.ease }, BN.at);
        tl.add(() => void (sum.sparks = E.rate), BN.at);
        tl.to(sum, { heat: 0, duration: F.outS, ease: ease.in, overwrite: false }, BN.at + F.outAt);
        tl.add(() => void (sum.sparks = 0), BN.at + BN.s);
        tl.to([x.node, shown!.bar], { alpha: 0, duration: BN.tags, ease: ease.in }, 0);
        tags.forEach((g, i) => tl.to(g.node, { alpha: 0, duration: BN.tags, ease: ease.in }, C.at + i * C.step));
        if (peek) tl.to(peek.layer, { alpha: 0, duration: BN.tags }, 0);
        peek?.hideChests(tl, 0);
        tl.add(() => retitle(title, tk("sale.burnt"), gsap.timeline(), lay.rk), BN.word - M.retitle.at);
        tl.to(hall, { lit: 0, duration: P.s, ease: ease.in }, P.at);
        tl.to([rays, ...sign.shine, ...podium.shine], { alpha: 0, duration: P.s, ease: ease.in }, P.at);
        row.forEach((c, i) => {
          tl.to(cold, { [i]: 1, duration: C.s, ease: ease.out, onUpdate: () => void (c.rig.tint = mixTint(palette.white, palette[C.tint], cold[i])) }, C.at + i * C.step);
          tl.to(c.light, { alpha: 0, duration: C.s }, C.at + i * C.step);
          tl.to(c.slot, { y: `+=${C.sink}`, duration: C.s, ease: ease.in }, C.at + i * C.step);
        });
        tl.to(root, { alpha: 0, duration: BN.out.s, ease: ease.in }, BN.out.at);
      });
    }

    function close(): void {
      if (closed) return;
      closed = true;
      // closed before the chests were bought: they go back now, not when the server's half hour runs out
      if (!dark && !over) shop.leave();
      popOverlay("saleAsk");
      disarm();
      offFrame();
      stopFit();
      stopWaiting();
      probeHook("sale", null);
      x.flip.kill();
      killDeep(root, gsap);
      ctx.revert();
      dropPieces();
    }
    function finish(now = false): void {
      if (closed) return;
      const end = (): void => {
        close();
        // (what `close` puts back is not seen again)
        root.visible = false;
        resolve(shop.taken().length);
      };
      if (now) return end();
      if (dark) return;
      dark = true;
      root.interactiveChildren = false;
      run(() => gsap.to(root, { alpha: 0, duration: SM.leave, ease: ease.in, onComplete: end }));
    }
    void leave.then(() => {
      if (closed) return;
      close();
      resolve(null);
    });
  });
}
