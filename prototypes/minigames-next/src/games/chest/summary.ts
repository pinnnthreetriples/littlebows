// The deck's end (old deck-end.js summary) on the carnival stage: the buttons leave, «ГОТОВО!» on its ribbon and two
// medals on the podium pop in —
// the keys the sales gave (before the room is found: «СЮРПРИЗ ТВОЙ», the key stays a surprise) and the videos that go
// to the chat. The choice is sent to the server (choose); then the way on: back to the wheel, or (after a sale) into
// the room. If the server cannot be reached a toast says so and a retry button appears.
import gsap from "gsap";
import { Container } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ease, time } from "../../design/tokens";
import { summaryLook } from "../../design/parts/summary";
import { choose } from "../../services/game";
import { isRetryable, wording } from "../../services/api";
import { toast as domToast } from "../../ui/dom/toast";
import { capsule } from "../../ui/pixi/frames";
import { label, legibleScale, pic } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker, sameSize } from "../../ui/pixi/sticker";
import { spray, tk, type Env } from "./common";
import type { Deck } from "./deck";

const M = summaryLook.motion, L = summaryLook.layout, A = M.at, U = M.unit;

/** room: the player chose «В КОМНАТУ» (old deck-end.js: two ways on once a video was sold) */
export interface SummaryResult { kept: number; sold: number; keys: number; room?: boolean; from?: { x: number; y: number } }

