// The chests of a «Скидка» sector: three ruby chests with videos at the won discount, here and now only. A tap on a
// chest shows its blurred piece over it (nothing is paid to look); the price under a chest buys that one (any, in any
// order: owner 2026-12-21, «"только это" это какое?»), «ЗАБРАТЬ ВСЕ 3» the three, and after one «ЗАБРАТЬ ЕЩЁ 2» the
// others at the same price. Each price shows the full one struck out and the discounted one landing. Too few tries: the shop
// of tries, and the purchase goes on once they are there. The cross (and Back) asks «Скидка сгорит — точно закрыть?»
// while nothing is bought; closed, the chests go back and the discount is gone (no timer: the server only keeps them half
// an hour for a page that never says). The bought videos go to the chat and never into a deck: they cannot be sold for
// keys. The server decides (services/games/sale.py) and its answer is what is shown, even a repeat's.
// Stage, column, buttons and moves: the newbie's trio (trioLayout.ts, trioParts.ts, moves.ts); the rest: saleParts.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { onFrame, setWaiting } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { haptic } from "../../core/telegram";
import { peekLook } from "../../design/parts/peek";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { Emitter } from "../../fx/particles";
import { openShop } from "../../screens/sheets";
import { ApiError, isUndecided, type Sale, type SaleAction } from "../../services/api";
import { chooseSale, recount, triesCome, triesToPay } from "../../services/game";
import { notice, noticeError } from "../../ui/notice";
import { Tip } from "../../ui/pixi/bubble";
import { pressable } from "../../ui/pixi/kit";
import type { LampButton } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker } from "../../ui/pixi/sticker";
import { killDeep, sayShort, tk } from "./common";
import { burstOpen, enter, fitsOpen, retitle, swayOf } from "./moves";
import { demoPeek, dropPieces } from "./peek";
import { askBar, buyBar, cross, priceTags, restBar, rubyChests, ungild, type Bar } from "./saleParts";
import { SwapPrice } from "./salePrice";
import type { SummaryResult } from "./summary";
import { trioLayout } from "./trioLayout";
import { chests as makeChests, exits as makeExits, stage } from "./trioParts";
import { TrioPeek } from "./trioPeek";

const L = trioLook.layout, M = trioLook.motion, O = M.open, PK = peekLook.trio, SM = saleLook.motion;
const ALL = [0, 1, 2];

