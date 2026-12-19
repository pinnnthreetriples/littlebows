// THE STAKING SCREEN (owner 2026-12-19): back, the «СТЕЙКИНГ» ribbon, the vault (income dripping on a rolling counter,
// «ЗАБРАТЬ», the balance, the stars at work and earned in its pockets), the word «ПУСТЬ ЗВЁЗДЫ РАБОТАЮТ» (stars can be
// taken out only after the withdrawal's days: let them earn meanwhile, but keep a part for the games), the two plans
// (flexible; locked for 30–120 days, the yield in stars) and the player's stakes with their own income and days left. One tall page under the profile's backdrop, scrolled as the profile is (drag with inertia,
// wheel). The data is services/staking.ts (a local simulation until the server has staking).
import gsap from "gsap";
import { Container, Rectangle, type FederatedPointerEvent } from "pixi.js";
import type { Scene } from "../core/nav";
import { back, top } from "../core/nav";
import { acquire, release } from "../core/assets";
import { onFrame } from "../core/loop";
import { onCancel } from "../core/pointer";
import { scrolls } from "../core/probe";
import { haptic } from "../core/telegram";
import type { Layout } from "../core/layout";
import { layout, onLayout } from "../core/viewport";
import { profileLook } from "../design/parts/profile";
import { stakingLook } from "../design/parts/staking";
import { ease } from "../design/tokens";
import { Emitter, sparks } from "../fx/particles";
import { getWallet, onWallet, type Wallet } from "../services/game";
import { num, onLang, t as tr } from "../services/i18n";
import { claim, doneOf, list, lockPer100, onStaking, planOf, PLANS, SUGGEST_DAYS, totals, unstake, withdrawDays, type Plan, type Position } from "../services/staking";
import { backArrow, type BackArrow } from "../ui/pixi/back";
import { Backdrop } from "../ui/pixi/backdrop";
import { panel, plate, type Frame } from "../ui/pixi/frames";
import { label, pic, pressable } from "../ui/pixi/kit";
import { Ribbon } from "../ui/pixi/ribbon";
import { Price, StarLine } from "../ui/pixi/starLine";
import { Sticker } from "../ui/pixi/sticker";
import { openStake } from "./sheets/stake";
import { planCard, stakeRow, vault, type Anim, type PlanCard, type StakeRow, type Vault } from "./staking/parts";

/** the stars of the empty card's example («500 ★ на 60 дней») */
const EXAMPLE = 500; // not-look: an amount of stars
/** the income at the moment the player left the screen (in this run of the game): on the way back the vault tells what
 *  dripped meanwhile; null before the first visit, when everything waiting to be taken counts */
let leftEarned: number | null = null;

const PL = profileLook.layout, PM = profileLook.motion, L = stakingLook.layout, M = stakingLook.motion;

export function stakingScene(): Scene {
  return new Staking();
}

interface Card { wrap: Container; inner: Container; frame: Frame }
function card(h: number, border: number): Card {
  const wrap = new Container({ label: "card" }), inner = new Container({ label: "cardInner" });
  const frame = panel(0, h, border);
  inner.addChild(frame);
  wrap.addChild(inner);
  return { wrap, inner, frame };
}

