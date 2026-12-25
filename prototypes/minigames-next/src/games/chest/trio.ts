// The newbie's three chests («ВЫБЕРИ СУНДУК»): the scenario's video comes as three closed chests on the deck's stage,
// standing on its podium and swaying one after another. A tap on a chest opens it (the chest's own opening: it frets,
// the lock flies, it bursts) and its video is the player's for free; the two others fade. «ОТКРЫТЬ ВСЕ» opens the three
// for tries (too few: the shop of tries, and the purchase goes on once they arrive); «ПРОДАТЬ» gives a key
// instead of the video, and the way on leads into the secret room. The ribbon then names the outcome. The page never
// knows which video a chest holds: the server decides (services/games/chests.py) and the answer is what is shown, even
// when it is an earlier choice than the tap (a repeat). Places: trioLayout.ts; pieces: trioParts.ts; look: parts/trio.ts.
import gsap from "gsap";
import { Container } from "pixi.js";
import { onFrame, setWaiting } from "../../core/loop";
import { probeHook } from "../../core/probe";
import { cue } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { Emitter } from "../../fx/particles";
import { openShop } from "../../screens/sheets";
import { ApiError, isUndecided, type ChestChoice, type Chests } from "../../services/api";
import { chooseChests, onWallet, recount, triesCome, triesToPay } from "../../services/game";
import { notice, noticeError } from "../../ui/notice";
import { Tip } from "../../ui/pixi/bubble";
import { pressable } from "../../ui/pixi/kit";
import type { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker } from "../../ui/pixi/sticker";
import { killDeep, sayShort, spray, tk, type Env } from "./common";
import { burstOpen, enter, fitsOpen, retitle as retitleRibbon, swayOf } from "./moves";
import type { SummaryResult } from "./summary";
import { trioLayout } from "./trioLayout";
import { bigKey, buttons, chests as makeChests, exits as makeExits, offer as makeOffer, stage, type Chest } from "./trioParts";
import { demoPeek, dropPieces } from "./peek";
import { TrioPeek } from "./trioPeek";
import { peekLook } from "../../design/parts/peek";

const L = trioLook.layout, M = trioLook.motion, O = M.open, PK = peekLook.trio;
type Action = "one" | "all" | "sell";
const TITLE: Record<string, string> = { one: "trio.doneOne", late: "trio.doneOne", all: "trio.doneAll", sell: "trio.doneKey" };
const RESULT: Record<string, string> = { one: "trio.toChat", late: "trio.toChat", all: "trio.toChatAll", sell: "trio.sold" };

/** `leave` resolves when the player goes Back: before the choice is answered the screen closes and the chests wait on the
 *  server (null). */
