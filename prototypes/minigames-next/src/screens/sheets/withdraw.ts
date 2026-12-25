// «ВЫВОД ЗВЁЗД», what a tap on the stars opens (owner 2026-12-24: «сколько нужно для вывода и через сколько из 21 дня»): the stars won
// so far out of the least withdrawal with their bar, the state of the player's window, the terms under it, the buttons. Three states (the
// server's, services/game.ts `getWithdraw`): no window yet — it only explains; the window runs — the days left of its days, a bar of
// them, the day it opens (a clock on the last day); the days are over — the whole balance can be taken out at once (or, under
// the least withdrawal, what is missing). What else is asked (tries bought once, the stars still to play) is said from the window's first
// day. «ВЫВЕСТИ» asks for the stars and the sheet says that the request is taken: the owner sends them by hand, and until he
// does the sheet names the sum that waits. An answer lost on the way is looked up once the server is back. The numbers follow
// the wallet while the sheet is open; the window's days and the least withdrawal are the owner's settings.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { back, top } from "../../core/nav";
import { probeHook } from "../../core/probe";
import { sfx } from "../../core/sound";
import { haptic, openStarsRules } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { withdrawLook } from "../../design/parts/withdraw";
import { palette, touch } from "../../design/tokens";
import { glow, haloNight } from "../../fx/textures";
import { isUndecided } from "../../services/api";
import { DAY, getWallet, getWithdraw, onWallet, refresh, topupClosed, withdraw, withdrawFound } from "../../services/game";
import { dayMonth, isRtl, num, time } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { plate } from "../../ui/pixi/frames";
import { screenHit } from "../../ui/pixi/hit";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { LampButton, priceLamp } from "../../ui/pixi/lampButton";
import { Price, starLines } from "../../ui/pixi/starLine";
import { Sticker } from "../../ui/pixi/sticker";
import { Words } from "../../ui/intro/words";
import { Sheet, type SheetOpts } from "./base";
import { refuse, tk } from "./flows";
import { Bar, note, smallButton, tickSmall } from "./parts";
import { glintMark } from "../../ui/pixi/glint";
import { openShop, openTopup } from "../sheets";
import { Spare } from "./spare";

const W = withdrawLook.sheet, B = sheetsLook.layout.border;
/** whole days left (a part of a day counts as a day) */
export const daysLeft = (left: number): number => Math.ceil(left / DAY);

/** «wait»: no window, and a request the owner has not sent yet; «blocked»: enough stars, and a purchase or the wager is missing */
type Mode = "none" | "wait" | "run" | "ready" | "short" | "blocked" | "done";
/** the gold heading of a state */
const HEAD = { wait: "wd.wait", run: "wd.left", ready: "wd.can", short: "wd.need", blocked: "wd.wager", done: "wd.done" } as const;
const modeOf = (): Mode => {
  const w = getWithdraw();
  if (w.state === "none" && w.pending > 0) return "wait";
  if (w.state !== "ready") return w.state;
  if (getWallet().out < w.min) return "short";
  return w.needDeposit || w.wagerLeft > 0 ? "blocked" : "ready";
};

/** what the sheet says: only a change of it lays the lines out again (the wallet is told of every refresh) */
const shows = (): string => {
  const w = getWithdraw();
  return `${modeOf()} ${getWallet().out} ${getWallet().play} ${daysLeft(w.left)}/${w.days} ${w.min} ${w.needDeposit} ${w.wagerLeft} ${w.pending} ${w.left < DAY}`;
};

/** `festive`: the window of the last day (its own title and a line under the buttons). */
interface Opts { festive?: boolean }
const sheetOf = (o: Opts): SheetOpts => ({ title: o.festive ? tk("wd.festive", { n: getWithdraw().days }) : tk("wd.title"), tone: o.festive ? "legend" : "epic", home: true });