class Staking implements Scene {
  id = "staking";
  budget = "lobby" as const;
  root = new Container({ label: "staking" });
  private bd!: Backdrop;
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private col = new Container({ label: "column" });
  private head = new Container({ label: "header" });
  private backBtn!: BackArrow;
  private ribbon!: Ribbon;
  private ribbonWrap = new Container({ label: "ribbonWrap" });
  private vaultCard!: Card;
  private vault!: Vault;
  private plansHead = new Sticker({ text: " ", role: "head" });
  // the word under it: why stake (the stars wait for their withdrawal anyway) and the reminder to keep some for the games
  private promo = new Container({ label: "promo" });
  private promoKey = "";
  private promoH = 0;
  private plans: { c: Card; p: PlanCard }[] = [];
  private mineHead = new Sticker({ text: " ", role: "head" });
  /** «всего заработано 341 ★» under «МОИ ВКЛАДЫ» */
  private total = new StarLine(" ", "line", { align: 0.5 });
  private totalShown = -1;
  private mineCard!: Card;
  private rows: StakeRow[] = [];
  private rowBox = new Container({ label: "rows" });
  private empty = label(" ", "text", { align: "center", wrap: L.mine.empty.wrap });
  private fly = new Container({ label: "fly" });
  /** sparks over a stake whose term just ended */
  private fx = new Emitter(true);
  /** terms that are over, as last counted: one more ends while the screen is open → it is celebrated */
  private doneN = -1;
  private anims: Anim[] = [];
  private built = false;
  private L!: Layout;
  private cw = 0;
  private contentH = 0;
  private mineY = 0;
  private stops: (() => void)[] = [];
  private tl: gsap.core.Timeline | null = null;
  private readAt = 0;
  /** claimed stars are on their way: the balance waits for them before it counts up */
  private flying = false;
  private shownStars = -1;
  private count = { v: 0 };
  // scrolling (as the profile's)
  private scroll = 0;
  private target: number | null = null;
  private vel = 0;
  private dragging = false;
  private moved = false;
  private dragY = 0;
  private dragScroll = 0;
  private lastY = 0;
  private lastT = 0;
  private stopCancel: (() => void) | null = null;

  async prepare(): Promise<void> {
    await acquire("home", "staking");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.bd = new Backdrop();
    this.backBtn = backArrow(() => !this.moved && back());
    this.ribbon = new Ribbon(tr("stake.title"), "legend", PL.ribbon.scale);
    this.ribbonWrap.addChild(this.ribbon);
    this.head.addChild(this.backBtn, this.ribbonWrap);
    // the vault
    this.vaultCard = card(L.vault.h, L.vault.border);
    this.vault = vault(() => !this.moved && this.claim(), () => !this.moved && this.toPlans());
    this.vaultCard.inner.addChild(this.vault.root);
    // the plans
    for (const plan of PLANS) {
      const c = card(L.plan.h, L.plan.border), p = planCard(plan, () => !this.moved && this.put(plan));
      c.inner.addChild(p.root);
      this.plans.push({ c, p });
      this.anims.push(...p.anims);
    }
    // the stakes
    this.mineCard = card(0, L.mine.border);
    this.mineCard.inner.addChild(this.rowBox, this.empty);
    // no stakes yet: the card's example opens the locked plan on the suggested term
    pressable(this.empty, () => !this.moved && this.put(planOf("lock"), EXAMPLE));
    this.col.addChild(this.head, this.vaultCard.wrap, this.plansHead, this.promo, ...this.plans.map((x) => x.c.wrap), this.mineHead, this.total, this.mineCard.wrap);
    this.page.addChild(this.col);
    this.root.addChild(this.bd, this.page, this.fly, this.fx);
    this.anims.push(...this.vault.anims);
    this.root.eventMode = "static";
    this.root.on("pointerdown", this.down);
    this.root.on("globalpointermove", this.move);
    this.root.on("pointerup", this.up);
    this.root.on("pointerupoutside", this.up);
    this.stops.push(onLayout((l) => this.place(l)));
    this.place(layout());
  }

  // ------------------------------------------------------------------ layout
  private place(l: Layout): void {
    this.L = l;
    const W = l.width, H = l.height, was = this.cw, cw = (this.cw = l.column.w);
    this.col.position.set(l.column.x, l.safe.top);
    this.bd.resize(W, H);
    this.root.hitArea = new Rectangle(0, 0, W, H);
    this.head.y = PL.topPad;
    this.backBtn.position.set(l.rtl ? cw - PL.back.x : PL.back.x, PL.back.y);
    this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    const rk = Math.min(PL.ribbon.scale, (cw - 2 * PL.ribbon.free) / PL.ribbon.w);
    this.ribbon.scale.set(rk);
    this.ribbonWrap.position.set(cw / 2 - (PL.ribbon.w * rk) / 2, PL.ribbon.top - PL.topPad);
    // the vault
    const V = this.vaultCard;
    V.wrap.y = L.vault.y;
    V.frame.resize(cw, L.vault.h);
    this.vault.setW(cw);
    // the plans: two columns, the gutter between them
    let y = L.vault.y + L.vault.h + L.head.gap;
    this.plansHead.position.set(cw / 2, y);
    this.plansHead.setFit(cw);
    y += L.head.below;
    this.promo.y = y;
    this.placePromo();
    y += this.promoH + L.promo.below;
    const cols = L.plan.cols, pw = (cw - (cols - 1) * l.gutter) / cols;
    this.plans.forEach(({ c, p }, i) => {
      const col = l.rtl ? cols - 1 - (i % cols) : i % cols;
      c.frame.resize(pw, L.plan.h);
      c.wrap.position.set(col * (pw + l.gutter), y + Math.floor(i / cols) * (L.plan.h + l.gutter));
      p.setW(pw);
    });
    const rowsN = Math.ceil(this.plans.length / cols);
    y += rowsN * L.plan.h + (rowsN - 1) * l.gutter + L.head.gap;
    this.mineHead.position.set(cw / 2, y);
    this.mineHead.setFit(cw);
    this.total.position.set(cw / 2, y + L.mine.total.dy);
    this.mineY = y + L.mine.total.dy + L.mine.total.below;
    this.mineCard.wrap.y = this.mineY;
    if (was !== cw) this.renderRows(false);
    else this.layoutRows();
  }

