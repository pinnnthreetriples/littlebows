// «ВЫВОД ЗВЁЗД», what a tap on the stars opens: the stars won so far out of the least withdrawal with their bar,
// what is available to withdraw now (or what tries are still to play), the terms under it, the buttons — and its result.
// «ВЫВЕСТИ» asks for the eligible stars (up to the wagering cap; any rest stays on the balance) and the sheet says that
// the request is taken: the owner sends them by hand, and until he does the sheet names the sum that waits. An answer
// lost on the way is looked up once the server is back. The numbers follow the wallet while the sheet is open; the least
// withdrawal is the owner's setting.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { nextFrame } from "../../core/loop";
import { back, top } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { sfx } from "../../core/sound";
import { haptic, openStarsRules } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { withdrawLook } from "../../design/parts/withdraw";
import { palette } from "../../design/tokens";
import { glow, haloNight } from "../../fx/textures";
import { isUndecided } from "../../services/api";
import { getWallet, getWithdraw, onWallet, refresh, topupClosed, withdraw, withdrawFound } from "../../services/game";
import { isRtl, num } from "../../services/i18n";
import { plate } from "../../ui/pixi/frames";
import { label, pic } from "../../ui/pixi/kit";
import { LampButton, priceLamp } from "../../ui/pixi/lampButton";
import { Price, starLines } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { Words } from "../../ui/intro/words";
import { Sheet, type SheetOpts } from "./base";
import { refuse, tk } from "./flows";
import { Bar, note } from "./parts";
import { glintMark } from "../../ui/pixi/glint";
import { openShop, openTopup } from "../sheets";
import { Spare } from "./spare";

const W = withdrawLook.sheet, B = sheetsLook.layout.border;

/** «wait»: balance is 0 and a request the owner has not sent yet; «blocked»: enough stars, and a purchase or the wager is missing */
type Mode = "wait" | "ready" | "short" | "blocked" | "done";
/** the gold heading of a state */
const HEAD = { wait: "wd.wait", ready: "wd.can", blocked: "wd.wager", done: "wd.done" } as const;
const modeOf = (): Mode => {
  const w = getWithdraw(), stars = getWallet().out;
  if (w.available >= w.min) return "ready";
  if (stars === 0 && w.pending > 0) return "wait";
  if (stars < w.min) return "short";
  return "blocked";
};

/** what the sheet says: only a change of it lays the lines out again (the wallet is told of every refresh) */
const shows = (): string => {
  const w = getWithdraw(), { out, play, price } = getWallet();
  return `${modeOf()} ${out} ${play} ${price} ${w.min} ${w.available} ${w.needDeposit} ${w.wagerLeft} ${w.wagerTries} ${w.pending}`;
};

const sheetOf = (): SheetOpts => ({ title: tk("wd.title"), tone: "epic", home: true });

/** Opens the sheet in the state the player's balance is in. */
export async function openWithdraw(automatic = false): Promise<void> {
  return (await withdrawSpare.open()).show(automatic);
}

