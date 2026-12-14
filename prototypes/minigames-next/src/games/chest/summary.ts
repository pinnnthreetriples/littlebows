// The deck's end (old deck-end.js summary): the two piles fly to the middle and grow, big counters slam, the choice is
// sent to the server (choose), then the key(s) are awarded and one button leaves. If the server cannot be reached the
// piles stay and a retry button appears. Timings are seconds from the last card landing (old numbers).
import gsap from "gsap";
import { Container } from "pixi.js";
import { has } from "../../core/assets";
import { haptic } from "../../core/telegram";
import { ease, time } from "../../design/tokens";
import { summaryLook } from "../../design/parts/summary";
import { D2R } from "../../fx/curves";
import { choose } from "../../services/game";
import { capsule } from "../../ui/pixi/frames";
import { label, pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Sticker } from "../../ui/pixi/sticker";
import { spray, tk, type Env } from "./common";
import type { Deck } from "./deck";

const M = summaryLook.motion, L = summaryLook.layout, A = M.at, U = M.unit;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** room: the player chose «В КОМНАТУ» (old deck-end.js: two ways on once a video was sold) */
export interface SummaryResult { kept: number; sold: number; keys: number; room?: boolean; from?: { x: number; y: number } }
interface Backdrop { veil: { alpha: number }; kray: { alpha: number } }