  /** The word under the vault, the player's own (owner 2026-12-19: stars wait for their withdrawal anyway, let them work,
   *  but keep a part for the games). Three cases: stars lying idle on the balance (what they would bring on the example
   *  term, big), all of them at work already, none at all. Its title, the pocket with its lines; made again when its
   *  words, numbers or the width change. */
  private placePromo(): void {
    const P = L.promo, cw = this.cw, inner = cw - 2 * P.pad, bal = getWallet().stars, staked = totals().staked;
    const days = withdrawDays(), state = bal >= planOf("lock").min ? "idle" : staked > 0 ? "busy" : "none";
    const gain = Math.floor((bal * lockPer100(SUGGEST_DAYS)) / 100);
    const title = tr(state === "idle" ? "stake.idleTitle" : state === "busy" ? "stake.busyTitle" : "stake.promoTitle");
    const words = state === "idle" ? tr("stake.idleText", { n: days, d: SUGGEST_DAYS }) : tr(state === "busy" ? "stake.busyText" : "stake.noneText", { n: days });
    const games = state === "none" ? "" : tr("stake.promoGames"), key = [cw, title, words, gain, games].join("|");
    if (key === this.promoKey) return;
    this.promoKey = key;
    this.plansHead.text = title;
    for (const c of this.promo.removeChildren()) c.destroy({ children: true });
    const text = label(words, "text", { align: "center", wrap: inner }), hot = label(games, "hot", { align: "center", wrap: inner });
    let y = P.pad + text.height / 2;
    text.position.set(cw / 2, y);
    y += text.height / 2 + P.gap;
    const parts: Container[] = [text];
    if (state === "idle") {
      const big = new Price("+" + num(gain), "num");
      big.position.set(cw / 2, y + P.gain / 2);
      parts.push(big);
      y += P.gain + P.gap;
    }
    // nothing to keep for the games when there is nothing at all: the reminder goes
    if (games) {
      hot.position.set(cw / 2, y + hot.height / 2);
      parts.push(hot);
      y += hot.height;
    } else {
      hot.destroy();
      y -= P.gap;
    }
    const h = (this.promoH = Math.ceil(y + P.pad));
    this.promo.addChild(plate(cw, h, { r: P.r, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW }), ...parts);
  }

  private layoutRows(): void {
    const Mi = L.mine, R = Mi.row;
    let y = 0;
    for (const r of this.rows) {
      r.root.y = y;
      y += R.h + R.gap;
    }
    const body = this.rows.length ? y - R.gap : Mi.empty.h;
    this.rowBox.position.set(Mi.padX, Mi.padTop);
    this.empty.visible = !this.rows.length;
    this.empty.position.set(this.cw / 2, Mi.padTop + Mi.empty.h / 2);
    this.mineCard.frame.resize(this.cw, Mi.padTop + body + Mi.padB);
    this.contentH = this.mineY + Mi.padTop + body + Mi.padB + PL.bottomPad + (this.L?.safe.bottom ?? 0) + (this.L?.safe.top ?? 0);
  }