/** Opens the sheet in the state the window is in. */
export async function openWithdraw(o: Opts = {}): Promise<void> {
  return (o.festive ? withdrawOn(await Sheet.open(sheetOf(o)), o) : await withdrawSpare.open()).show();
}

/** the lines on the sheet: which rise in, how tall the panel is */
interface Lines { rows: Container[]; h: number }
/** The sheet's lines on `s`: `lay` puts them there for the state now, `show` opens the sheet with them. */
interface Laid { s: Sheet; lay: () => void; show: () => Promise<void> }
function withdrawOn(s: Sheet, o: Opts): Laid {
  const cx = s.bw / 2, cw = s.inner;
  let ticks: ((t: number) => void)[] = [];
  /** the bars of the lines, which fill up once the sheet is seen */
  let grows: (() => void)[] = [];
  let busy = false, done = 0, doneAt = 0;
  s.tick((t) => ticks.forEach((f) => f(t)));

  /** on the lowest screens which stars are spent first is said on the page of the terms */
  let spendApart = false;
  /** lays the lines out for the state now; returns the rows (they rise in on the first time) and the panel's height.
   *  `fold`: a low screen — the terms wait on the sheet's second page behind a small «УСЛОВИЯ ВЫВОДА»; `low`: the lowest ones,
   *  where the heading has no room of its own under the ribbon either; `least`: a phone lying on its side, where the stars won so far
   *  are only the line of what is missing, and what the terms say anyway is left to them */
  const build = (fold: boolean, low = false, least = false): Lines => {
    const mode: Mode = done ? "done" : modeOf();
    const w = getWithdraw(), stars = getWallet().out;
    spendApart = w.wagerLeft > 0 && (mode === "run" ? low : least && w.needDeposit);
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
      const sum = new Price(miss ? `${num(stars)} / ${num(w.min)}` : num(stars), "big"), bar = new Bar(cw);
      sum.position.set(cx, gy + W.big.h / 2);
      bar.position.set(B, gy + W.big.h + G.bar);
      if (isRtl()) {
        bar.scale.x *= -1;
        bar.x += cw;
      }
      grows.push(() => void bar.grow(w.min ? Math.min(1, stars / w.min) : 1));
      ticks.push((t) => bar.tick(t));
      block.addChild(sum, bar);
      if (head) y += W.head.top;
      add(block, bar.y + sheetsLook.bar.h, G.line);
      const own = getWallet().play;
      say([left, ...(own > 0 && !low ? [tk("stars.playOnly", { n: num(own) })] : [])]);
    };
    if (mode === "none" || mode === "run") goal(low ? null : tk("wd.saved"));
    /** the stars still to play stand big in the heading's place, or there is only a purchase to make */
    const wager = mode === "blocked" && w.wagerLeft > 0;
    if (mode === "none") say([tk("wd.none", { d: w.days })]);
    else if (mode === "blocked" && !wager) {
      const head = new Sticker({ text: tk("wd.blocked"), role: "head", fit: cw });
      head.position.set(cx, W.head.h / 2);
      if (!low) y += W.head.top;
      add(head, W.head.h);
      say([tk("wd.needDeposit")]);
    } else {
      // a gold heading over one big line
      const head = new Sticker({ text: tk(HEAD[mode as keyof typeof HEAD]), role: "head", fit: cw });
      head.position.set(cx, W.head.h / 2);
      const block = new Container({ label: "state" });
      block.addChild(head);
      if (mode !== "done" && !low) y += W.head.top;
      const bigY = W.head.h + W.big.gap + W.big.h / 2;
      if (mode === "run") {
        if (w.left < DAY) {
          const clock = new DigitClock("big", cw);
          clock.position.set(cx, bigY);
          clock.text = time(w.left);
          ticks.push(() => (clock.text = time(getWithdraw().left)));
          block.addChild(clock);
        } else {
          const big = new Sticker({ text: tk("wd.daysOf", { n: daysLeft(w.left), d: w.days }), role: "big", fit: cw });
          big.position.set(cx, bigY);
          block.addChild(big);
        }
      } else {
        const sum = wager ? w.wagerLeft : mode === "short" ? w.min - stars : mode === "done" ? done : mode === "wait" ? w.pending : stars;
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
        const price = new Price(num(sum), "big");
        price.position.set(cx, bigY);
        block.addChild(price);
      }
      add(block, W.head.h + W.big.gap + W.big.h, mode === "run" ? 0 : s.gap);
    }
    if (mode === "run") {
      const bar = dayBar(cw, w.days, w.days - daysLeft(w.left));
      bar.node.position.set(B, W.bar.top);
      ticks.push(bar.tick);
      grows.push(bar.grow);
      add(bar.node, W.bar.top + W.bar.h, 0);
      const d = note(tk("wd.opens", { date: dayMonth(new Date(Date.now() + w.left * 1000)) }), cw);
      d.position.set(cx, W.date.top + d.height / 2);
      add(d, W.date.top + d.height);
    }
    if (mode === "done" || mode === "wait") say([tk("wd.sent")]);
    if (mode === "wait") say([tk("wd.again")]);
    // what else is asked for the withdrawal: said from the first day, not once the days are over
    if (wager) say([...(spendApart ? [] : [tk("wd.spend")]), ...(w.needDeposit ? [tk("wd.needDeposit")] : [])]);
    else if (mode === "run" || mode === "short") say([
      ...(w.wagerLeft > 0 ? [tk("wd.wagerLeft", { n: num(w.wagerLeft) }), ...(spendApart ? [] : [tk("wd.spend")])] : []),
      ...(w.needDeposit && !(least && mode === "run") ? [tk("wd.needDeposit")] : []),
    ]);
    if (w.pending > 0 && mode !== "wait" && mode !== "done") say([tk("wd.pending", { n: num(w.pending) })]);

    // ---- the terms (not on the result, nor while it waits for the owner) ----
    const termed = mode !== "done" && mode !== "wait";
    if (termed && fold) {
      const b = smallButton(tk("wd.terms"), { kind: "cap", fit: cw });
      b.position.set(cx - b.w / 2, 0);
      pressable(b, openTerms);
      screenHit(b, { x: 0, y: 0, w: b.w, h: b.h }, { y: touch.gap / 2 }); // the lamp button stands close under it: the gap is shared by halves
      ticks.push((t) => tickSmall(b, t));
      add(b, b.h);
    } else if (termed) {
      const t = terms(cw, termTexts(w.days, w.min));
      t.node.position.set(B, W.terms.top - s.gap);
      add(t.node, W.terms.top - s.gap + t.h);
    }

    // ---- the buttons ----
    const slot = y;
    // folded on a wide panel, the two buttons stand side by side (start: «ВЫВЕСТИ»)
    const C = W.cta, row = fold && (mode === "ready" || (least && mode === "blocked")) && (cw - C.gap) / 2 >= (least ? W.fold.rowLeast : W.fold.rowMin), bw = row ? Math.min(C.w, (cw - C.gap) / 2) : Math.min(C.w, cw), btns: LampButton[] = [];
    const side = (isRtl() ? -1 : 1) * (bw + C.gap) / 2;
    const button = (text: string, short: string | undefined, violet: boolean, onTap: () => void): void => {
      const b = priceLamp(row && least ? (short ?? text) : text, bw, { short, violet, onTap, ...(fold && !row ? { h: W.fold.btnH } : {}) });
      const at = row && btns.length ? y - b.h : y + (btns.length ? C.gap : C.top);
      b.position.set(row ? cx + (btns.length ? side : -side) : cx, at + b.h / 2);
      s.content.addChild(b);
      btns.push(b);
      y = at + b.h;
      ticks.push((t) => b.update(t));
    };
    if (mode === "ready") {
      button(tk("wd.go", { n: num(stars) }), tk("wd.go.short"), false, () => void take());
      button(tk("wd.play"), tk("wd.play.short"), true, () => s.close());
    } else if (mode === "blocked") {
      // only bought tries (or bought stars) count
      const closed = topupClosed();
      if (closed || w.needDeposit || getWallet().play < w.wagerLeft) {
        const word = tk(closed ? "wd.buyTries" : "wd.topup");
        button(word, closed && least ? tk("shop.title") : word, false, () => {
          s.close();
          // paid: the window comes back and says what is left (its lines follow the numbers)
          void (closed ? openShop({ money: w.needDeposit }) : openTopup()).then((went) => went && void openWithdraw(o));
        });
        button(tk("wd.play"), tk("wd.play.short"), true, () => s.close());
      } else {
        button(tk("wd.play"), tk("wd.play.short"), false, () => s.close());
      }
    } else if (mode === "short") button(tk("wd.play"), tk("wd.play.short"), true, () => s.close());
    else if (mode === "done") button(tk("deck.toWheel"), tk("deck.toWheel.short"), false, () => {
      if (performance.now() - doneAt < W.done.lock * 1000) return;
      s.close();
      if (top()?.id === "profile") back();
    });
    else button(tk("wd.ok"), undefined, true, () => s.close());
    y += C.bottom;
    const below: Container[] = [...btns];
    if (o.festive && mode === "ready") {
      const a = note(tk("wd.always"), cw);
      a.position.set(cx, y + W.after.top + a.height / 2);
      s.content.addChild(a);
      below.push(a);
      y += W.after.top + a.height;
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
    const w = getWithdraw(), texts = [...termTexts(w.days, w.min), ...(spendApart ? [tk("wd.spend")] : [])], page = new Container({ label: "terms" }), P = W.terms.low;
    // on the lowest screens the plate is set smaller until the page fits (its ribbon and cross stood over the top)
    let k = 1, t = terms(s.inner, texts);
    const tall = (): number => s.top + t.h * k + W.terms.page + B;
    while (tall() > s.maxH && k > P.min) {
      t.node.destroy({ children: true, context: true });
      k = Math.max(P.min, k - P.step);
      t = terms(s.inner / k, texts);
    }
    t.node.scale.set(k);
    t.node.position.set(B, s.top);
    page.addChild(t.node);
    s.page(page, tall(), tk("wd.terms"));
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
    doneAt = performance.now();
    haptic("win");
    sfx("money");
    rebuild();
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
  const show = (): Promise<void> => {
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
    void refresh().catch(() => undefined);
    return s.done;
  };
  return { s, lay: layNow, show };
}

/** The sheet is kept ready for what it says now: its sums and lines are other pictures after a win, a purchase, a day of the window. */
export const withdrawSpare = new Spare<Laid>({
  opts: () => sheetOf({}),
  says: () => `${shows()} ${topupClosed()}`,
  begin: (s) => withdrawOn(s, {}),
  warm: (l) => warmParts(l.s.inner),
  lay: (l) => [l.lay],
});
probeHook("withdraw", () => ({ made: withdrawSpare.made }));

/** What the lines are made of, a step each: the terms' small letters, the big sum, the heading, the bars, the buttons. */
function warmParts(inner: number): Step[] {
  const stand = new Container({ label: "wdStand" }), bw = Math.min(W.cta.w, inner), w = getWithdraw();
  const once = (make: () => Container) => (): void => {
    const c = make();
    drawAhead(c, stand);
    c.destroy({ children: true, context: true });
  };
  return [
    once(() => terms(inner, termTexts(w.days, w.min)).node),
    once(() => new Price(`${num(getWallet().out)} / ${num(w.min)}`, "big")),
    once(() => new Sticker({ text: tk("wd.saved"), role: "head", fit: inner })),
    once(() => dayBar(inner, w.days, 0).node),
    once(() => priceLamp(tk("wd.go", { n: num(getWallet().out) }), bw, { short: tk("wd.go.short") })),
    once(() => new LampButton(tk("wd.play"), bw, { short: tk("wd.play.short"), violet: true })),
    () => stand.destroy(),
  ];
}

/** The bar of the window's days: the sheets' bar (a dark capsule, the gold jelly with its running stripes) filled up to
 *  today, thin notches between the days, a glint twinkling on the fill's end (today). Right to left it fills from the right. */
function dayBar(w: number, days: number, gone: number): { node: Container; tick: (t: number) => void; grow: () => void } {
  const R = W.bar, K = sheetsLook.bar, node = new Container({ label: "dayBar" });
  const bar = new Bar(w), run = w - K.edge, lit = Math.min(days, gone + 1);
  node.addChild(bar);
  for (let k = 1; k < days; k++) {
    const n = plate(R.notch.w, K.fillH, { fill: k < lit ? R.notch.on : R.notch.off, alpha: k < lit ? R.notch.onAlpha : R.notch.offAlpha, r: R.notch.w / 2 });
    n.anchor.set(0.5, 0);
    n.position.set(K.fillInset + (run * k) / days, K.fillInset);
    node.addChild(n);
  }
  const end = K.fillInset + (run * lit) / days;
  const glint = glintMark(R.glint.size, R.glint.lag);
  glint.position.set(end - R.glint.in, K.h / 2);
  glint.alpha = 0;
  node.addChild(glint);
  const p = (run * lit) / days / (run + K.fillGrow);
  const grow = (): void => void bar.grow(p).eventCallback("onComplete", () => void (glint.alpha = 1));
  if (isRtl()) {
    node.scale.x *= -1;
    node.pivot.x = w;
  }
  return { node, tick: (t) => (bar.tick(t), glint.tick(t)), grow };
}

const termTexts = (d: number, min: number): string[] => [tk("wd.term1", { d }), tk("wd.term2", { d }), tk("wd.term3", { min: num(min) }), tk("wd.term4"), tk("wd.term5")];

/** The terms: a dark plate with numbered lines (the window's days and the least withdrawal from the settings). A line
 *  with a link («_правилах Telegram_») is laid by Words: its link opens Telegram's rules on the 21 days. */
export function terms(w: number, texts: readonly string[]): { node: Container; h: number } {
  const T = W.terms, node = new Container({ label: "terms" }), rtl = isRtl();
  const wrap = w - 2 * T.pad - T.num;
  let y = T.pad;
  const lines: Container[] = [];
  texts.forEach((text, i) => {
    const n = label(`${i + 1}.`, "hot", { align: rtl ? "right" : "left" });
    if (text.includes("_")) {
      const words = new Words(text, openStarsRules), b = words.layout(wrap);
      n.position.set(rtl ? w - T.pad : T.pad, y + n.height / 2);
      // Words centres its block on x = 0, its first line's middle at line / 2: the block's top is the line's top
      words.position.set(rtl ? w - T.pad - T.num - b.w / 2 : T.pad + T.num + b.w / 2, y);
      lines.push(n, words);
      y += b.h + T.gap;
      return;
    }
    // a sum has the game's star, not the letters' one
    const starred = text.includes("★") ? starLines(text, "text", wrap, rtl ? 1 : 0) : null;
    const l = starred ?? label(text, "text", { align: rtl ? "right" : "left", wrap }), lh = l.height;
    n.position.set(rtl ? w - T.pad : T.pad, y + n.height / 2);
    l.position.set(rtl ? w - T.pad - T.num : T.pad + T.num, starred ? y : y + lh / 2);
    lines.push(n, l);
    y += lh + T.gap;
  });
  const h = y - T.gap + T.pad, P = T.plate;
  node.addChild(plate(w, h, { r: P.r, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW }), ...lines);
  return { node, h };
}
