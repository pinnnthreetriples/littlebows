// The chests of a «Скидка» sector: three ruby chests with videos at the won discount, here and now only. A tap on a
// chest picks it and shows its blurred piece over it (nothing is paid to look); «ЗАБРАТЬ ВСЕ 3» buys the three,
// «ТОЛЬКО ЭТО» the picked one, and after it «ЗАБРАТЬ ЕЩЁ 2» the other two at the same price. Too few stars: the top-up
// sheet, and the purchase goes on once the stars are there. The cross (and Back) asks «Скидка сгорит — точно закрыть?»
// while nothing is bought; closed, the chests go back and the discount is gone (no timer: the server only keeps them half
// an hour for a page that never says). The bought videos go to the chat and never into a deck: they cannot be sold for
// keys. The server decides (services/games/sale.py) and its answer is what is shown, even a repeat's.
// Stage, column, buttons and moves: the newbie's trio (trioLayout.ts, trioParts.ts, moves.ts); the rest: saleParts.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { onFrame } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { haptic } from "../../core/telegram";
import { peekLook } from "../../design/parts/peek";
import { saleLook } from "../../design/parts/sale";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { Emitter } from "../../fx/particles";
import { openTopup } from "../../screens/sheets";
import { ApiError, isRetryable, wording, type Sale, type SaleAction } from "../../services/api";
import { shortOpened } from "../../services/events";
import { chooseSale, getWallet } from "../../services/game";
import { toast } from "../../ui/dom/toast";
import { Tip } from "../../ui/pixi/bubble";
import { pressable } from "../../ui/pixi/kit";
import type { LampButton } from "../../ui/pixi/lampButton";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker } from "../../ui/pixi/sticker";
import { killDeep, tk } from "./common";
import { burstOpen, enter, fitsOpen, retitle, swayOf } from "./moves";
import { demoPeek, dropPieces } from "./peek";
import { askBar, buyBar, cross, restBar, rubyChests, ungild, type Bar } from "./saleParts";
import type { SummaryResult } from "./summary";
import { trioLayout } from "./trioLayout";
import { chests as makeChests, exits as makeExits, stage } from "./trioParts";
import { TrioPeek } from "./trioPeek";

