// The deck's end (old deck-end.js summary): the two piles fly to the middle and grow, big counters slam, the choice is
// sent to the server (choose), then the key(s) are awarded and one button leaves. If the server cannot be reached the
// piles stay and a retry button appears. Timings are seconds from the last card landing (old numbers).
import gsap from "gsap";
import { Container } from "pixi.js";
import { has } from "../../core/assets";
import { haptic } from "../../core/telegram";
import { ease, time } from "../../design/tokens";
import { D2R } from "../../fx/curves";
import { choose } from "../../services/game";
import { capsule } from "../../ui/pixi/frames";
import { label, pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Sticker } from "../../ui/pixi/sticker";
import { spray, tk, type Env } from "./common";
import type { Deck } from "./deck";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface SummaryResult { kept: number; sold: number; keys: number }
interface Backdrop { veil: { alpha: number }; kray: { alpha: number } }

export function summary(env: Env, deck: Deck, back: Backdrop, onFrame: (fn: (t: number) => void) => void): Promise<SummaryResult> {
  return new Promise((resolve) => {
    const g = deck.geo, { cx, a0 } = g, nSold = deck.sold.length, nKept = deck.kept.length;
    const L = env.h - (nSold ? 106 : 168) - 8, m = nSold ? a0 + 62 : 28;
    const SS = clamp((L - m - 154) / 96, 0.8, 1.45), sc = (SS * 92) / 270;
    const Y = Math.max(m + 48 * SS + 70, Math.min(g.foc.y - 24, L - 84 - 48 * SS)), GX = Math.min(86, env.w * 0.22);
    const T = { s: { x: cx - GX, y: Y }, g: { x: cx + GX, y: Y } };
    const root = new Container({ label: "summary" });
    env.ui.addChild(root);
    const lamps: LampButton[] = [];
    onFrame((t) => lamps.forEach((l) => l.update(t)));
    const tl = gsap.timeline();

    // the old controls leave, the light behind the cards fades, the room darkens
    tl.to(deck.buttons, { y: 30, alpha: 0, duration: time.medium2, ease: ease.in }, 0);
    tl.to(back.kray, { alpha: 0, duration: time.medium3 }, 0);
    tl.to(back.veil, { alpha: 0.82, duration: time.long1 }, 0);
    tl.to(deck.pui.children.filter((c) => c.label === "sticker"), { alpha: 0, duration: time.medium1 }, 0);
    const title = new Sticker({ text: tk("deck.summary"), style: "gold", tone: { size: 24, sw: 4, depth: 3 }, fit: 300, letters: true, hot: true });
    title.position.set(cx, Y - 48 * SS - 70 + 17);
    title.alpha = 0;
    root.addChild(title);
    tl.fromTo(title, { y: title.y + 20, alpha: 0 }, { y: title.y, alpha: 1, duration: time.long1, ease: ease.pop, immediateRender: false }, 0.5);

    const bigs: Sticker[] = [];
    for (const k of ["s", "g"] as const) {
      const pile = deck.piles[k], to = T[k], at = pile.cards.length;
      pile.cards.forEach((ci, j) => {
        const c = deck.cards[ci];
        c.zIndex = 5 + j;
        const t = 0.1 + j * 0.03;
        tl.to(c, { x: to.x + j * 4, y: to.y - j * 3, rotation: 0, duration: time.xlong1, ease: ease.inOut }, t);
        tl.to(c.scale, { x: sc, y: sc, duration: time.xlong1, ease: ease.inOut }, t);
      });
      tl.to(pile.root, { x: to.x, y: to.y, duration: time.xlong1, ease: ease.inOut }, 0.1);
      tl.to(pile.slot.scale, { x: SS / 0.56, y: SS / 0.56, duration: time.xlong1, ease: ease.inOut }, 0.1);
      tl.to(pile.name, { y: 48 * SS + 16, duration: time.xlong1, ease: ease.inOut }, 0.1);
      tl.to(pile.name.scale, { x: 1.3, y: 1.3, duration: time.xlong1, ease: ease.inOut }, 0.1);
      tl.to(pile.badge, { alpha: 0, duration: time.medium1, ease: ease.in }, 0.1);
      const big = new Sticker({ text: String(at), style: "gold", tone: { size: 34, sw: 4, depth: 3 }, letters: true, hot: true });
      big.position.set(to.x, to.y + 48 * SS + 64);
      big.alpha = 0;
      root.addChild(big);
      bigs.push(big);
      const when = k === "s" ? 0.72 : 0.86;
      tl.set(big, { alpha: 1 }, when);
      tl.add(() => env.run(() => {
        slam(big);
        gsap.fromTo(big.scale, { x: 1.2, y: 1.2 }, { x: 1, y: 1, duration: time.long1, ease: ease.spring, delay: 0.3 });
        haptic("land");
      }), when);
    }
    tl.add(() => env.run(() => void commit()), 2.15);

    // ---- sending the choice ----
    let sending = false;
    let retry: LampButton | null = null;
    const toast = (text: string): void => {
      const cap = capsule(300, 44), l = label(text, "caption", "white", { align: "center", shadow: "ink5" });
      const c = new Container();
      cap.position.set(-150, -22);
      c.addChild(cap, l);
      c.position.set(cx, 120);
      root.addChild(c);
      gsap.fromTo(c, { alpha: 0, y: 130 }, { alpha: 1, y: 120, duration: time.long1, ease: ease.pop });
      gsap.to(c, { alpha: 0, duration: time.medium3, delay: 3.2, onComplete: () => void c.destroy({ children: true }) });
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
          retry = button(tk("deck.retry"), 200, env.h - 62, () => env.run(() => void commit()), false);
        });
      }
    }

    function button(text: string, w: number, y: number, fn: () => void, violet: boolean): LampButton {
      const b = new LampButton(text, w, { violet, onTap: fn });
      b.position.set(cx, y);
      root.addChild(b);
      lamps.push(b);
      gsap.fromTo(b, { y: y + 30, alpha: 0 }, { y, alpha: 1, duration: time.long2, ease: ease.pop, immediateRender: false });
      return b;
    }

    function settle(total: number): void {
      if (nSold === 0) {
        tip();
        return exits();
      }
      awardKeys(Math.max(0, total - nSold));
    }

    function tip(): void {
      const c = new Container({ label: "tip" }), W = 320, H = 52;
      const cap = capsule(W, H);
      cap.position.set(-W / 2, -H / 2);
      const icon = pic("fx_star", 28);
      icon.x = -W / 2 + 36;
      const l1 = new Sticker({ text: tk("chest.tipTitle"), style: "gold", tone: { size: 13, sw: 3, depth: 2 }, fit: 220, letters: false, anchor: 0 });
      const l2 = label(tk("chest.tipBody"), "small", "white", { wrap: 220, shadow: "ink5" });
      l1.position.set(-W / 2 + 62, -9);
      l2.position.set(-W / 2 + 62, 10);
      c.addChild(cap, icon, l1, l2);
      c.position.set(cx, env.h - 148);
      root.addChild(c);
      gsap.fromTo(c, { y: c.y + 30, alpha: 0 }, { y: c.y, alpha: 1, duration: time.long2, ease: ease.pop });
    }

    // ---- the key award ----
    function awardKeys(before: number): void {
      const n = nSold, chip = new Container({ label: "keyChip" });
      const cap = capsule(112, 44);
      cap.position.set(-56, -22);
      const icon = pic("nt_key", 54);
      icon.position.set(-24, 0);
      let shown = before;
      const num = new Sticker({ text: String(shown), style: "gold", tone: { size: 17, sw: 3, depth: 2 }, letters: false });
      num.position.set(28, 0);
      chip.addChild(cap, icon, num);
      chip.position.set(cx, a0 + 34);
      root.addChild(chip);
      gsap.fromTo(chip.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: time.long1, ease: ease.popStrong });
      const xl = has("nt_key_xl"), W = xl ? 124 : 70, gap = Math.min(0.22, 1.2 / n);
      let arrived = 0;
      for (let i = 0; i < n; i++) {
        const t0 = i * gap, k = new Container({ label: "flyKey" });
        k.addChild(pic(xl ? "nt_key_xl" : "nt_key", W), pic(xl ? "nt_key_gem_xl" : "nt_key_gem", W));
        k.position.set(T.s.x, T.s.y - 32);
        k.scale.set(0);
        root.addChild(k);
        const kt = gsap.timeline({ delay: t0 + 0.1 });
        kt.to(k.scale, { x: 1.8, y: 1.8, duration: time.long3, ease: ease.popStrong }, 0);
        kt.to(k, { rotation: 360 * D2R, duration: time.long3, ease: ease.popStrong }, 0);
        kt.add(() => env.run(() => {
          haptic("win");
          spray(env, 14, "fx_star", k.x, k.y, 1);
        }), 0.15);
        kt.to(k, { y: `-=14`, duration: 0.35, ease: ease.wave, yoyo: true, repeat: 1 }, 0.5);
        kt.to(k, { x: chip.x - 24, y: chip.y, rotation: 720 * D2R, duration: 0.55, ease: ease.in }, 1.2);
        kt.to(k.scale, { x: 0.36, y: 0.36, duration: 0.55, ease: ease.in }, 1.2);
        kt.add(() => env.run(() => {
          k.destroy({ children: true });
          shown++;
          num.text = String(shown);
          haptic("press");
          spray(env, 8, "fx_glint", chip.x - 24, chip.y, 0.5);
          gsap.fromTo(chip.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: time.long3, ease: ease.spring });
          if (++arrived === n) exits();
        }), 1.75);
      }
    }

    function exits(): void {
      haptic("win");
      button(tk("deck.toWheel"), 220, env.h - 55, () => env.run(done), false);
    }
    let finished = false;
    function done(): void {
      if (finished) return;
      finished = true;
      tl.kill();
      resolve({ kept: nKept, sold: nSold, keys: nSold });
    }
  });
}
