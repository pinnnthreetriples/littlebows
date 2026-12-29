// THE STAKING SCREEN (owner 2026-12-19: «максимально просто»): back, the «СТЕЙКИНГ» ribbon, the vault (income dripping
// on a rolling counter, the speed a day, «ЗАБРАТЬ» and the green «+» that puts more stars in; in its pockets the two
// accounts, to play with and to take out (the income goes there), and the stake) and under it one line of how it works and «ВЕРНУТЬ НА ИГРОВОЙ». One flexible stake, no plans, no list.
// Scrolled as the profile is where the screen is short (drag with inertia, wheel). The data is services/staking.ts (a
// local simulation until the server has staking).
import gsap from "gsap";
import { Container, Rectangle, type FederatedPointerEvent } from "pixi.js";
import type { Scene } from "../core/nav";
import { back, top } from "../core/nav";
import { acquire, release } from "../core/assets";
import { onFrame, setIdle } from "../core/loop";
import { onCancel } from "../core/pointer";
import { scrolls } from "../core/probe";
import { sfx } from "../core/sound";
import { haptic } from "../core/telegram";
import type { Layout } from "../core/layout";
import { layout, onLayout } from "../core/viewport";
import { profileLook } from "../design/parts/profile";
import type { ArtName } from "../design/art";
import { sheetsLook } from "../design/parts/sheets";
import { stakingLook } from "../design/parts/staking";
import { ease } from "../design/tokens";
import { getWallet, onWallet, telegramOnly, type Wallet } from "../services/game";
import { num, onLang, t as tr } from "../services/i18n";
import { claim, free, lockedList, onStaking, perDayOf, termIncome, totals } from "../services/staking";
import { ownArrow, type BackArrow } from "../ui/pixi/back";
import { Backdrop } from "../ui/pixi/backdrop";
import { panel, plate, type Frame } from "../ui/pixi/frames";
import { label, pic, pressable } from "../ui/pixi/kit";
import { Ribbon } from "../ui/pixi/ribbon";
import { Price, StarLine } from "../ui/pixi/starLine";
import { openTelegramOnly } from "./sheets";
import { openStake, type StakeWay } from "./sheets/stake";
import { openStakeIntro } from "./sheets/stakeIntro";
import { Bar, smallButton, tickSmall, type SmallButton } from "./sheets/parts";
import { speedWord, vault, type Vault } from "./staking/parts";

/** the income at the moment the player left the screen (in this run of the game): on the way back the vault tells what
 *  dripped meanwhile; null before the first visit, when everything waiting to be taken counts */
let leftEarned: number | null = null;
/** the window that tells why stake was shown in this run of the game (it opens once, on the first visit) */
let introShown = false;
/** the first «ЗАБРАТЬ» of this run of the game said where the income goes (to the account that can be taken out) */
let toldOut = false;