const L = trioLook.layout, M = trioLook.motion, O = M.open, PK = peekLook.trio, S = saleLook.layout, SM = saleLook.motion;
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

    // ---- the stage, the ribbon, the hint, the ruby chests, the buttons (the struck price in their pockets), the cross ----
    const { scenery, rays } = stage(lay, cx);
    const title = new Ribbon(tk("sale.title", { n: sale.percent }), L.ribbon.tone, lay.rk);
    title.scale.set(lay.rk);
    title.pivot.set(Ribbon.mid.x, Ribbon.mid.y);
    title.position.set(cx - (L.ribbon.w * lay.rk) / 2 + Ribbon.mid.x * lay.rk, lay.ribbonY + Ribbon.mid.y * lay.rk);
    let said = tk("sale.hint");
    const hint = new Tip(said, W - 2 * L.side);
    const tell = (text: string) => void hint.set((said = text));
    hint.position.set(cx, lay.hintY);
    const row = makeChests(lay, (i) => void look(i), (c, fn, hit) => pressable(c, fn, { hit }));
    rubyChests(row);
    const peek = sale.peeks?.some(Boolean) || demoPeek() ? new TrioPeek(row, lay, sale) : null;
    const buy = buyBar(lay, sale.price, sale.unit, count, () => void act("all"), () => void act("one"));
    buy.one.visible = false;
    const x = run(() => cross(W, () => ask()));
    const lamps = new Set<LampButton>(buy.lamps);
    root.addChild(scenery.back, rays, scenery.floor, row[0].slot, row[2].slot, row[1].slot, scenery.light, title, hint, buy.bar, x.node);
    if (peek) root.addChild(peek.layer);
    hint.alpha = buy.bar.alpha = x.node.alpha = 0;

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
      const tl = enter({ scenery, rays, title, row, hint, bar: buy.bar, rk: lay.rk, hintY: lay.hintY }, run, sways);
      tl.to(x.node, { alpha: 1, duration: time.medium3 }, SM.crossAt);
      for (const p of buy.prices ?? []) p.play(tl, M.at.buttons + SM.strike.after);
      return tl;
    });
    /** a choice made while the entrance plays ends it where it was going */
    const settle = () => void (entrance?.progress(1).kill(), (entrance = null));

    // ---- the state: the server's last word, the picked chest, the open ones, the bar on the screen ----
    let state = sale, picked: number | null = null, shown: Bar | null = buy, result: Sticker | null = null;
    let busy = false, closed = false, asking = false, armed = false;
    const looked = new Set<number>(), opened = new Set<number>();

    // Back asks as the cross does: the screen keeps its own entry on the overlays while it can ask
    const arm = () => void (armed || ((armed = true), pushOverlay("modal", "sale", () => ((armed = false), ask()))));
    const disarm = () => void (armed && ((armed = false), popOverlay("sale")));
    arm();

    probeHook("sale", () => ({
      state: state.state, bought: state.bought, picked, asking, title: title.title.text, hint: said,
      chests: row.map((c) => c.slot.getGlobalPosition()),
      buttons: shown ? shown.lamps.map((b) => ({ ...b.getGlobalPosition(), w: b.w, h: b.h, word: b.word.text })) : [],
      cross: x.node.getGlobalPosition(),
    }));

    /** a tap on a chest: while nothing is bought it is the one «ТОЛЬКО ЭТО» buys; its piece shows over it */
    async function look(i: number): Promise<void> {
      if (closed || asking || busy || state.state === "done" || opened.has(i)) return;
      haptic("press");
      if (state.state === "held") pick(i);
      if (!peek || looked.has(i)) return;
      looked.add(i);
      await peek.settled();
      if (!closed && !opened.has(i)) run(() => peek.crack(gsap.timeline(), i, 0));
    }

    /** the hint fades away (a picked chest needs no «нажми»; the question brings it back) */
    function quiet(): void {
      run(() => gsap.to(hint, { alpha: 0, duration: SM.swap, ease: ease.in, overwrite: true }));
    }

    function pick(i: number): void {
      settle();
      picked = i;
      row.forEach((c, j) => run(() => gsap.to(c.slot.scale, { x: j === i ? S.pick : S.rest, y: j === i ? S.pick : S.rest, duration: SM.pick, ease: ease.out, overwrite: true })));
      if (buy.one.visible) return;
      buy.one.visible = true;
      quiet(); // the hint is done: the piece of the picked chest shows in its place
      run(() => {
        const tl = gsap.timeline();
        tl.fromTo(buy.one, { alpha: 0 }, { alpha: 1, duration: SM.swap, ease: ease.out }, 0);
        buy.onePrice.play(tl, SM.swap);
        return tl;
      });
    }

    async function act(action: SaleAction): Promise<void> {
      const ready = action === "rest" ? state.state === "rest" : state.state === "held" && (action !== "one" || picked !== null);
      if (busy || closed || asking || !ready) return;
      busy = true;
      haptic("press");
      let short = 0;
      try {
        const r = await chooseSale(action, action === "one" ? picked : null);
        if (!closed) run(() => land(r));
      } catch (e) {
        if (e instanceof ApiError && e.code === "no_stars") short = sale.unit * (action === "one" ? 1 : count - state.bought);
        else {
          toast(wording(e));
          // a refusal (the chests are gone): the way on
          if (!isRetryable(e) && !closed) run(() => over());
        }
      } finally {
        busy = false;
      }
      if (!short) return;
      // at the top: the top-up sheet rises from the bottom right after it; the purchase goes on once the stars are there
      const n = Math.max(1, short - getWallet().stars);
      shortOpened("stars", n);
      toast(tk("trio.needStars", { n }), "top");
      await openTopup();
      if (!closed && getWallet().stars >= short) void act(action);
    }

    /** the server's answer: the chests it sold open with their pieces, the ribbon names it, the way on comes */
    function land(r: Sale): void {
      const before = state.bought;
      state = r;
      if (r.bought <= before) return void (r.state === "done" && over());
      settle();
      const tl = gsap.timeline(), done = r.state === "done";
      const fresh = done ? ALL.filter((i) => !opened.has(i)) : [r.chest ?? picked ?? 1];
      fresh.forEach((i) => opened.add(i));
      show(null, tl);
      // the open heap rises into the hint's place (as on the newbie's chests): the hint goes
      tl.to(hint, { alpha: 0, duration: time.medium3, ease: ease.in }, 0);
      retitle(title, tk(done && r.bought > 1 ? "trio.doneAll" : "trio.doneOne"), tl, lay.rk);
      peek?.hideChests(tl, 0, fresh);
      // three open heaps side by side keep inside the grid only drawn together first
      const together = fresh.length === count, k = Math.min(O.allK, (W - 2 * L.side) / (lay.rowW * O.openW));
      if (together) row.forEach((c, i) => tl.to(c.slot, { x: cx + (lay.at[i].x - cx) * k, duration: time.medium3, ease: ease.out }, 0));
      (together ? [1, 0, 2] : fresh).forEach((i, n) => {
        const c = row[i], at = n * O.each, burst = at + O.tense + O.lock;
        burstOpen(c, at, tl, together ? k : Math.min(O.grow, fitsOpen(c, c.slot.x, W)), fx, () => swayOf(sways, i)?.kill());
        tl.add(() => ungild(c), burst);
        peek?.ownShow(tl, i, burst + PK.ownAt, together ? PK.own / 2 : PK.own);
      });
      say(tk(done && r.bought > 1 ? "trio.toChatAll" : "trio.toChat"), tl, together ? M.resultAllAt : M.resultAt);
      const next = done ? makeExits(lay, false, finish, finish) : null;
      if (next) tl.add(() => show({ bar: next.ways, lamps: next.lamps }, gsap.timeline()), together ? M.exitAllAt : M.exitAt);
      else tl.add(() => show(restBar(lay, r.price, r.unit, count - r.bought, () => void act("rest"), finish), gsap.timeline()), M.exitAt);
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
      toast(tk("trio.restGone"));
      disarm();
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
      tell(tk("sale.hint"));
      if (picked !== null) quiet();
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