  /** the stakes drawn again (a new width, a stake put or taken out); `fresh`: that one slides in */
  private renderRows(animate: boolean, fresh?: number): void {
    for (const r of this.rows) r.root.destroy({ children: true });
    this.rows = [];
    const w = this.cw - 2 * L.mine.padX, now = Date.now();
    const all = list(), over = all.filter((p) => doneOf(p, now));
    this.doneN = over.length;
    for (const p of [...over, ...all.filter((p) => !over.includes(p))]) {
      const r = stakeRow(p, w, (x) => !this.moved && this.out(x));
      r.update(now);
      this.rowBox.addChild(r.root);
      this.rows.push(r);
      if (animate && p.id === fresh) gsap.from(r.root, { alpha: 0, y: r.root.y + M.rowIn.dy, duration: M.rowIn.duration, ease: ease.pop });
    }
    this.layoutRows();
  }

  private get maxScroll(): number {
    return Math.max(0, this.contentH - (this.L?.height ?? 0));
  }

  // ------------------------------------------------------------------ texts and numbers
  private texts = (): void => {
    this.ribbon.setText(tr("stake.title"));
    this.promoKey = "";
    this.totalShown = -1;
    if (this.L) this.place(this.L);
    this.mineHead.text = tr("stake.mine");
    this.empty.text = tr("stake.emptyEx", { n: num(Math.floor((EXAMPLE * lockPer100(SUGGEST_DAYS)) / 100)) });
    this.vault.texts();
    for (const { p } of this.plans) p.texts();
    this.showStars(getWallet(), false);
    this.readNow(false);
    this.renderRows(false);
  };

  private showStars(w: Wallet, bump: boolean): void {
    if (this.shownStars < 0 || !bump) {
      this.count.v = w.stars;
      this.vault.bal.text = num(w.stars);
      this.vault.fitBal();
    } else if (w.stars !== this.shownStars) {
      gsap.killTweensOf(this.count);
      let last = -1;
      gsap.to(this.count, {
        v: w.stars, duration: PM.count.duration, ease: ease.out,
        onUpdate: () => {
          const v = Math.round(this.count.v);
          if (v === last) return;
          this.vault.bal.text = num((last = v));
        },
        // fitted to its pocket once it stops (fitting on the way would cut the bump short)
        onComplete: () => this.vault.fitBal(),
      });
      const k = this.vault.bal.scale.x;
      gsap.fromTo(this.vault.bal.scale, { x: k * M.claim.bump, y: k * M.claim.bump }, { x: k, y: k, duration: M.claim.bumpDuration, ease: ease.popStrong, overwrite: true });
    }
    this.shownStars = w.stars;
  }

  private readNow(roll: boolean): void {
    const now = Date.now(), s = totals(now);
    this.vault.show(s.income, s.staked, s.perDay, roll);
    const earned = Math.floor(s.earned);
    if (earned !== this.totalShown) {
      this.totalShown = earned;
      this.total.text = tr("stake.total", { n: num(earned) });
      // nothing earned yet: no line «всего заработано 0 ★»
      this.total.visible = earned > 0;
    }
    for (const r of this.rows) r.update(now);
    // a term ended while the screen is open: its row moves to the top, glowing, with sparks over it
    if (this.doneN >= 0 && list().filter((p) => doneOf(p, now)).length > this.doneN) {
      this.renderRows(false);
      this.celebrate();
    }
  }

  private celebrate(): void {
    const r = this.rows[0];
    if (!r) return;
    haptic("win");
    const p = this.fx.toLocal(r.root.toGlobal({ x: (this.cw - 2 * L.mine.padX) / 2, y: L.mine.row.h / 2 }));
    sparks(this.fx, p.x, p.y, M.pop.sparks);
    gsap.fromTo(r.root, { alpha: 0 }, { alpha: 1, duration: M.rowIn.duration, ease: ease.out });
  }

  /** a short line rising from a point of the screen and fading («+3 ★» at the balance, «Пока тебя не было…» at the counter) */
  private pop(text: string, at: { x: number; y: number }, hold = 0): void {
    const P = M.pop, s = new Container({ label: "pop" }), line = new StarLine(text, "good", { align: 0.5 });
    // on its dark pill: the line stays legible over the gold coins
    const w = Math.ceil(line.textWidth + 2 * P.padX), bg = plate(w, P.h, { r: P.h / 2, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW });
    bg.position.set(-w / 2, -P.h / 2);
    s.addChild(bg, line);
    s.position.copyFrom(this.fly.toLocal(at));
    this.fly.addChild(s);
    gsap.fromTo(s, { alpha: 0 }, { alpha: 1, duration: P.duration / 4, ease: ease.out });
    gsap.to(s, { y: s.y - P.dy, alpha: 0, delay: hold, duration: P.duration, ease: ease.out, onComplete: () => s.destroy() });
  }