const PL = profileLook.layout, PM = profileLook.motion, L = stakingLook.layout, M = stakingLook.motion;
const DAY = 86_400_000; // not-look: a day in ms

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
  root = new Container({ label: "staking" });
  private bd!: Backdrop;
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private col = new Container({ label: "column" });
  private head = new Container({ label: "header" });
  private backBtn: BackArrow | null = null;
  private ribbon!: Ribbon;
  private ribbonWrap = new Container({ label: "ribbonWrap" });
  private vaultCard!: Card;
  private vault!: Vault;
  /** under the vault: the player's stakes, a row each (`layFoot`) */
  private foot = new Container({ label: "foot" });
  private footKey = "";
  private footTicks: ((t: number) => void)[] = [];
  private outBtn: SmallButton | null = null;
  private fly = new Container({ label: "fly" });
  private built = false;
  private L!: Layout;
  private cw = 0;
  private contentH = 0;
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
    this.backBtn = ownArrow(() => !this.moved && back(false, true));
    this.ribbon = new Ribbon(tr("stake.title"), "legend", PL.ribbon.scale);
    this.ribbonWrap.addChild(this.ribbon);
    this.head.addChild(...(this.backBtn ? [this.backBtn] : []), this.ribbonWrap);
    // the vault
    this.vaultCard = card(L.vault.h, L.vault.border);
    this.vault = vault(() => !this.moved && this.claim(), () => !this.moved && this.put("in"));
    this.vaultCard.inner.addChild(this.vault.root);
    this.col.addChild(this.head, this.vaultCard.wrap, this.foot);
    this.page.addChild(this.col);
    this.root.addChild(this.bd, this.page, this.fly);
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
    const W = l.width, H = l.height, cw = (this.cw = l.column.w);
    this.col.position.set(l.column.x, l.safe.top);
    this.bd.resize(W, H);
    this.root.hitArea = new Rectangle(0, 0, W, H);
    this.head.y = PL.topPad;
    this.backBtn?.position.set(l.rtl ? cw - PL.back.x : PL.back.x, PL.back.y);
    if (this.backBtn) this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    const rk = Math.min(PL.ribbon.scale, (cw - 2 * PL.ribbon.free) / PL.ribbon.w);
    this.ribbon.scale.set(rk);
    this.ribbonWrap.position.set(cw / 2 - (PL.ribbon.w * rk) / 2, PL.ribbon.top - PL.topPad);
    // the vault
    const V = this.vaultCard;
    V.wrap.y = L.vault.y;
    V.frame.resize(cw, L.vault.h);
    this.vault.setW(cw);
    this.foot.y = L.vault.y + L.vault.h + L.foot.gap;
    this.layFoot(true);
  }

  /** The part under the vault laid out again: the player's stakes, a row each on its plate (drawn again only when they
   *  changed or `force`). Each row: its picture, the stars in gold, what they bring a day; under them, the stake without
   *  a term says so and has «ВЕРНУТЬ» (back to the stars to play with), a stake on a term has the bar of its days and
   *  the days left. */
  private layFoot(force = false): void {
    const F = L.foot, cw = this.cw, list = lockedList(), loose = free(), now = Date.now(), rtl = !!this.L?.rtl;
    const left = (end: number): number => Math.max(1, Math.ceil((end - now) / DAY));
    const key = `${loose}|` + list.map((x) => `${x.amount}/${x.end}/${left(x.end)}`).join(",");
    const n = (loose > 0 ? 1 : 0) + list.length;
    if (force || key !== this.footKey) {
      this.footKey = key;
      for (const c of this.foot.removeChildren()) c.destroy({ children: true });
      this.footTicks = [];
      this.outBtn = null;
      // a row is a grid: the picture, then two lines from one edge (the stars, what they bring a day), and a column of
      // one width at the row's end, in the middle of its height («ВЕРНУТЬ», or the days left over their bar); mirrored
      // for a right-to-left language
      const x0 = F.pad + F.icon + F.iconGap, lw = cw - x0 - F.pad - F.col - F.iconGap, side = (x: number): number => (rtl ? cw - x : x);
      const colX = rtl ? F.pad : cw - F.pad - F.col;
      const row = (i: number, art: ArtName, amount: number, perDay: number): Container => {
        const c = new Container({ label: "stake" }), sum = new Price(num(amount), "numS"), day = new StarLine(speedWord(perDay), "good", { align: rtl ? 1 : 0 });
        const im = pic(art, F.icon), k = Math.min(1, lw / Math.max(1, sum.textWidth));
        im.position.set(side(F.pad + F.icon / 2), F.h / 2);
        sum.scale.set(k);
        sum.position.set(side(x0 + (sum.textWidth * k) / 2), F.y1);
        day.position.set(side(x0), F.y2);
        day.scale.set(Math.min(1, lw / Math.max(1, day.textWidth)));
        c.addChild(plate(cw, F.h, { r: F.r, fill: F.fill, alpha: F.alpha, rim: F.rim, rimAlpha: F.rimAlpha, rimW: F.rimW }), im, sum, day);
        c.y = i * (F.h + F.gap);
        this.foot.addChild(c);
        return c;
      };
      let i = 0;
      if (loose > 0) {
        const c = row(i++, "st_coin", loose, perDayOf(loose));
        const b = (this.outBtn = smallButton(tr("stake.back"), { kind: "cap", role: "btnS", h: F.btn.h, w: F.col, sheen: false }));
        b.position.set(colX, (F.h - F.btn.h) / 2);
        pressable(b, () => !this.moved && this.put("out"));
        c.addChild(b);
      }
      for (const x of list) {
        const c = row(i++, "st_heap2", x.amount, termIncome(x.amount, x.days) / x.days), days = label(tr("wd.days", { n: left(x.end) }), "cap", { align: "center" });
        const bar = new Bar(F.col);
        days.position.set(colX + F.col / 2, F.y1);
        bar.position.set(colX, F.y2 - sheetsLook.bar.h / 2);
        bar.jump(Math.min(1, Math.max(0, (now - x.start) / (x.end - x.start))));
        this.footTicks.push((t) => bar.tick(t));
        c.addChild(bar, days);
      }
    }
    const y = n ? n * (F.h + F.gap) - F.gap : 0;
    const l = this.L;
    if (l) this.contentH = this.foot.y + y + PL.bottomPad + l.safe.bottom + l.safe.top;
  }

  private get maxScroll(): number {
    return Math.max(0, this.contentH - (this.L?.height ?? 0));
  }

  // ------------------------------------------------------------------ texts and numbers
  private texts = (): void => {
    this.ribbon.setText(tr("stake.title"));
    if (this.L) this.place(this.L);
    this.vault.texts();
    this.showStars(getWallet(), false);
    this.readNow(false);
  };

  private showStars(w: Wallet, bump: boolean): void {
    // the stars to play with follow at once (a stake put or taken); the ones to take out count up to the claimed income
    if (this.shownStars < 0 || !bump) {
      this.count.v = w.out;
      this.vault.bal.text = num(w.out);
      this.vault.fitBal();
    } else if (w.out !== this.shownStars) {
      gsap.killTweensOf(this.count);
      let last = -1;
      gsap.to(this.count, {
        v: w.out, duration: PM.count.duration, ease: ease.out,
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
    this.shownStars = w.out;
    if (!bump) return;
    this.vault.fitBal();
  }

  private readNow(roll: boolean): void {
    const now = Date.now(), s = totals(now);
    this.vault.show(s.income, s.staked, s.perDay, roll);
    // a term that ended (its stars back on the balance) or a stake put or taken: the part under the vault follows
    if (this.L && this.cw) this.layFoot();
  }

  /** a short line rising from a point of the screen and fading («+3 ★» at the pocket, «Пока тебя не было…» at the
   *  counter); `stars`: a number in gold with its star before the words, both on the pill's middle line */
  private pop(text: string, at: { x: number; y: number }, hold = 0, stars = ""): void {
    const P = M.pop, s = new Container({ label: "pop" });
    const lead = stars ? new Price(stars, "numS") : null, line = lead ? label(text, "good", { align: "center" }) : new StarLine(text, "good", { align: 0.5 });
    const lw = lead ? lead.textWidth + P.gap : 0, tw = lw + line.textWidth;
    // on its dark pill: the line stays legible over the gold coins
    const w = Math.ceil(tw + 2 * P.padX), bg = plate(w, P.h, { r: P.h / 2, fill: P.fill, alpha: P.alpha, rim: P.rim, rimAlpha: P.rimAlpha, rimW: P.rimW });
    bg.position.set(-w / 2, -P.h / 2);
    const rtl = !!this.L?.rtl;
    line.x = ((rtl ? -1 : 1) * lw) / 2;
    s.addChild(bg, line);
    if (lead) {
      lead.x = (rtl ? 1 : -1) * (tw / 2 - lead.textWidth / 2);
      s.addChild(lead);
    }
    s.position.copyFrom(this.fly.toLocal(at));
    this.fly.addChild(s);
    gsap.fromTo(s, { alpha: 0 }, { alpha: 1, duration: P.duration / 4, ease: ease.out });
    gsap.to(s, { y: s.y - P.dy, alpha: 0, delay: hold, duration: P.duration, ease: ease.out, onComplete: () => s.destroy() });
  }

  // ------------------------------------------------------------------ actions
  /** «+» and «ВЛОЖИТЬ ЗВЁЗДЫ» put stars in, «ВЕРНУТЬ НА ИГРОВОЙ» takes them out */
  private put(way: StakeWay): void {
    haptic("press");
    if (telegramOnly()) void openTelegramOnly("wallet");
    else void openStake(way);
  }

  /** «ЗАБРАТЬ»: the whole stars of the income go to the account that can be taken out, flying from the button to its
   *  pocket's star; the first time in a run of the game the line over it says so */
  private claim(): void {
    if (telegramOnly()) {
      void openTelegramOnly("wallet");
      return;
    }
    this.flying = true;
    const n = claim();
    if (!n) return void (this.flying = false);
    haptic("win");
    sfx("money");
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
          // (the first, longer line stands over the counter, where «Пока тебя не было…» does: it stays a while and must
          // hide neither the pockets nor the button)
          if (toldOut) this.pop(`+${num(n)} ★`, this.vault.bal.getGlobalPosition());
          else this.pop(tr("stake.toOut"), this.vault.root.toGlobal({ x: this.cw / 2, y: L.vault.odo.y - M.pop.at }), M.pop.hold, `+${num(n)}`);
          toldOut = true;
        },
      });
    }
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
    // the vault scrolled off the screen is not animated
    const top_ = this.col.y + this.page.y;
    if (top_ + L.vault.y + L.vault.h > 0) for (const a of this.vault.anims) a(t, now);
    if (this.outBtn) tickSmall(this.outBtn, t);
    for (const f of this.footTicks) f(t);
  };

  // ------------------------------------------------------------------ life
  private entrance(): void {
    // an entrance cut short (a quick way back and in again) ends where it was going: its parts are not left halfway
    this.tl?.progress(1).kill();
    const tl = (this.tl = gsap.timeline());
    const E = PM.head, C = PM.cards;
    this.head.children.forEach((c, i) => tl.from(c, { y: c.y + E.dy, alpha: 0, duration: E.duration, ease: ease.pop }, i * E.stagger));
    const parts = [this.vaultCard.inner, this.foot];
    parts.forEach((c, i) => tl.from(c, { y: c.y + C.dy, alpha: 0, duration: C.duration, ease: ease.pop }, C.delay + i * C.stagger));
  }

  /** the page stands and no stars fly: its ambient loops at 30 frames a second (core/loop.ts) */
  private quiet = (): boolean => !this.flying && !this.dragging && this.target === null && Math.abs(this.vel) <= PM.scroll.minVel;

  enter(): void {
    this.texts();
    this.stops.push(
      setIdle(this.quiet),
      onWallet((w) => !this.flying && this.showStars(w, false)),
      onStaking(() => this.readNow(false)),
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
    // once the page has come in: the first time in this run of the game, the window that tells why stake; later, what
    // dripped while the player was away, over the counter
    const s = totals(), away = Math.floor(leftEarned === null ? s.income : s.earned - leftEarned), first = !introShown;
    introShown = true;
    const C = PM.cards, call = gsap.delayedCall(C.delay + C.duration, () => {
      if (first) void openStakeIntro().then((go) => go && top()?.id === this.id && this.put("in"));
      else if (away >= 1) this.pop(tr("stake.away", { n: num(away) }), this.vault.root.toGlobal({ x: this.cw / 2, y: L.vault.odo.y - M.pop.at }), M.pop.hold);
    });
    this.stops.push(() => call.kill());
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