/** the lines on the sheet: which rise in, how tall the panel is */
interface Lines { rows: Container[]; h: number }
/** The sheet's lines on `s`: `lay` puts them there for the state now, `show` opens the sheet with them. */
interface Laid { s: Sheet; lay: () => void; show: (automatic: boolean) => Promise<void> }
function withdrawOn(s: Sheet): Laid {
  const cx = s.bw / 2, cw = s.inner;
  let ticks: ((t: number) => void)[] = [];
  /** the bars of the lines, which fill up once the sheet is seen */
  let grows: (() => void)[] = [];
  let busy = false, done = 0, doneAt = 0;
  s.tick((t) => ticks.forEach((f) => f(t)));

  /** lays the lines out for the state now; returns the rows (they rise in on the first time) and the panel's height.
   *  `fold`: a low screen — lower buttons; `low`: the lowest ones,
   *  where the heading has no room of its own under the ribbon either; `least`: a phone lying on its side, where the stars won so far
   *  are only the line of what is missing, and what the terms say anyway is left to them */
  const build = (fold: boolean, low = false, least = false): Lines => {
    const mode: Mode = done ? "done" : modeOf();
    const w = getWithdraw(), stars = getWallet().out;
    ticks = [];
    grows = [];
    const rows: Container[] = [];
    let y = s.top;
    const add = (c: Container, h: number, gap = s.gap): void => {
      c.y += y;
      s.content.addChild(c);
      rows.push(c);
      y += h + gap;
    };

    // ---- the state ----
    if (mode === "done") {
      const D = W.done, hero = new Container({ label: "done" }), hk = fold ? W.fold.hero : 1;
      const halo = new Sprite(haloNight());
      halo.anchor.set(0.5);
      halo.width = halo.height = D.halo;
      halo.position.set(cx, D.h / 2);
      const k0 = halo.scale.x;
      const star = pic("rb_star", D.star);
      star.position.set(cx, D.h / 2);
      hero.addChild(halo, star);
      for (const g of D.glints) {
        const m = glintMark(g.size, g.lag);
        m.position.set(B + cw * g.x, D.h * g.y);
        hero.addChild(m);
        ticks.push((t) => m.tick(t));
      }
      ticks.push((t) => halo.scale.set(k0 * (D.lo + (D.hi - D.lo) * (0.5 - 0.5 * Math.cos((t / D.period) * Math.PI * 2)))));
      hero.scale.set(hk);
      hero.x = cx * (1 - hk);
      add(hero, D.h * hk);
    }
    /** plain lines, one under another */
    const say = (texts: string[]): void => {
      for (const text of texts) {
        // a sum has the game's star, not the letters' one
        const lines = text.includes("★") ? starLines(text, "text", cw) : null;
        const line = lines ?? note(text, cw), h = line.height;
        line.position.set(cx, lines ? 0 : h / 2);
        add(line, h);
      }
    };
    /** a bar of the sheet's width that fills up to `part` (0..1) once the sheet is seen; right to left it fills from the right */
    const barTo = (part: number): Bar => {
      const bar = new Bar(cw);
      bar.x = B;
      if (isRtl()) {
        bar.scale.x *= -1;
        bar.x += cw;
      }
      grows.push(() => void bar.grow(Math.min(1, part)));
      ticks.push((t) => bar.tick(t));
      return bar;
    };
    /** the stars won so far out of the least withdrawal: «340 / 500 ★», their bar, what is missing. `head`: the heading over them */
    const goal = (head: string | null): void => {
      const G = W.goal, miss = Math.max(0, w.min - stars), left = miss ? tk("wd.short", { n: num(miss) }) : tk("wd.enough");
      if (least) return say(miss ? [left] : []);
      const block = new Container({ label: "goal" });
      let gy = 0;
      if (head) {
        const h = new Sticker({ text: head, role: "head", fit: cw });
        h.position.set(cx, W.head.h / 2);
        block.addChild(h);
        gy = W.head.h + W.big.gap;
      }
      const sum = new Price(miss ? `${num(stars)} / ${num(w.min)}` : num(stars), "big"), bar = barTo(w.min ? stars / w.min : 1);
      sum.position.set(cx, gy + W.big.h / 2);
      bar.y = gy + W.big.h + G.bar;
      block.addChild(sum, bar);
      if (head) y += W.head.top;
      add(block, bar.y + sheetsLook.bar.h, G.line);
      const own = getWallet().play;
      say([left, ...(own > 0 && !low ? [tk("stars.playOnly", { n: num(own) })] : [])]);
    };
    if (mode === "short") goal(low ? null : tk("wd.saved"));
    else {
      // a gold heading over one big line
      const head = new Sticker({ text: tk(HEAD[mode]), role: "head", fit: cw });
      head.position.set(cx, W.head.h / 2);
      const block = new Container({ label: "state" });
      block.addChild(head);
      if (mode !== "done" && !low) y += W.head.top;
      const bigY = W.head.h + W.big.gap + W.big.h / 2;
      const sum = mode === "blocked" ? triesLeft() : mode === "done" ? done : mode === "wait" ? w.pending : w.available;
      if (mode === "ready") {
        const G = W.glow, light = new Sprite(glow());
        light.anchor.set(0.5);
        light.blendMode = "add";
        light.tint = palette[G.tint];
        light.width = G.w;
        light.height = G.h;
        light.position.set(cx, bigY);
        block.addChild(light);
        ticks.push((t) => (light.alpha = G.lo + (G.hi - G.lo) * (0.5 - 0.5 * Math.cos((t / G.period) * Math.PI * 2))));
      }
      const price = new Price(num(sum), "big", { tries: mode === "blocked" });
      price.position.set(cx, bigY);
      block.addChild(price);
      add(block, W.head.h + W.big.gap + W.big.h);
    }
    if (mode === "done" || mode === "wait") say([tk("wd.sent")]);
    if (mode === "ready" && w.available < stars) say([tk("wd.rest", { n: num(stars - w.available) })]);
    if (mode === "blocked") say([tk("wd.spend")]);
    if (w.pending > 0 && mode !== "wait" && mode !== "done") say([tk("wd.pending", { n: num(w.pending) })]);

    // ---- the button: one, what there is to do now ----
    const slot = y, C = W.cta, bw = Math.min(C.w, cw);
    const button = (text: string, short: string | undefined, violet: boolean, onTap: () => void): LampButton => {
      const b = priceLamp(text, bw, { short, violet, onTap, ...(fold ? { h: W.fold.btnH } : {}) });
      b.position.set(cx, y + C.top + b.h / 2);
      s.content.addChild(b);
      y += C.top + b.h;
      ticks.push((t) => b.update(t));
      return b;
    };
    // only bought tries (or bought stars) count; `closed`: stars are not sold, so tries are bought
    const closed = topupClosed(), pays = mode === "blocked" && (closed || w.needDeposit || getWallet().play < w.wagerLeft);
    const b = mode === "ready" ? button(tk("wd.go", { n: num(w.available) }), tk("wd.go.short"), false, () => void take())
      : pays ? button(tk(closed ? "wd.buyTries" : "wd.topup"), closed ? tk("win.buy") : undefined, false, () => {
        s.close();
        // paid: the window comes back and says what is left (its lines follow the numbers); only tries bought with money help here
        void (closed ? openShop({ money: true, from: "withdraw" }) : openTopup(0, false, "withdraw")).then((went) => went && void openWithdraw(true));
      })
      : mode === "done" ? button(tk("deck.toWheel"), tk("deck.toWheel.short"), false, () => {
        if (performance.now() - doneAt < W.done.lock * 1000) return;
        s.close();
        if (top()?.id === "profile") back();
      })
      : button(tk("wd.ok"), undefined, true, () => s.close());
    y += C.bottom;
    const below: Container[] = [b];
    // the terms: a quiet underlined link under the button (not on the result, nor while it waits for the owner)
    if (mode !== "done" && mode !== "wait") {
      const link = new Words(`_${tk("wd.terms")}_`, openTerms), at = y + (fold || bw < C.w ? W.link.low : W.link.top), box = link.layout(cw);
      link.position.set(cx, at);
      s.content.addChild(link);
      below.push(link);
      y = at + box.h + W.link.bottom;
    }
    s.errorSlot(slot, below);
    return { rows, h: y + B };
  };

  const clear = (): void => {
    for (const c of s.content.removeChildren()) {
      gsap.killTweensOf(c);
      c.destroy({ children: true, context: true });
    }
  };
  /** the lines with the terms in them, or, when the panel would be taller than the screen allows, folded. Where stars can be taken out
   *  there is room for a refusal too: with it the panel went over the screen's top, its cross with it */
  const lay = (): Lines => {
    const most = s.maxH - (!done && modeOf() === "ready" ? W.fold.refusal : 0);
    let it = build(false);
    for (const tight of [0, 1, 2]) {
      if (it.h <= most) break;
      clear();
      it = build(true, tight > 0, tight > 1);
    }
    return it;
  };
  /** the terms on the sheet's second page (Back returns to the lines) */
  const openTerms = (): void => {
    const texts = termTexts(), page = new Container({ label: "terms" }), P = W.terms.low;
    // on the lowest screens the plate is set smaller until the page fits (its ribbon and cross stood over the top)
    let k = 1, tight = false, t = terms(s.inner, texts), top = s.top;
    const C = W.cta, back = (h?: number): LampButton => new LampButton(tk("page.back"), Math.min(C.w, s.inner), { violet: true, onTap: () => s.leavePage(), ...(h ? { h } : {}) });
    let b = back();
    const tall = (): number => top + t.h * k + W.terms.back + b.h + C.bottom + B;
    if (tall() > s.maxH) {
      // a low screen: the lower button, tighter padding, and the plate starts clear of the ribbon's tails
      b.destroy({ children: true });
      b = back(W.fold.btnH);
      top += P.top;
      tight = true;
      t.node.destroy({ children: true, context: true });
      t = terms(s.inner, texts, true);
    }
    while (tall() > s.maxH && k > P.min) {
      t.node.destroy({ children: true, context: true });
      k = Math.max(P.min, k - P.step);
      t = terms(s.inner / k, texts, tight);
    }
    t.node.scale.set(k);
    t.node.position.set(B, top);
    b.position.set(s.bw / 2, top + t.h * k + W.terms.back + b.h / 2);
    page.addChild(t.node, b);
    s.page(page, tall(), tk("wd.terms"), { tick: (time) => b.update(time) });
  };

  /** the lines again for the state now (the wallet changed, the stars were taken out) */
  const rebuild = (): void => {
    s.showError(null);
    if (s.onPage) s.leavePage();
    clear();
    s.refit(lay().h);
    for (const grow of grows) grow();
  };

  /** the request is taken: its sum */
  const taken = (n: number): void => {
    done = n;
    if (s.isClosed) return; // closed before the answer: no lines to lay out
    // the lock counts from the frame that shows the result: on a slow phone making it took longer than the lock itself
    doneAt = Infinity;
    haptic("win");
    sfx("money");
    rebuild();
    void nextFrame().then(nextFrame).then(() => (doneAt = performance.now()));
  };
  /** «ВЫВЕСТИ»: one request at a time; the result, or the server's refusal in the sheet. The answer lost: the server may have taken
   *  the request all the same, it is asked as soon as it is back */
  const take = async (): Promise<void> => {
    // a second tap of a double tap comes after the first one's answer: the stars are out already
    if (busy || done) return;
    let failed: unknown = null;
    busy = true;
    s.busy(true);
    try {
      taken(await withdraw());
    } catch (e) {
      refuse(e, s);
      failed = e;
    } finally {
      busy = false;
      s.busy(false);
    }
    // (looked for once this press is over: a new press, `busy`, ends the look)
    if (!failed) return;
    if (!isUndecided(failed)) return refreshed(failed);
    const n = await withdrawFound(() => s.isClosed || busy || done > 0);
    if (n > 0 && !done) taken(n);
  };

  /** refused: the page counted other numbers than the server has; the lines follow the ones read now, the refusal's words stay */
  const refreshed = async (e: unknown): Promise<void> => {
    const old = was;
    await refresh().catch(() => undefined);
    if (was !== old && !busy && !done && !s.isClosed) refuse(e, s);
  };

  /** what the lines were laid for, and they */
  let was = "", laid: Lines | null = null;
  const layNow = (): Lines => {
    was = shows();
    return (laid = lay());
  };
  const show = (automatic: boolean): Promise<void> => {
    const stop = onWallet(() => {
      if (busy || done || shows() === was) return;
      was = shows();
      rebuild();
    });
    void s.done.then(stop);
    // the numbers may have changed since the lines were made ahead
    if (laid && shows() !== was) {
      clear();
      laid = null;
    }
    const { rows, h } = laid ?? layNow();
    s.present(h, rows);
    for (const grow of grows) grow();
    // the numbers of now: stars won or given since the last look at the server ask for more play too (`wagerLeft`)
    void refresh(automatic ? undefined : "withdraw").catch(() => undefined);
    return s.done;
  };
  return { s, lay: layNow, show };
}