export function openTrio(host: Container, info: Chests, size: { w: number; h: number }, leave: Promise<void>): Promise<SummaryResult | null> {
  return new Promise((resolve) => {
    const W = size.w, H = size.h, cx = W / 2;
    const ctx = gsap.context(() => undefined);
    const run = <T,>(fn: () => T): T => {
      let r!: T;
      ctx.add(() => void (r = fn()));
      return r;
    };
    const root = new Container({ label: "trio" }), fx = new Emitter();
    const env: Env = { w: W, h: H, cx, world: root, ui: root, fx, run, ctx };
    host.addChild(root, fx);
    const lay = trioLayout(W, H);

    // ---- the stage, the ribbon, the bubble, the chests on the podium, the buttons ----
    const { scenery, rays } = stage(lay, cx);
    const title = new Ribbon(tk("trio.title"), L.ribbon.tone, lay.rk);
    title.scale.set(lay.rk);
    // held by the title's middle: its entrance and the pop when it names the outcome grow it in place, not to the right
    title.pivot.set(Ribbon.mid.x, Ribbon.mid.y);
    title.position.set(cx - (L.ribbon.w * lay.rk) / 2 + Ribbon.mid.x * lay.rk, lay.ribbonY + Ribbon.mid.y * lay.rk);
    const hint = new Tip(tk("trio.hint"), W - 2 * L.side);
    hint.position.set(cx, lay.hintY);
    const row = makeChests(lay, (i) => void act("one", i), (c, fn, hit) => pressable(c, fn, { hit }));
    // the blurred preview (trioPeek.ts): only when the server sent a piece for some chest
    const peek = info.peeks?.some(Boolean) || demoPeek() ? new TrioPeek(row, lay, info) : null;
    const btn = buttons(lay, info.price, () => void act("sell", null), () => void act("all", null));
    const lamps: LampButton[] = [...btn.lamps];
    // the middle chest stands in front of the side ones
    // the beams fall on the chests, behind the ribbon and the bubble: they never touch their words (owner 2026-12-17)
    root.addChild(scenery.back, rays, scenery.floor, row[0].slot, row[2].slot, row[1].slot, scenery.light, title, hint, btn.bar);
    if (peek) root.addChild(peek.layer);
    hint.alpha = btn.bar.alpha = 0;
    const ticks: ((t: number) => void)[] = [];

    const offFrame = onFrame((dt, now) => {
      const t = now / 1000;
      scenery.update(t);
      row.forEach((c, i) => c.rig.update(dt, now + i * M.idleLag * 1000));
      lamps.forEach((l) => l.update(t));
      title.update(t);
      ticks.forEach((f) => f(t));
      peek?.update(t);
      fx.step(dt);
      rays.rotation += (dt / 1000 / L.rays.turn) * Math.PI * 2;
    });

    // ---- the entrance ----
    const sways: gsap.core.Tween[] = [];
    let entrance: gsap.core.Timeline | null = null;
    run(() => void (entrance = enter({ scenery, rays, title, row, hint, bar: btn.bar, rk: lay.rk, hintY: lay.hintY }, run, sways)));

    // ---- the choice ----
    let busy = false, decided = false, wantAll = false, coming = false, last: ChestChoice | null = null;
    // until the choice is made the chests only wait (loops and tweens; an opening chest moves by its own clock)
    const stopWaiting = setWaiting(() => !decided && fx.count === 0);
    const offWallet = onWallet(() => {
      // the bought tries arrived while «open all» waited for them: the purchase goes on
      if (wantAll && !decided && triesToPay() >= info.price) void act("all", null);
    });
    probeHook("trio", () => {
      const box = (c: Container) => {
        const b = c.getBounds();
        return { x: b.x, y: b.y, w: b.width, h: b.height };
      };
      // the drawn chest (its open heap once open), not the rig's bounds: those take in its glints
      const drawn = (c: Chest) => {
        const k = c.slot.scale.x, w = c.size * L.chest.wK * (c.rig.s.open ? O.openW : 1) * k, p = c.slot.getGlobalPosition();
        return { x: p.x - w / 2, y: p.y - c.size * L.chest.topK * k, w, h: c.size * (L.chest.topK + L.chest.baseK) * k };
      };
      const at = (c: Container) => c.getGlobalPosition();
      return { chests: row.map((c) => c.slot.getGlobalPosition()), buttons: { sell: { ...at(btn.sell), w: btn.sell.w, h: btn.sell.h }, all: { ...at(btn.all), w: btn.all.w, h: btn.all.h } }, boxes: row.map(drawn), hint: box(hint), outcome: last?.outcome ?? null, title: title.title.text, ribbon: box(title), word: box(title.title) };
    });

    async function act(action: Action, chest: number | null): Promise<void> {
      if (busy || decided || closed || (coming && action === "all")) return;
      busy = true;
      let mine = true;
      haptic("press");
      try {
        // the pieces are waited for while the server answers (at most a moment more): without them the chest would open
        // with no preview and no «ЗАБРАТЬ ВСЕ»
        const [r] = await Promise.all([chooseChests(action, chest, action === "all" ? info.price : undefined), peek?.settled()]);
        // gone Back before the answer: the choice stands on the server, there is nothing left to show it on
        if (closed) return;
        last = r;
        decided = true;
        run(() => reveal(r));
      } catch (e) {
        if (closed) return;
        if (e instanceof ApiError && e.code === "no_tries") {
          await recount(info.price);
          if (closed) return;
          // from here `busy` is the next choice's: this one does not let it go below
          wantAll = busy = mine = false;
          const had = triesToPay(), paid = await openShop({ need: info.price });
          if (closed) return;
          if (paid === "stars" || paid === "wallet") {
            // the paid tries are on their way: «ОТКРЫТЬ ВСЕ» waits with them (dim, no second payment), the rest can be chosen
            coming = true;
            btn.all.setOff(true);
            await triesCome(info.price);
            coming = false;
            if (closed) return;
            btn.all.setOff(false);
            sayShort(info.price, had);
          }
          wantAll = paid !== null;
          if (wantAll && triesToPay() >= info.price) void act("all", null);
          return;
        }
        noticeError(e);
        // a refusal of the server (the time to choose ran out: the first video went to the chat) ends the screen; a failure of it does
        // not, nor another price: the chests still wait
        if (!isUndecided(e) && !(e instanceof ApiError && e.code === "price_changed")) {
          decided = true;
          run(() => exits(false));
        }
      } finally {
        if (mine) busy = false;
      }
    }

    const fits = (c: Chest, x: number) => fitsOpen(c, x, W);
    const open = (i: number, nth: number, tl: gsap.core.Timeline, grow: number): void =>
      burstOpen(row[i], nth, nth * O.each, tl, grow, fx, () => swayOf(sways, i)?.kill());

    function dim(i: number, tl: gsap.core.Timeline, sink = 0): void {
      const c = row[i];
      tl.add(() => void swayOf(sways, i)?.kill(), 0);
      tl.to(c.slot, { alpha: O.dim, y: c.slot.y + sink, duration: O.fade }, 0);
      tl.to(c.slot.scale, { x: O.shrink, y: O.shrink, duration: O.fade, ease: ease.out }, 0);
    }

    const retitle = (text: string, tl: gsap.core.Timeline): void => retitleRibbon(title, text, tl, lay.rk);

    function reveal(r: ChestChoice): void {
      const tl = gsap.timeline(), all = r.outcome === "all", sold = r.outcome === "sell";
      // a choice made while the entrance still plays: the entrance ends where it was going (every part at its place) and is
      // gone, or it goes on raising the hint and the buttons that this reveal fades (they stayed over the outcome); what was
      // not yet shown stays unseen and fades from there
      const seen = { hint: hint.alpha, bar: btn.bar.alpha };
      entrance?.progress(1).kill();
      entrance = null;
      hint.alpha = seen.hint;
      btn.bar.alpha = seen.bar;
      tl.to([btn.bar, hint], { alpha: 0, duration: time.medium3, ease: ease.in }, 0);
      retitle(tk(TITLE[r.outcome] ?? "trio.doneOne"), tl);
      peek?.hideChests(tl, 0);
      // the burst of a chest opened at `at` (its own piece plays over it from then)
      const burst = (at: number) => at + O.tense + O.lock + PK.ownAt;
      // the two others crack open with their pieces and are offered while the server keeps them (none has a piece: as
      // before, and they go back to the archive at once)
      const crack = r.outcome === "one" && r.rest === "held" && row.some((_, i) => i !== (r.chest ?? 0) && peek?.has(i));
      if (r.rest === "held" && !crack) void chooseChests("skip", null).catch(() => undefined);
      if (all) {
        // drawn together first: three open heaps side by side keep inside the grid
        const k = Math.min(O.allK, (W - 2 * L.side) / (lay.rowW * O.openW));
        row.forEach((c, i) => tl.to(c.slot, { x: cx + (lay.at[i].x - cx) * k, duration: time.medium3, ease: ease.out }, 0));
        [1, 0, 2].forEach((i, n) => open(i, n, tl, k));
        [1, 0, 2].forEach((i, n) => peek?.ownShow(tl, i, burst(n * O.each), PK.own / 2));
      } else if (sold) {
        row.forEach((_, i) => dim(i, tl, M.sell.sink));
        keyPop(tl);
      } else {
        const chosen = r.chest ?? 0;
        row.forEach((c, i) => (i === chosen ? open(i, 0, tl, Math.min(O.grow, fits(c, c.slot.x))) : crack ? undefined : dim(i, tl)));
        const gone = peek ? Math.max(burst(0), peek.ownShow(tl, chosen, burst(0)) - PK.crackLap) : 0;
        if (crack) {
          row.forEach((_, i) => i !== chosen && peek?.crack(tl, i, gone + [0, 1, 2].filter((j) => j !== chosen).indexOf(i) * PK.lag));
          tl.add(() => run(() => offerRest(chosen)), gone + PK.fret + PK.offerAt);
        }
      }
      const res = new Sticker({ text: tk(RESULT[r.outcome] ?? "trio.toChat", { n: row.length }), role: "hot", fit: W - 2 * L.side });
      res.position.set(cx, lay.resultY);
      res.alpha = 0;
      root.addChild(res);
      tl.fromTo(res, { alpha: 0, y: lay.resultY + M.hintRise }, { alpha: 1, y: lay.resultY, duration: time.long1, ease: ease.pop, immediateRender: false }, all ? M.resultAllAt : M.resultAt);
      result = res;
      if (!crack) tl.add(() => run(() => exits(sold)), all ? M.exitAllAt : M.exitAt);
    }

    // ---- «ЗАБРАТЬ ВСЕ»: the two others, after the free one, for the price of «ОТКРЫТЬ ВСЕ» (chest_rest.py) ----
    let result: Sticker | null = null, offered: ReturnType<typeof makeOffer> | null = null, rest: number[] = [];
    // the offer's answer: "held" while it stands, "taken" once bought, "gone" once declined
    let restState: string | null = null;
    function offerRest(chosen: number): void {
      rest = [0, 1, 2].filter((i) => i !== chosen);
      restState = "held";
      // no line under the chests while the offer stands (owner 2026-12-19: «Ещё 2 видео ждут» removed)
      if (result) gsap.to(result, { alpha: 0, duration: time.medium1, overwrite: true });
      offered = makeOffer(lay, info.price, () => void takeRest(), () => {
        skipRest();
        finish(false);
      });
      root.addChild(offered.bar);
      lamps.push(...offered.lamps);
      gsap.fromTo(offered.bar, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop });
    }
    let taking = false;
    async function takeRest(): Promise<void> {
      if (taking || closed) return;
      taking = true;
      haptic("press");
      try {
        const r = await chooseChests("rest", null, info.price);
        if (closed) return;
        restState = r.rest ?? "gone";
        if (restState === "taken") run(() => takeShow());
        else run(() => restGone());
      } catch (e) {
        if (closed) return;
        if (e instanceof ApiError && e.code === "no_tries") {
          await recount(info.price);
          if (closed) return;
          const had = triesToPay(), paid = await openShop({ need: info.price });
          if (closed) return;
          if (paid !== "stars" && paid !== "wallet") return void (taking = false);
          // the paid tries are on their way: a second tap waits with them (the button is dim)
          const pay = offered?.all;
          pay?.setOff(true);
          const come = await triesCome(info.price);
          taking = false;
          if (closed) return;
          pay?.setOff(false);
          if (come) void takeRest();
          else sayShort(info.price, had);
          return;
        }
        taking = false;
        noticeError(e);
      }
    }
    function takeShow(): void {
      const tl = gsap.timeline();
      if (offered) tl.to(offered.bar, { alpha: 0, duration: time.medium3, ease: ease.in }, 0);
      peek?.hideChests(tl, 0, rest);
      retitle(tk("trio.doneAll"), tl);
      rest.forEach((i, n) => {
        open(i, n * O.each, tl, Math.min(O.grow, fits(row[i], row[i].slot.x)));
        peek?.ownShow(tl, i, n * O.each + O.tense + O.lock + PK.ownAt, PK.own / 2);
      });
      if (result) {
        tl.add(() => void (result!.text = tk("trio.toChatAll", { n: row.length })), M.resultAt);
        tl.to(result, { alpha: 1, duration: time.long1, ease: ease.pop }, M.resultAt);
      }
      tl.add(() => run(() => exits(false)), M.exitAllAt);
    }

    /** the offer stood too long (the server gave the two back): said, and the way on */
    function restGone(): void {
      notice("alert", tk("trio.restGone"));
      if (offered) gsap.to(offered.bar, { alpha: 0, duration: time.medium3, ease: ease.in, onComplete: () => void (offered!.bar.visible = false) });
      exits(false);
    }
    /** the player went on without them: they go back to the archive now, not when the offer's time runs out */
    function skipRest(): void {
      if (restState !== "held") return;
      restState = "gone";
      void chooseChests("skip", null).catch(() => undefined);
    }

    function keyPop(tl: gsap.core.Timeline): void {
      const { key, plus, tick } = bigKey(lay, cx);
      key.alpha = plus.alpha = 0;
      root.addChild(key, plus);
      ticks.push(tick);
      tl.fromTo(key.scale, { x: M.sell.keyFrom, y: M.sell.keyFrom }, { ...M.unit, duration: time.long2, ease: ease.popStrong }, O.fade);
      tl.to(key, { alpha: 1, duration: time.medium1 }, O.fade);
      cue(tl, "take", O.fade + time.medium3);
      tl.add(() => run(() => {
        plus.alpha = 1;
        slam(plus);
        haptic("land");
        spray(env, M.sell.stars, "fx_star", key.x, key.y);
      }), O.fade + time.medium3);
    }

    /** the way on: back to the wheel; after a sale also into the room (green) */
    function exits(sold: boolean): void {
      const { ways, lamps: more } = makeExits(lay, sold, () => finish(false), () => finish(true));
      root.addChild(ways);
      lamps.push(...more);
      gsap.fromTo(ways, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop });
    }

    let closed = false;
    function close(): void {
      if (closed) return;
      closed = true;
      offFrame();
      stopWaiting();
      offWallet();
      probeHook("trio", null);
      skipRest();
      killDeep(root, gsap);
      ctx.revert();
      dropPieces();
    }
    function finish(room: boolean): void {
      if (closed) return;
      const all = last?.outcome === "all" || restState === "taken";
      const keys = last?.outcome === "sell" ? 1 : 0, kept = all ? info.count : last?.outcome === "sell" ? 0 : 1;
      const p = root.toGlobal({ x: cx, y: lay.at[1].y });
      close();
      resolve({ kept, sold: keys, keys, room, from: { x: p.x, y: p.y } });
    }
    void leave.then(() => {
      if (closed) return;
      // the choice is answered: Back ends the screen as its own button does, the chests are not «left undecided»
      if (decided) return finish(false);
      close();
      resolve(null);
    });
  });
}