/** `leave` resolves when the deck's Back is taken from under the screen: it closes, the chests go back (null). */
export function openSale(host: Container, sale: Sale, size: { w: number; h: number }, leave: Promise<void>): Promise<SummaryResult | null> {
  return new Promise((resolve) => {
    const W = size.w, H = size.h, cx = W / 2, count = sale.count ?? ALL.length;
    const ctx = gsap.context(() => undefined);
    const run = <T,>(fn: () => T): T => {
      let r!: T;
      ctx.add(() => void (r = fn()));
      return r;
    };
    const root = new Container({ label: "sale" }), fx = new Emitter();
    host.addChild(root, fx);
    const lay = trioLayout(W, H);

    // ---- the stage, the ribbon, the hint, the ruby chests with their prices, the buttons, the cross ----
    const { scenery, rays } = stage(lay, cx);
    const title = new Ribbon(tk("sale.title", { n: sale.percent }), L.ribbon.tone, lay.rk);
    title.scale.set(lay.rk);
    title.pivot.set(Ribbon.mid.x, Ribbon.mid.y);
    title.position.set(cx - (L.ribbon.w * lay.rk) / 2 + Ribbon.mid.x * lay.rk, lay.ribbonY + Ribbon.mid.y * lay.rk);
    const invite = tk(sale.peeks?.some(Boolean) || demoPeek() ? "sale.hint" : "sale.hintPrice");
    let said = invite;
    const hint = new Tip(said, W - 2 * L.side);
    const tell = (text: string) => void hint.set((said = text));
    hint.position.set(cx, lay.hintY);
    const row = makeChests(lay, (i) => void look(i), (c, fn, hit) => pressable(c, fn, { hit }));
    rubyChests(row);
    const peek = sale.peeks?.some(Boolean) || demoPeek() ? new TrioPeek(row, lay, sale) : null;
    const tags = priceTags(row, lay, sale.price, sale.unit, (i) => void act("one", i));
    // the bar a page opened again after a purchase shows: the others' or the way on, not «все 3»
    const was = sale.taken ?? [], first = was.length ? restBar(lay, sale.price, sale.unit, count - was.length, () => void act("rest"), finish) : null;
    const buy = buyBar(lay, sale.price, sale.unit, count, () => void act("all"));
    const start = first ?? buy;
    const x = run(() => cross(W, () => ask()));
    const lamps = new Set<LampButton>(start.lamps);
    root.addChild(scenery.back, rays, scenery.floor, row[0].slot, row[2].slot, row[1].slot, scenery.light);
    for (const g of tags) root.addChild(g.node);
    root.addChild(title, hint, start.bar, x.node);
    if (peek) root.addChild(peek.layer);
    hint.alpha = start.bar.alpha = x.node.alpha = 0;
    for (const g of tags) g.node.alpha = 0;

    const offFrame = onFrame((dt, now) => {
      const t = now / 1000;
      scenery.update(t);
      for (let i = 0; i < row.length; i++) row[i].rig.update(dt, now + i * M.idleLag * 1000);
      for (const l of lamps) l.update(t);
      title.update(t);
      peek?.update(t);
      fx.step(dt);
      rays.rotation += (dt / 1000 / L.rays.turn) * Math.PI * 2;
    });

    const sways: gsap.core.Tween[] = [];
    let entrance: gsap.core.Timeline | null = run(() => {
      const tl = enter({ scenery, rays, title, row, hint, bar: start.bar, rk: lay.rk, hintY: lay.hintY }, run, sways);
      tl.to(x.node, { alpha: 1, duration: time.medium3 }, SM.crossAt);
      // the prices come under their chests with the buttons; then one at a time, left to right, each steps forward, is
      // struck and turns into the discounted one, and last the total on the button
      const F = SM.focus, step = SwapPrice.lands + SM.beat;
      let at = M.at.buttons + SM.strike.after;
      tags.forEach((g, i) => {
        if (was.includes(i)) return;
        const { node } = g, k = node.scale.x, y = node.y;
        tl.to(node, { alpha: 1, duration: SM.tagIn, ease: ease.out }, M.at.buttons + i * SM.tagStep);
        tl.to(node.scale, { x: k * F.scale, y: k * F.scale, duration: F.inFor, ease: F.inEase }, at - F.inFor);
        tl.to(node, { y: y + F.lift, duration: F.inFor, ease: F.inEase }, at - F.inFor);
        g.price.play(tl, at);
        tl.to(node.scale, { x: k, y: k, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
        tl.to(node, { y, duration: F.outFor, ease: F.outEase }, at + SwapPrice.lands);
        at += step;
      });
      for (const p of start.prices ?? []) p.play(tl, at);
      // the chests bought before the page was opened again open as it comes in
      if (was.length) tl.add(() => land(sale), M.at.buttons);
      return tl;
    });
    /** a choice made while the entrance plays ends it where it was going */
    const settle = () => void (entrance?.progress(1).kill(), (entrance = null));

    // ---- the state: the server's last word, the open chests, the bar on the screen ----
    let state: Sale = { ...sale, taken: [], bought: 0 }, shown: Bar | null = start, result: Sticker | null = null;
    let busy = false, waiting = false, closed = false, asking = false, armed = false;
    const looked = new Set<number>(), opened = new Set<number>();
    // they only wait for a tap (loops and tweens), but for a chest that opens: it moves by its own clock
    const settled = (c: (typeof row)[number]): boolean => c.rig.settled;
    const stopWaiting = setWaiting(() => fx.count === 0 && row.every(settled));

    // Back asks as the cross does: the screen keeps its own entry on the overlays while it can ask
    const arm = () => void (armed || ((armed = true), pushOverlay("modal", "sale", () => ((armed = false), ask()))));
    const disarm = () => void (armed && ((armed = false), popOverlay("sale")));
    arm();

    probeHook("sale", () => ({
      state: state.state, bought: state.bought, taken: state.taken ?? [], asking, title: title.title.text, hint: said,
      chests: row.map((c) => c.slot.getGlobalPosition()),
      tags: tags.map((g) => ({ ...g.node.getGlobalPosition(), shown: g.node.visible && g.node.alpha > 0 })),
      buttons: shown ? shown.lamps.map((b) => ({ ...b.getGlobalPosition(), w: b.w, h: b.h, word: b.word.text })) : [],
      cross: x.node.getGlobalPosition(),
    }));

    /** a tap on a chest: its piece shows over it (the price under it buys it) */
    async function look(i: number): Promise<void> {
      if (closed || asking || busy || state.state === "done" || opened.has(i)) return;
      haptic("press");
      settle();
      if (!peek) return; // nothing to look at: the hint asks to choose a price
      if (looked.size === 0) quiet(); // the hint is done: the piece shows in its place
      if (looked.has(i)) return;
      looked.add(i);
      await peek.settled();
      if (!closed && !opened.has(i)) run(() => peek.crack(gsap.timeline(), i, 0));
    }

    /** the hint fades away (a chest looked at needs no «нажми»; the question brings it back) */
    function quiet(): void {
      run(() => gsap.to(hint, { alpha: 0, duration: SM.swap, ease: ease.in, overwrite: true }));
    }

    async function act(action: SaleAction, chest: number | null = null): Promise<void> {
      const ready = action === "one" ? state.state !== "done" && chest !== null && !opened.has(chest) : action === "rest" ? state.state === "rest" : state.state === "held";
      if (busy || waiting || closed || asking || !ready) return;
      busy = true;
      haptic("press");
      settle();
      let short = 0;
      try {
        const r = await chooseSale(action, chest, sale.unit);
        if (!closed) run(() => land(r));
      } catch (e) {
        if (e instanceof ApiError && e.code === "no_tries") {
          short = sale.unit * (action === "one" ? 1 : count - state.bought);
          await recount(short);
        } else {
          noticeError(e);
          // a refusal (the chests are gone): the way on. A failure of the server is none, nor another price: the discount stands, the
          // next tap asks again
          if (!isUndecided(e) && !(e instanceof ApiError && e.code === "price_changed") && !closed) run(() => over());
        }
      } finally {
        busy = false;
      }
      if (!short) return;
      // the shop of tries; the purchase goes on once they are there
      const had = triesToPay(), paid = await openShop({ need: short, from: "sale" });
      if (closed || (paid !== "stars" && paid !== "wallet")) return;
      // the paid tries are on their way: nothing else is bought meanwhile (the button is dim), the cross still works
      const pay = shown?.prices ? shown.lamps[shown.lamps.length - 1] : null;
      waiting = true;
      pay?.setOff(true);
      dimTags(SM.tagWait);
      const come = await triesCome(short);
      waiting = false;
      if (closed) return;
      pay?.setOff(false);
      dimTags(1);
      // fewer came than are missing, or none yet (the payment's own plate says it): the next tap asks again
      if (come) void act(action, chest);
      else sayShort(short, had);
    }

    /** the prices of the chests still closed: they answer nothing while they are dim */
    const dimTags = (alpha: number): void => tags.forEach((g, i) => void (opened.has(i) || run(() => gsap.to(g.node, { alpha, duration: SM.tagOut, overwrite: "auto" }))));

    /** the server's answer: the chests it sold open with their pieces (their prices go), the ribbon names it, the way on comes */
    function land(r: Sale): void {
      const before = state.bought;
      state = r;
      if (r.bought <= before) return void (r.state === "done" && over());
      const tl = gsap.timeline(), done = r.state === "done", left = count - r.bought;
      const fresh = (done ? ALL : (r.taken ?? [])).filter((i) => !opened.has(i));
      fresh.forEach((i) => opened.add(i));
      // the bar goes only when it changes: the others' bar of a page opened again stays as it came
      const same = !done && shown === first && before === 0;
      if (!same) show(null, tl);
      // the open heap rises into the hint's place (as on the newbie's chests): the hint goes
      tl.to(hint, { alpha: 0, duration: time.medium3, ease: ease.in }, 0);
      const name = tk(done && r.bought === count ? "trio.doneAll" : "trio.doneOne");
      if (title.title.text !== name) retitle(title, name, tl, lay.rk);
      peek?.hideChests(tl, 0, fresh);
      // three open heaps side by side keep inside the grid only drawn together first
      const together = fresh.length === count, k = Math.min(O.allK, (W - 2 * L.side) / (lay.rowW * O.openW));
      if (together) row.forEach((c, i) => tl.to(c.slot, { x: cx + (lay.at[i].x - cx) * k, duration: time.medium3, ease: ease.out }, 0));
      (together ? [1, 0, 2] : fresh).forEach((i, n) => {
        const c = row[i], at = n * O.each, burst = at + O.tense + O.lock;
        burstOpen(c, n, at, tl, together ? k : Math.min(O.grow, fitsOpen(c, c.slot.x, W)), fx, () => swayOf(sways, i)?.kill());
        tl.add(() => ungild(c), burst);
        tl.to(tags[i].node, { alpha: 0, duration: SM.tagOut, ease: ease.in, onComplete: () => void (tags[i].node.visible = false) }, at);
        peek?.ownShow(tl, i, burst + PK.ownAt, together ? PK.own / 2 : PK.own);
      });
      say(fresh.length > 1 ? tk("trio.toChatAll", { n: fresh.length }) : tk("trio.toChat"), tl, together ? M.resultAllAt : M.resultAt);
      const next = done ? makeExits(lay, false, finish, finish) : null;
      if (next) tl.add(() => show({ bar: next.ways, lamps: next.lamps }, gsap.timeline()), together ? M.exitAllAt : M.exitAt);
      else if (!same) tl.add(() => show(restBar(lay, r.price, r.unit, left, () => void act("rest"), finish), gsap.timeline()), M.exitAt);
      if (done) disarm();
    }

    /** the line of the outcome under the chests */
    function say(text: string, tl: gsap.core.Timeline, at: number): void {
      const res = result ?? new Sticker({ text, role: "hot", fit: W - 2 * L.side });
      if (!result) {
        res.position.set(cx, lay.resultY);
        res.alpha = 0;
        root.addChild(res);
        result = res;
      }
      tl.add(() => void (res.text = text), at);
      tl.fromTo(res, { alpha: 0, y: lay.resultY + M.hintRise }, { alpha: 1, y: lay.resultY, duration: time.long1, ease: ease.pop, immediateRender: false }, at);
    }

    /** the bar on the screen goes, `next` (if any) rises in its place */
    function show(next: Bar | null, tl: gsap.core.Timeline): void {
      const old = shown;
      shown = next;
      if (old) tl.to(old.bar, { alpha: 0, duration: SM.swap, ease: ease.in, onComplete: () => void (old.bar.visible = false) }, 0);
      if (!next) return;
      if (!next.bar.parent) root.addChildAt(next.bar, root.getChildIndex(x.node));
      // hidden from this frame until it rises: a new bar is made opaque, and a bar fading out (a quick «Остаться») must
      // not be hidden by the end of that fade
      gsap.killTweensOf(next.bar);
      next.bar.alpha = 0;
      next.bar.y = M.buttonRise;
      next.bar.visible = true;
      next.lamps.forEach((l) => lamps.add(l));
      tl.to(next.bar, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop }, SM.swap);
      for (const p of next.prices ?? []) p.play(tl, SM.swap + SM.strike.after);
    }

    /** the chests are gone (the server's time ran out, or a refusal): said, and the way on */
    function over(): void {
      state = { ...state, state: "done" };
      notice("alert", tk("trio.restGone"));
      disarm();
      quiet();
      dimTags(0);
      const ways = makeExits(lay, false, finish, finish);
      show({ bar: ways.ways, lamps: ways.lamps }, gsap.timeline());
    }

    // ---- «Скидка сгорит — точно закрыть?» while nothing is bought; after a purchase the cross just closes ----
    let question: Bar | null = null;
    function ask(): void {
      if (closed || asking) return;
      if (busy) return arm();
      if (state.state !== "held") return finish();
      settle();
      asking = true;
      haptic("press");
      tell(tk("sale.ask"));
      // the question takes the hint's place, over the pieces: they step back while it is asked
      run(() => gsap.to(hint, { alpha: 1, duration: SM.swap, ease: ease.out, overwrite: true }));
      if (peek) run(() => gsap.to(peek.layer, { alpha: 0, duration: SM.swap, ease: ease.in, overwrite: true }));
      const q = (question ??= askBar(lay, stay, finish));
      run(() => show(q, gsap.timeline()));
      pushOverlay("modal", "saleAsk", stay);
    }
    function stay(): void {
      if (!asking || closed) return;
      asking = false;
      popOverlay("saleAsk");
      tell(invite);
      if (looked.size) quiet();
      if (peek) run(() => gsap.to(peek.layer, { alpha: 1, duration: SM.swap, ease: ease.out, overwrite: true }));
      run(() => show(buy, gsap.timeline()));
      arm();
    }

    function close(): void {
      if (closed) return;
      closed = true;
      // closed before the chests were bought: they go back now, not when the server's half hour runs out
      if (state.state !== "done") void chooseSale("skip", null).catch(() => undefined);
      popOverlay("saleAsk");
      disarm();
      offFrame();
      stopWaiting();
      probeHook("sale", null);
      x.flip.kill();
      killDeep(root, gsap);
      ctx.revert();
      dropPieces();
    }
    function finish(): void {
      if (closed) return;
      const p = root.toGlobal({ x: cx, y: lay.at[1].y });
      close();
      resolve({ kept: state.bought, sold: 0, keys: 0, room: false, from: { x: p.x, y: p.y } });
    }
    void leave.then(() => {
      if (closed) return;
      close();
      resolve(null);
    });
  });
}