/** The sheet is kept ready for what it says now: its sums and lines are other pictures after a win or a purchase. */
export const withdrawSpare = new Spare<Laid>({
  opts: () => sheetOf(),
  says: () => `${shows()} ${topupClosed()}`,
  begin: (s) => withdrawOn(s),
  warm: (l) => warmParts(l.s.inner),
  lay: (l) => [l.lay],
});
probeHook("withdraw", () => ({ made: withdrawSpare.made }));

/** What the lines are made of, a step each: the terms' small letters, the big sum, the heading, the bars, the buttons. */
function warmParts(inner: number): Step[] {
  const stand = new Container({ label: "wdStand" }), bw = Math.min(W.cta.w, inner);
  const once = (make: () => Container) => (): void => {
    const c = make();
    drawAhead(c, stand);
    c.destroy({ children: true, context: true });
  };
  return [
    once(() => terms(inner, termTexts()).node),
    once(() => new Price(`${num(getWallet().out)} / ${num(getWithdraw().min)}`, "big")),
    once(() => new Sticker({ text: tk("wd.saved"), role: "head", fit: inner })),
    once(() => new Bar(inner)),
    once(() => priceLamp(tk("wd.go", { n: num(getWithdraw().available || getWallet().out) }), bw, { short: tk("wd.go.short") })),
    once(() => new LampButton(tk("wd.ok"), bw, { violet: true })),
    once(() => new LampButton(tk("page.back"), bw, { violet: true })),
    once(() => {
      const link = new Words(`_${tk("wd.terms")}_`);
      link.layout(inner);
      return link;
    }),
    () => stand.destroy(),
  ];
}