  // ------------------------------------------------------------------ actions
  private put(plan: Plan, want?: number): void {
    haptic("press");
    void openStake(plan, want);
  }

  /** «ВЫБРАТЬ ТАРИФ»: the page glides to the plans */
  private toPlans(): void {
    haptic("press");
    this.target = this.clamp(this.plansHead.y - L.head.gap);
    this.vel = 0;
  }

  /** «ЗАБРАТЬ»: the whole stars of the income go to the balance, flying from the button to its star */
  private claim(): void {
    this.flying = true;
    const n = claim();
    if (!n) return void (this.flying = false);
    haptic("win");
    const C = M.claim, from = this.fly.toLocal(this.vault.root.toGlobal(this.vault.from)), to = this.fly.toLocal(this.vault.bal.star.getGlobalPosition());
    const count = Math.min(C.n, n);
    for (let i = 0; i < count; i++) {
      const s = pic("rb_star", C.size);
      s.position.set(from.x + (Math.random() * 2 - 1) * C.spread, from.y);
      this.fly.addChild(s);
      const p = { k: 0 }, x0 = s.x, y0 = s.y, cx = (x0 + to.x) / 2 + (Math.random() * 2 - 1) * C.spread, cy = Math.min(y0, to.y) - C.arc;
      gsap.to(p, {
        k: 1, duration: C.duration, delay: i * C.stagger, ease: ease.in,
        onUpdate: () => {
          const k = p.k, u = 1 - k;
          s.position.set(u * u * x0 + 2 * u * k * cx + k * k * to.x, u * u * y0 + 2 * u * k * cy + k * k * to.y);
          s.scale.set((C.size / s.texture.width) * (1 - k * C.shrink));
        },
        onComplete: () => {
          s.destroy();
          if (i !== count - 1) return;
          this.flying = false;
          this.showStars(getWallet(), true);
          this.pop(`+${num(n)} ★`, this.vault.bal.getGlobalPosition());
        },
      });
    }
  }

  /** a stake's own button: the flexible one taken out, a term that is over taken back */
  private out(p: Position): void {
    if (!unstake(p.id)) return;
    haptic("win");
  }

  // ------------------------------------------------------------------ scrolling
  private down = (e: FederatedPointerEvent): void => {
    this.dragging = true;
    this.moved = false;
    this.stopCancel?.();
    this.stopCancel = onCancel(e.pointerId, () => {
      this.vel = 0;
      this.up();
    });
    this.target = null;
    this.vel = 0;
    this.dragY = this.lastY = e.global.y;
    this.dragScroll = this.scroll;
    this.lastT = performance.now();
  };
  private move = (e: FederatedPointerEvent): void => {
    if (!this.dragging) return;
    const dy = e.global.y - this.dragY, S = PM.scroll;
    if (!this.moved && Math.abs(dy) > S.slop) this.moved = true;
    if (!this.moved) return;
    this.scroll = this.clamp(this.dragScroll - dy);
    const now = performance.now(), dt = Math.max(1, now - this.lastT) / 1000;
    this.vel = this.vel * S.velSmooth + ((this.lastY - e.global.y) / dt) * (1 - S.velSmooth);
    this.lastY = e.global.y;
    this.lastT = now;
  };
  private up = (): void => {
    this.dragging = false;
  };
  private wheel = (e: WheelEvent): void => {
    if (top()?.id !== this.id) return;
    const unit = e.deltaMode === 1 ? PM.scroll.unit.line : PM.scroll.unit.px;
    this.target = this.clamp((this.target ?? this.scroll) + e.deltaY * unit);
    this.vel = 0;
  };
  private clamp = (v: number): number => Math.min(this.maxScroll, Math.max(0, v));