export function summary(env: Env, deck: Deck, onFrame: (fn: (t: number) => void) => void): Promise<SummaryResult> {
  return new Promise((resolve) => {
    const g = deck.geo, { cx } = g, s = g.s, F = g.foc, nSold = deck.sold, nKept = deck.kept;
    const root = new Container({ label: "summary" });
    env.ui.addChild(root);
    const lamps: LampButton[] = [];
    onFrame((t) => lamps.forEach((l) => l.update(t)));
    const tl = gsap.timeline();

    // the buttons and the hint leave
    tl.to(deck.buttons, { y: M.controlsLeave.dy, alpha: 0, duration: M.controlsLeave.t, ease: ease.in }, 0);
    // the board: title and two medals
    const board = new Container({ label: "board" });
    board.position.set(cx, F.y);
    board.pivot.set(cx, F.y);
    const RB = L.ribbon;
    const title = new Ribbon(tk("deck.summary"), RB.tone);
    // its word never under legible.px: in a small card zone the ribbon grows past the zone's scale
    const rk = legibleScale(RB.k * s, title.title.style.size);
    title.scale.set(rk);
    title.position.set(cx - (RB.w * rk) / 2, F.y + RB.dy * s - RB.mid * rk);
    onFrame((t) => title.update(t));
    board.addChild(title);
    const medal = (side: number, icon: "nt_key" | "fx_star" | "ic_video", iw: number, num: string, line: string, at: number): Container => {
      const c = new Container({ label: "medal" }), x = cx + side * L.medal.dx * s;
      const m = pic("bt_medal", L.medal.w * s);
      m.position.set(x, F.y + L.medal.dy * s);
      const ic = pic(icon, iw * s);
      ic.position.copyFrom(m.position);
      const n = new Sticker({ text: num, style: "btnViolet", tone: { size: L.num.size, sw: L.num.sw, depth: L.num.depth }, letters: true, hot: true });
      n.position.set(x, F.y + L.num.dy * s);
      const l = new Sticker({ text: line, style: "gold", tone: { size: L.line.size, sw: L.line.sw, depth: L.line.depth }, fit: L.line.fit, letters: false });
      l.position.set(x, F.y + L.line.dy * s);
      n.alpha = l.alpha = 0;
      c.addChild(m, ic, n, l);
      tl.set([n, l], { alpha: 1 }, at);
      tl.add(() => env.run(() => {
        slam(n);
        haptic("land");
        gsap.fromTo(ic.scale, { x: ic.scale.x * M.bump, y: ic.scale.y * M.bump }, { x: ic.scale.x, y: ic.scale.y, duration: time.long1, ease: ease.spring });
      }), at);
      return c;
    };
    const keyLine = !nSold ? tk("deck.noSales") : deck.found ? tk("deck.sumKeys", { n: nSold }) : tk("deck.surpriseYours");
    board.addChild(
      medal(-1, deck.found || !nSold ? "nt_key" : "fx_star", deck.found || !nSold ? L.medal.key : L.medal.star, nSold ? `+${nSold}` : "0", keyLine, A.keys),
      medal(1, "ic_video", L.medal.video, String(nKept), tk("deck.sumVideos", { n: nKept }), A.videos),
    );
    board.alpha = 0;
    root.addChild(board);
    tl.fromTo(board, { alpha: 0 }, { alpha: 1, duration: time.long3, ease: ease.out, immediateRender: false }, A.board);
    tl.fromTo(board.scale, { x: M.boardFrom, y: M.boardFrom }, { ...U, duration: time.long4, ease: ease.popStrong, immediateRender: false }, A.board);
    tl.add(() => env.run(() => spray(env, M.stars.n, "fx_star", cx, F.y + L.medal.dy * s, M.stars.k)), A.board);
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
      try {
        await choose(deck.soldIds);
        if (retry) gsap.to(retry, { alpha: 0, duration: time.medium1, onComplete: () => void retry?.destroy() });
        retry = null;
        env.run(() => exits());
      } catch (e) {
        // a refusal of the server (the time to choose ran out…): its words, and the way back; sending again cannot help
        if (!isRetryable(e)) {
          if (retry) gsap.to(retry, { alpha: 0, duration: time.medium1, onComplete: () => void retry?.destroy() });
          retry = null;
          domToast(wording(e));
          env.run(() => exits(true));
          return;
        }
        sending = false;
        env.run(() => {
          toast(tk("chest.netError"));
          if (retry) return;
          retry = button(tk("deck.retry"), L.retry.w, env.h - L.retry.y, () => env.run(() => void commit()), false);
        });
      }
    }

    function button(text: string, w: number, y: number, fn: () => void, violet: boolean, dx = 0, duo = false): LampButton {
      const b = new LampButton(text, w, { violet, onTap: fn, ...(duo ? { fit: w * L.exit.duo.fit, tone: { ...L.exit.duo.tone } } : {}) });
      b.position.set(cx + dx, y);
      root.addChild(b);
      lamps.push(b);
      gsap.fromTo(b, { y: y + M.buttonRise, alpha: 0 }, { y, alpha: 1, duration: time.long2, ease: ease.pop, immediateRender: false, delay: M.buttonDelay });
      return b;
    }

    /** `refused`: the server did not take the choice (no keys came): back to the wheel only */
    function exits(refused = false): void {
      haptic(refused ? "error" : "win");
      if (nSold === 0 || refused) {
        button(tk("deck.toWheel"), L.exit.w, env.h - L.exit.y, () => env.run(() => done()), false);
        return;
      }
      // a video was sold: back to the wheel (violet) or into the room (green), side by side
      const D = L.exit.duo, dw = Math.min(D.w, (env.w - D.side * 2 - D.gap) / 2), ddx = (dw + D.gap) / 2;
      const a = button(tk("deck.toWheel"), dw, env.h - L.exit.y, () => env.run(() => done()), true, -ddx, true);
      const b = button(tk("deck.toRoom"), dw, env.h - L.exit.y, () => env.run(() => done(true)), false, ddx, true);
      // one row, one size of letters (owner 2026-12-14: «К КОЛЕСУ» was bigger than «В КОМНАТУ»)
      sameSize([a.word, b.word]);
    }
    let finished = false;
    function done(room = false): void {
      if (finished) return;
      finished = true;
      tl.kill();
      // `from`: where the first key is born if this is the way into a room the player has not seen (the keys' medal)
      const p = root.toGlobal({ x: cx - L.medal.dx * s, y: F.y + L.medal.dy * s });
      resolve({ kept: nKept, sold: nSold, keys: nSold, room, from: { x: p.x, y: p.y } });
    }
  });
}