export function summary(env: Env, deck: Deck, back: Backdrop, onFrame: (fn: (t: number) => void) => void): Promise<SummaryResult> {
  return new Promise((resolve) => {
    const g = deck.geo, { cx, a0 } = g, nSold = deck.sold.length, nKept = deck.kept.length;
    const LB = env.h - (nSold ? L.bottomSold : L.bottomNone) - L.bottomPad, m = nSold ? a0 + L.topSold : L.topNone;
    const SS = clamp((LB - m - L.scale.head) / L.scale.div, L.scale.min, L.scale.max), sc = (SS * L.scale.face) / L.scale.cardW;
    const Y = Math.max(m + L.y.name * SS + L.y.top, Math.min(g.foc.y - L.y.focUp, LB - L.y.bottom - L.y.name * SS)), GX = Math.min(L.gx.max, env.w * L.gx.k);
    const T = { s: { x: cx - GX, y: Y }, g: { x: cx + GX, y: Y } };
    const root = new Container({ label: "summary" });
    env.ui.addChild(root);
    const lamps: LampButton[] = [];
    onFrame((t) => lamps.forEach((l) => l.update(t)));
    const tl = gsap.timeline();

    // the old controls leave, the light behind the cards fades, the room darkens
    tl.to(deck.buttons, { y: M.controlsLeave.dy, alpha: 0, duration: time.medium2, ease: ease.in }, 0);
    tl.to(back.kray, { alpha: 0, duration: time.medium3 }, 0);
    tl.to(back.veil, { alpha: M.veilAlpha, duration: time.long1 }, 0);
    tl.to(deck.pui.children.filter((c) => c.label === "sticker"), { alpha: 0, duration: time.medium1 }, 0);
    const title = new Sticker({ text: tk("deck.summary"), style: "gold", tone: { size: L.title.size, sw: L.title.sw, depth: L.title.depth }, fit: L.title.fit, letters: true, hot: true });
    title.position.set(cx, Y - L.y.name * SS - L.y.top + L.title.dy);
    title.alpha = 0;
    root.addChild(title);
    tl.fromTo(title, { y: title.y + M.titleRise, alpha: 0 }, { y: title.y, alpha: 1, duration: time.long1, ease: ease.pop, immediateRender: false }, A.titleIn);

    const bigs: Sticker[] = [];
    for (const k of ["s", "g"] as const) {
      const pile = deck.piles[k], to = T[k], at = pile.cards.length;
      pile.cards.forEach((ci, j) => {
        const c = deck.cards[ci];
        c.zIndex = M.cardStack.z + j;
        const t = A.piles + j * A.cardGap;
        // the cards keep their pile tilt (old deck-end.js moves only x, y and scale): a pile reads as a pile
        tl.to(c, { x: to.x + j * M.cardStack.x, y: to.y - j * M.cardStack.y, duration: time.xlong1, ease: ease.inOut }, t);
        tl.to(c.scale, { x: sc, y: sc, duration: time.xlong1, ease: ease.inOut }, t);
      });
      tl.to(pile.root, { x: to.x, y: to.y, duration: time.xlong1, ease: ease.inOut }, A.piles);
      tl.to(pile.slot.scale, { x: SS / M.pileSlotK, y: SS / M.pileSlotK, duration: time.xlong1, ease: ease.inOut }, A.piles);
      tl.to(pile.name, { y: L.y.name * SS + L.pileName.dy, duration: time.xlong1, ease: ease.inOut }, A.piles);
      tl.to(pile.name.scale, { x: M.pileNameScale, y: M.pileNameScale, duration: time.xlong1, ease: ease.inOut }, A.piles);
      tl.to(pile.badge, { alpha: 0, duration: time.medium1, ease: ease.in }, A.piles);
      const big = new Sticker({ text: String(at), style: "gold", tone: { size: L.big.size, sw: L.big.sw, depth: L.big.depth }, letters: true, hot: true });
      big.position.set(to.x, to.y + L.y.name * SS + L.big.dy);
      big.alpha = 0;
      root.addChild(big);
      bigs.push(big);
      const when = k === "s" ? A.soldBig : A.keptBig;
      tl.set(big, { alpha: 1 }, when);
      tl.add(() => env.run(() => {
        slam(big);
        gsap.fromTo(big.scale, { x: M.bigBump.from, y: M.bigBump.from }, { ...U, duration: time.long1, ease: ease.spring, delay: M.bigBump.delay });
        haptic("land");
      }), when);
    }
    tl.add(() => env.run(() => void commit()), A.commit);

    // ---- sending the choice ----
    let sending = false;
    let retry: LampButton | null = null;
    const toast = (text: string): void => {
      const cap = capsule(L.toast.w, L.toast.h), l = label(text, "caption", "white", { align: "center", shadow: "ink5" });
      const c = new Container();
      cap.position.set(-L.toast.w / 2, -L.toast.h / 2);
      c.addChild(cap, l);
      c.position.set(cx, M.toast.y);
      root.addChild(c);
      gsap.fromTo(c, { alpha: 0, y: M.toast.from }, { alpha: 1, y: M.toast.y, duration: time.long1, ease: ease.pop });
      gsap.to(c, { alpha: 0, duration: time.medium3, delay: M.toast.hold, onComplete: () => void c.destroy({ children: true, context: true }) });
    };
    async function commit(): Promise<void> {
      if (sending) return;
      sending = true;
      const ids = deck.sold.map((i) => deck.cards[i].id);
      try {
        const keys = await choose(ids);
        if (retry) gsap.to(retry, { alpha: 0, duration: time.medium1, onComplete: () => void retry?.destroy() });
        retry = null;
        env.run(() => settle(keys));
      } catch {
        sending = false;
        env.run(() => {
          toast(tk("chest.netError"));
          if (retry) return;
          retry = button(tk("deck.retry"), L.retry.w, env.h - L.retry.y, () => env.run(() => void commit()), false);
        });
      }
    }

    function button(text: string, w: number, y: number, fn: () => void, violet: boolean, dx = 0): LampButton {
      const b = new LampButton(text, w, { violet, onTap: fn });
      b.position.set(cx + dx, y);
      root.addChild(b);
      lamps.push(b);
      gsap.fromTo(b, { y: y + M.buttonRise, alpha: 0 }, { y, alpha: 1, duration: time.long2, ease: ease.pop, immediateRender: false });
      return b;
    }

    function settle(total: number): void {
      if (nSold === 0) {
        tip();
        return exits();
      }
      // the room not found yet: the keys stay a surprise (old deck-end.js settle: no count, the first-key scene shows them)
      if (!deck.found) return exits();
      awardKeys(Math.max(0, total - nSold));
    }

    function tip(): void {
      const c = new Container({ label: "tip" }), W = L.tip.w, H = L.tip.h;
      const cap = capsule(W, H);
      cap.position.set(-W / 2, -H / 2);
      const icon = pic("fx_star", L.tip.icon);
      icon.x = -W / 2 + L.tip.iconX;
      const l1 = new Sticker({ text: tk("chest.tipTitle"), style: "gold", tone: { size: L.tip.titleSize, sw: L.tip.sw, depth: L.tip.depth }, fit: L.tip.fit, letters: false, anchor: 0 });
      const l2 = label(tk("chest.tipBody"), "small", "white", { wrap: L.tip.wrap, shadow: "ink5" });
      l1.position.set(-W / 2 + L.tip.textX, L.tip.titleY);
      l2.position.set(-W / 2 + L.tip.textX, L.tip.bodyY);
      c.addChild(cap, icon, l1, l2);
      c.position.set(cx, env.h - L.tip.y);
      root.addChild(c);
      gsap.fromTo(c, { y: c.y + M.tipRise, alpha: 0 }, { y: c.y, alpha: 1, duration: time.long2, ease: ease.pop });
    }

    // ---- the key award ----
    function awardKeys(before: number): void {
      const n = nSold, chip = new Container({ label: "keyChip" });
      const cap = capsule(L.chip.w, L.chip.h);
      cap.position.set(-L.chip.w / 2, -L.chip.h / 2);
      const icon = pic("nt_key", L.chip.icon);
      icon.position.set(L.chip.iconX, 0);
      let shown = before;
      const num = new Sticker({ text: String(shown), style: "gold", tone: { size: L.chip.num, sw: L.tip.sw, depth: L.tip.depth }, letters: false });
      num.position.set(L.chip.numX, 0);
      chip.addChild(cap, icon, num);
      chip.position.set(cx, a0 + L.chip.y);
      root.addChild(chip);
      gsap.fromTo(chip.scale, { x: M.chipPop, y: M.chipPop }, { ...U, duration: time.long1, ease: ease.popStrong });
      const xl = has("nt_key_xl"), W = xl ? L.flyKey.xl : L.flyKey.small, gap = Math.min(M.key.gap, M.key.gapTotal / n), KY = M.key;
      let arrived = 0;
      for (let i = 0; i < n; i++) {
        const t0 = i * gap, k = new Container({ label: "flyKey" });
        k.addChild(pic(xl ? "nt_key_xl" : "nt_key", W), pic(xl ? "nt_key_gem_xl" : "nt_key_gem", W));
        k.position.set(T.s.x, T.s.y - L.flyKey.dy);
        k.scale.set(0);
        root.addChild(k);
        const kt = gsap.timeline({ delay: t0 + KY.start });
        kt.to(k.scale, { x: KY.grow, y: KY.grow, duration: time.long3, ease: ease.popStrong }, 0);
        kt.to(k, { rotation: KY.spin * D2R, duration: time.long3, ease: ease.popStrong }, 0);
        kt.add(() => env.run(() => {
          haptic("win");
          spray(env, KY.burst.n, "fx_star", k.x, k.y, KY.burst.k);
        }), KY.burst.at);
        kt.to(k, { y: `-=${KY.bob.dy}`, duration: KY.bob.duration, ease: ease.wave, yoyo: true, repeat: 1 }, KY.bob.at);
        kt.to(k, { x: chip.x - KY.fly.dx, y: chip.y, rotation: KY.fly.spin * D2R, duration: KY.fly.duration, ease: ease.in }, KY.fly.at);
        kt.to(k.scale, { x: KY.fly.scale, y: KY.fly.scale, duration: KY.fly.duration, ease: ease.in }, KY.fly.at);
        kt.add(() => env.run(() => {
          k.destroy({ children: true, context: true });
          shown++;
          num.text = String(shown);
          haptic("press");
          spray(env, KY.arrive.burst.n, "fx_glint", chip.x - KY.fly.dx, chip.y, KY.arrive.burst.k);
          gsap.fromTo(chip.scale, { x: M.chipBump, y: M.chipBump }, { ...U, duration: time.long3, ease: ease.spring });
          if (++arrived === n) exits();
        }), KY.arrive.at);
      }
    }

    function exits(): void {
      haptic("win");
      if (nSold === 0) {
        button(tk("deck.toWheel"), L.exit.w, env.h - L.exit.y, () => env.run(() => done()), false);
        return;
      }
      // a video was sold: back to the wheel (violet) or into the room (green), side by side
      button(tk("deck.toWheel"), L.exit.duoW, env.h - L.exit.y, () => env.run(() => done()), true, -L.exit.duoDx);
      button(tk("deck.toRoom"), L.exit.duoW, env.h - L.exit.y, () => env.run(() => done(true)), false, L.exit.duoDx);
    }
    let finished = false;
    function done(room = false): void {
      if (finished) return;
      finished = true;
      tl.kill();
      // `from`: where the first key is born if this is the way into a room the player has not seen (the sold pile)
      const g = root.toGlobal(T.s);
      resolve({ kept: nKept, sold: nSold, keys: nSold, room, from: { x: g.x, y: g.y } });
    }
  });
}