  // ------------------------------------------------------------------ frame
  private frame = (dtMs: number, now: number): void => {
    const dt = dtMs / 1000, t = now / 1000, S = PM.scroll;
    this.bd.update(t);
    this.fx.step(dtMs);
    if (this.target !== null && !this.dragging) {
      this.scroll += (this.target - this.scroll) * (1 - Math.exp(-dt * S.follow));
      if (Math.abs(this.target - this.scroll) < 1) {
        this.scroll = this.target;
        this.target = null;
      }
    } else if (!this.dragging && Math.abs(this.vel) > S.minVel) {
      this.scroll = this.clamp(this.scroll + this.vel * dt);
      this.vel *= Math.exp(-dt * S.decay);
      if (this.scroll <= 0 || this.scroll >= this.maxScroll) this.vel = 0;
    }
    this.scroll = this.clamp(this.scroll);
    this.page.y = -Math.round(this.scroll);
    this.ribbon.update(t);
    // the income is read a few times a second: the counters change only when their digits do
    if (t - this.readAt >= M.read) {
      this.readAt = t;
      this.readNow(true);
    }
    // what is off the screen is not animated (the vault high up, the rows far down)
    const H = this.L.height, top_ = this.col.y + this.page.y;
    const vis = (y: number, h: number): boolean => top_ + y + h > 0 && top_ + y < H;
    if (vis(L.vault.y, L.vault.h)) for (const a of this.vault.anims) a(t, now);
    this.plans.forEach(({ c, p }) => {
      if (vis(c.wrap.y, L.plan.h)) for (const a of p.anims) a(t, now);
    });
    for (const r of this.rows) {
      const shown = vis(this.mineY + L.mine.padTop + r.root.y, L.mine.row.h);
      r.root.visible = shown;
      if (shown) for (const a of r.anims) a(t, now);
    }
  };

  // ------------------------------------------------------------------ life
  private entrance(): void {
    // an entrance cut short (a quick way back and in again) ends where it was going: its parts are not left halfway
    this.tl?.progress(1).kill();
    const tl = (this.tl = gsap.timeline());
    const E = PM.head, C = PM.cards;
    [this.backBtn, this.ribbonWrap].forEach((c, i) => tl.from(c, { y: c.y + E.dy, alpha: 0, duration: E.duration, ease: ease.pop }, i * E.stagger));
    const parts = [this.vaultCard.inner, this.plansHead, this.promo, ...this.plans.map((x) => x.c.inner), this.mineHead, this.total, this.mineCard.inner];
    parts.forEach((c, i) => tl.from(c, { y: c.y + C.dy, alpha: 0, duration: C.duration, ease: ease.pop }, C.delay + i * C.stagger));
  }

  enter(): void {
    this.texts();
    this.stops.push(
      onWallet((w) => {
        if (!this.flying) this.showStars(w, false);
        // the word under the vault tells what the balance could bring: its height may change
        this.place(this.L);
      }),
      onStaking(() => {
        this.place(this.L);
        const fresh = list()[0]?.id;
        this.renderRows(true, fresh);
        this.readNow(false);
      }),
      onLang(this.texts),
      onFrame(this.frame),
    );
    window.addEventListener("wheel", this.wheel, { passive: true });
    this.stops.push(() => window.removeEventListener("wheel", this.wheel));
    this.scroll = 0;
    this.target = null;
    this.vel = 0;
    this.readAt = 0;
    this.entrance();
    // what dripped while the player was away, told over the counter once the page has come in
    const s = totals(), away = Math.floor(leftEarned === null ? s.income : s.earned - leftEarned);
    if (away >= 1) {
      const C = PM.cards, call = gsap.delayedCall(C.delay + C.duration, () => this.pop(tr("stake.away", { n: num(away) }), this.vault.root.toGlobal({ x: this.cw / 2, y: L.vault.odo.y - M.pop.at }), M.pop.hold));
      this.stops.push(() => call.kill());
    }
  }

  leave(): void {
    leftEarned = totals().earned;
    for (const s of this.stops.splice(1)) s();
    this.tl?.progress(1).kill();
    gsap.killTweensOf(this.count);
    this.flying = false;
    for (const c of this.fly.removeChildren()) {
      gsap.killTweensOf(c);
      c.destroy();
    }
    release("home", "staking");
  }

  dispose(): void {
    this.leave();
    for (const s of this.stops.splice(0)) s();
    this.root.destroy({ children: true, context: true });
  }
}