/** the bought tries still to play: uses the server's exact pack-aware `wagerTries` when provided, falling back to `wagerLeft / price` in demo/practice */
const triesLeft = (): number => {
  const w = getWithdraw();
  if (w.wagerTries > 0) return Math.max(w.needDeposit ? 1 : 0, w.wagerTries);
  return Math.max(w.needDeposit ? 1 : 0, Math.ceil(w.wagerLeft / Math.max(1, getWallet().price)));
};
/** what the withdrawal takes, in the order a player meets it (the secret room's rules say the same) */
export const termTexts = (): string[] => {
  const { min } = getWithdraw();
  return [tk("wd.term1", { min: num(min) }), tk("wd.term2"), tk("wd.term3"), tk("wd.term4")];
};

/** The terms: a dark plate with numbered lines (the least withdrawal from the settings). A line
 *  with a link («_правилам Telegram_») or words set apart is laid by Words: its link opens Telegram's Stars rules. */
export function terms(w: number, texts: readonly string[], tight = false): { node: Container; h: number } {
  const T = W.terms, pad = tight ? T.low.pad : T.pad, gap = tight ? T.low.gap : T.gap, node = new Container({ label: "terms" }), rtl = isRtl();
  const wrap = w - 2 * pad - T.num;
  let y = pad;
  const lines: Container[] = [];
  texts.forEach((text, i) => {
    const n = label(`${i + 1}.`, "hot", { align: rtl ? "right" : "left" });
    if (/[_*]/.test(text)) {
      const words = new Words(text, openStarsRules), b = words.layout(wrap);
      n.position.set(rtl ? w - pad : pad, y + n.height / 2);
      // Words centres its block on x = 0, its first line's middle at line / 2: the block's top is the line's top
      words.position.set(rtl ? w - pad - T.num - b.w / 2 : pad + T.num + b.w / 2, y);
      lines.push(n, words);
      y += b.h + gap;
      return;
    }
    // a sum has the game's star, not the letters' one
    const starred = text.includes("★") ? starLines(text, "text", wrap, rtl ? 1 : 0) : null;
    const l = starred ?? label(text, "text", { align: rtl ? "right" : "left", wrap }), lh = l.height;
    n.position.set(rtl ? w - pad : pad, y + n.height / 2);
    l.position.set(rtl ? w - pad - T.num : pad + T.num, starred ? y : y + lh / 2);
    lines.push(n, l);
    y += lh + gap;
  });
  const h = y - gap + pad, P = T.plate;
  node.addChild(plate(w, h, { r: P.r, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW }), ...lines);
  return { node, h };
}
