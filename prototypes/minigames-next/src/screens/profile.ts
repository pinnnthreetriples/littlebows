// THE PROFILE (old shell/profile.html): back, the «ПРОФИЛЬ» ribbon, the player card, the stars card with «ПОПОЛНИТЬ»,
// three tiles (попытки / ключи / выиграно) and the history panel whose rows load page by page at the end of the
// scroll. One tall page that scrolls under a fixed backdrop (drag with inertia, wheel).
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import type { Scene } from "../core/nav";
import { back, top } from "../core/nav";
import { acquire, release } from "../core/assets";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { user } from "../core/telegram";
import { ease, time } from "../design/tokens";
import { D2R } from "../fx/curves";
import { profileLook } from "../design/parts/profile";
import type { HistoryItem } from "../services/api";
import type { ArtName } from "../design/art";
import { getWallet, history, isOwner, onWallet, playerName, playerPhoto, refresh, wasOwner, type Wallet } from "../services/game";
import { date, num, onLang, t as tr, type Key } from "../services/i18n";
import { Backdrop } from "../ui/pixi/backdrop";
import { panel, type Frame } from "../ui/pixi/frames";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";
import { type WalletCard, gearButton, emptyState, historyRow, walletCard, tile, type Anim, type Part, type Tile } from "./profile/cards";
import { openTopup } from "./sheets";
import { openWithdraw, withdrawLine } from "./sheets/withdraw";
import { smallButton, type SmallButton } from "./sheets/parts";
import { screenHit } from "../ui/pixi/hit";
import { pressable } from "../ui/pixi/kit";
import { scrolls } from "../core/probe";
import { onCancel } from "../core/pointer";
import { openEditor } from "../services/owner";
import { backArrow, type BackArrow } from "../ui/pixi/back";
import { go } from "../core/nav";
import { stakingLook } from "../design/parts/staking";
import { stakingOn, totals } from "../services/staking";
import { stakeCard, type StakeCard } from "./staking/parts";

const P = profileLook, L = P.layout, M = P.motion, SK = stakingLook;

export function profileScene(): Scene {
  return new Profile();
}

/** What a row of the ledger says: stars topped up, spent on a spin or on the newbie's chests, won in the room (the old kinds), and the wheel's
 * wins (the new game's kinds): videos, tries, keys, a discount, each with its own unit after the amount (a percent
 * has none). An unknown kind reads as a win of stars, as before. */
const ROWS = {
  topup: { title: "hist.topup", unit: "rb_star" },
  spin: { title: "hist.spin", unit: "rb_star" },
  win: { title: "hist.win", unit: "rb_star" },
  chests: { title: "hist.chests", unit: "rb_star" },
  won_video: { title: "hist.wonVideo", unit: "ic_video" },
  won_tries: { title: "hist.wonTries", unit: "ic_ticket" },
  won_key: { title: "hist.wonKey", unit: "nt_key" },
  won_discount: { title: "hist.wonDiscount", unit: null },
  withdraw: { title: "hist.withdraw", unit: "rb_star" },
} as const satisfies Record<string, { title: Key; unit: ArtName | null }>;
function rowOf(it: HistoryItem): { kind: keyof typeof ROWS; title: Key; unit: ArtName | null } {
  const kind = it.kind in ROWS ? (it.kind as keyof typeof ROWS) : "win";
  return { kind, ...ROWS[kind] };
}

/** `at` may be an ISO string or epoch seconds / milliseconds. */
function when(at: string | number): string {
  const n = typeof at === "number" ? at : /^\d+(\.\d+)?$/.test(at) ? Number(at) : NaN;
  const d = Number.isNaN(n) ? new Date(at) : new Date(n < 1e11 ? n * 1000 : n);
  return Number.isNaN(d.getTime()) ? "" : date(d).replace(",", "");
}

interface Card { wrap: Container; inner: Container; frame: Frame }
function card(w: number, h: number, border: number): Card {
  const wrap = new Container({ label: "card" }), inner = new Container({ label: "cardInner" });
  const frame = panel(w, h, border);
  inner.addChild(frame);
  wrap.addChild(inner);
  return { wrap, inner, frame };
}

class Profile implements Scene {
  id = "profile";
  budget = "lobby" as const;
  root = new Container({ label: "profile" });
  private bd!: Backdrop;
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private col = new Container({ label: "column" });
  private head = new Container({ label: "header" });
  private backBtn!: BackArrow;
  private gear: Container | null = null;
  /** the owner's editor: a screen of the app (its file is asked for when first opened), in the app's own history */
  private showGear(pop: boolean): void {
    if (this.gear && !this.gear.destroyed) return;
    const g = gearButton(() => void (!this.moved && openEditor()));
    this.gear = g;
    g.x = this.L?.rtl ? L.back.x : this.cw - L.back.x;
    this.head.addChild(g);
    if (pop) gsap.from(g, { rotation: L.gear.pop.rot * D2R, alpha: 0, duration: time.long1, ease: ease.pop });
  }
  private ribbon!: Ribbon;
  private ribbonWrap = new Container({ label: "ribbonWrap" });
  private wallet!: WalletCard;
  private tiles: Tile[] = [];
  private cards: Card[] = [];
  private histCard!: Card;
  /** the card «СТЕЙКИНГ» under the tiles (only while staking is on): it leads to its screen */
  private stake: { c: Card; p: StakeCard } | null = null;
  private stakeAt = 0;
  private histTitle!: Sticker;
  private list = new Container({ label: "list" });
  private rowParts: { part: Part; y: number; wrap: Container }[] = [];
  private emptyPart: Part | null = null;
  private anims: Anim[] = [];
  private built = false;
  private L!: Layout;
  /** the width of the grid's column the page stands in */
  private cw = 0;
  private contentH = 0;
  // scrolling
  private scroll = 0;
  private target: number | null = null;
  private vel = 0;
  private dragging = false;
  private moved = false;
  private dragY = 0;
  private dragScroll = 0;
  private lastY = 0;
  private lastT = 0;
  // data
  private items: HistoryItem[] = [];
  /** how many rows are shown: a page at first, a page more by each «ПОКАЗАТЬ ЕЩЁ» */
  private shownN: number = L.hist.page;
  private moreBtn: SmallButton | null = null;
  private get hasMore(): boolean {
    return this.items.length > this.shownN || this.next != null;
  }
  /** the server's cursor of the next page, sent back as it came (a string; a number from older servers) */
  private next: string | number | null = null;
  private loading = false;
  private shown = -1;
  private count = { v: 0 };
  private stops: (() => void)[] = [];
  private tl: gsap.core.Timeline | null = null;

  async prepare(): Promise<void> {
    await acquire("home", "profile");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.bd = new Backdrop();
    // header
    this.backBtn = backArrow(() => !this.moved && back());
    this.ribbon = new Ribbon(tr("profile.title"), "legend", L.ribbon.scale);
    this.ribbonWrap.addChild(this.ribbon);
    this.head.addChild(this.backBtn, this.ribbonWrap);
    // the owner's gear: at once if he was the owner last time, then confirmed (or taken away) by the server
    if (wasOwner()) this.showGear(false);
    void isOwner().then((yes) => (yes ? this.showGear(true) : this.gear?.destroy()));
    // cards
    const wc = card(0, L.wallet.h, L.wallet.border);
    this.wallet = walletCard(() => !this.moved && void openTopup(), () => !this.moved && void openWithdraw());
    // the player's Telegram photo comes from the bot's server once (the initial stands until then, or for good)
    void playerPhoto().then((img) => this.wallet.setPhoto(img));
    wc.inner.addChild(this.wallet.root);
    this.cards.push(wc);
    for (const kind of ["tries", "keys", "won"] as const) {
      const t = tile(kind), c = card(0, L.mini.h, L.mini.border);
      c.inner.addChild(t.root);
      this.tiles.push(t);
      this.cards.push(c);
    }
    if (stakingOn()) {
      const c = card(0, SK.layout.card.h, SK.layout.card.border), p = stakeCard(() => !this.moved && void go("staking"));
      c.inner.addChild(p.root);
      this.cards.push(c);
      this.stake = { c, p };
    }
    this.histCard = card(0, L.mini.h, L.hist.border);
    this.histTitle = new Sticker({ text: " ", role: "head" });
    this.histTitle.y = L.hist.title.y;
    this.list.position.set(L.hist.list.x, L.hist.list.y);
    const Mo = L.hist.more;
    this.moreBtn = smallButton(tr("profile.more"), { kind: "cap", h: Mo.h, minW: Mo.minW });
    pressable(this.moreBtn, () => !this.moved && void this.showMore());
    screenHit(this.moreBtn, { x: 0, y: 0, w: this.moreBtn.w, h: this.moreBtn.h }, { y: Mo.gap / 2 });
    this.moreBtn.visible = false;
    this.histCard.inner.addChild(this.histTitle, this.list, this.moreBtn);
    this.cards.push(this.histCard);
    this.col.addChild(this.head, ...this.cards.map((c) => c.wrap));
    this.page.addChild(this.col);
    this.root.addChild(this.bd, this.page);
    this.anims.push(...this.wallet.anims, ...this.tiles.flatMap((t) => t.anims));
    // touch scroll: a drag anywhere moves the page (a tap on a control still taps)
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
    const W = l.width, H = l.height;
    // the page stands in the column of the game's grid (its margins and gutter, as on the home), at its own size
    const was = this.cw, cw = (this.cw = l.column.w);
    this.col.position.set(l.column.x, l.safe.top);
    this.bd.resize(W, H);
    this.root.hitArea = new Rectangle(0, 0, W, H);
    const tw = (cw - 2 * l.gutter) / 3;
    const [wc, a, b, c] = this.cards;
    wc.wrap.y = L.wallet.y;
    wc.frame.resize(cw, L.wallet.h);
    this.wallet.setW(cw);
    [a, b, c].forEach((t, i) => {
      t.frame.resize(tw, L.mini.h);
      t.wrap.position.set(i * (tw + l.gutter), this.miniY);
      this.tiles[i].setW(tw);
    });
    if (this.stake) {
      this.stake.c.wrap.y = this.stakeY;
      this.stake.c.frame.resize(cw, SK.layout.card.h);
      this.stake.p.setW(cw);
    }
    this.histTitle.setFit(cw);
    this.histTitle.x = cw / 2;
    this.head.y = L.topPad;
    // the arrow on the start side, the gear on the other; right-to-left swaps them and turns the arrow
    this.backBtn.position.set(l.rtl ? cw - L.back.x : L.back.x, L.back.y);
    this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    if (this.gear) this.gear.x = l.rtl ? L.back.x : cw - L.back.x;
    // a narrow column: the ribbon is smaller, clear of the arrow and the gear
    const rk = Math.min(L.ribbon.scale, (cw - 2 * L.ribbon.free) / L.ribbon.w);
    this.ribbon.scale.set(rk);
    this.ribbonWrap.position.set(cw / 2 - (L.ribbon.w * rk) / 2, L.ribbon.top - L.topPad);
    // the rows are as wide as the column: a new width draws them again
    if (was && was !== cw) this.renderRows(false);
    else this.layoutHistory();
  }

  /** the cards one under another, `gap` apart */
  private readonly miniY = L.wallet.y + L.wallet.h + L.gap;
  private readonly stakeY = this.miniY + L.mini.h + L.gap;
  private readonly histY = this.stakeY + (stakingOn() ? SK.layout.card.h + L.gap : 0);

  private layoutHistory(): void {
    const H = L.hist;
    this.histCard.wrap.y = this.histY;
    let y = 0;
    this.rowParts.forEach((r) => {
      r.y = y;
      r.wrap.y = y;
      y += H.list.rowH + H.list.gap;
    });
    let body = this.rowParts.length ? y - H.list.gap : this.emptyPart ? H.empty.h : 0;
    // «ПОКАЗАТЬ ЕЩЁ» under the rows while there is more
    const more = this.moreBtn;
    if (more) {
      more.visible = this.hasMore;
      if (more.visible) {
        more.position.set((this.cw - more.w) / 2, H.list.y + body + H.more.gap);
        body += H.more.gap + more.h;
      }
    }
    this.histCard.frame.resize(this.cw, H.list.y + body + H.padB);
    if (this.emptyPart) this.emptyPart.root.x = 0;
    this.contentH = this.histY + H.list.y + body + H.padB + L.bottomPad + (this.L?.safe.bottom ?? 0) + (this.L?.safe.top ?? 0);
  }

  private get maxScroll(): number {
    return Math.max(0, this.contentH - (this.L?.height ?? 0));
  }

  // ------------------------------------------------------------------ texts and numbers
  private texts = (): void => {
    // Telegram's first name, else the bot's (the server's), else «Игрок»
    this.wallet.setName(user()?.first_name || playerName() || tr("profile.player"), user()?.username);
    this.wallet.caption.text = tr("profile.stars");
    this.wallet.setButtons(tr("profile.topup"), tr("profile.withdraw"));
    const labels = [tr("profile.tries"), tr("profile.keys"), tr("profile.won")];
    this.tiles.forEach((t, i) => t.say(labels[i], i === 2 ? tr("profile.won.short") : labels[i]));
    this.histTitle.text = tr("profile.history");
    if (this.stake) {
      this.stake.p.texts();
      const s = totals();
      this.stake.p.show(s.staked, s.income, s.perDay);
    }
    this.ribbon.setText(tr("profile.title"));
    this.show(getWallet(), false);
    this.renderRows(false);
  };

  private show(w: Wallet, bump: boolean): void {
    const M2 = this.wallet;
    this.tiles[0].num.text = num(w.tries);
    this.tiles[1].num.text = num(w.keys);
    this.tiles[2].num.text = num(w.won);
    const out = withdrawLine(w.stars);
    this.wallet.setWithdraw(out.text, out.ready);
    if (this.shown < 0 || !bump) {
      this.count.v = w.stars;
      M2.setNum(num(w.stars));
    } else if (w.stars !== this.shown) {
      gsap.killTweensOf(this.count);
      let last = -1;
      gsap.to(this.count, {
        v: w.stars, duration: M.count.duration, ease: ease.out,
        onUpdate: () => {
          const v = Math.round(this.count.v);
          if (v !== last) M2.setNum(num((last = v)));
        },
      });
      gsap.fromTo(M2.numHolder.scale, { x: M.count.bump, y: M.count.bump }, { ...M.unit, duration: M.count.bumpDuration, ease: ease.popStrong, overwrite: true });
    }
    this.shown = w.stars;
  }

  // ------------------------------------------------------------------ history
  /** draws the rows from `from` on; from the top (0) the old rows go first, animated or not (a reset used to add the
   *  whole history again under the old one on every visit) */
  private renderRows(animate: boolean, from = 0): void {
    const w = this.cw - 2 * L.hist.list.x;
    if (!animate) from = 0;
    if (from === 0) {
      this.emptyPart = null;
      gsap.killTweensOf(this.rowParts.map((r) => r.wrap.children[0]));
      this.list.removeChildren().forEach((c) => c.destroy({ children: true, context: true }));
      this.rowParts = [];
    }
    if (this.emptyPart) {
      this.emptyPart.root.destroy({ children: true, context: true });
      this.emptyPart = null;
    }
    const fresh: Container[] = [];
    this.items.slice(from, this.shownN).forEach((it, j) => {
      const row = rowOf(it);
      const plus = it.amount >= 0;
      const amount = row.unit === null ? tr("hist.pct", { n: num(Math.abs(it.amount)) }) : `${plus ? "+" : "−"}${num(Math.abs(it.amount))}`;
      const part = historyRow(row.kind, tr(row.title), when(it.at), plus, amount, w, from + j, row.unit);
      const wrap = new Container({ label: "rowWrap" });
      const inner = new Container();
      inner.addChild(part.root);
      wrap.addChild(inner);
      this.list.addChild(wrap);
      this.rowParts.push({ part, y: 0, wrap });
      fresh.push(inner);
    });
    if (!this.items.length) {
      this.emptyPart = emptyState(tr("hist.emptyTitle"), tr("profile.historyEmpty"), w);
      this.list.addChild(this.emptyPart.root);
    }
    this.layoutHistory();
    if (animate && fresh.length) gsap.from(fresh, { y: M.rows.dy, alpha: 0, duration: M.rows.duration, ease: ease.pop, stagger: M.rows.stagger });
  }

  private async page_(reset: boolean): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      const r = await history(reset ? undefined : (this.next ?? undefined));
      const from = reset ? 0 : this.items.length;
      if (reset) this.shownN = L.hist.page;
      this.items = reset ? r.items : [...this.items, ...r.items];
      this.next = r.next;
      // rows already on the card (from the last visit) are only refreshed: they do not vanish and rise again; a card
      // still waiting comes in with them
      const waiting = !this.histCard.wrap.visible;
      this.renderRows(!waiting && (!reset || !this.rowParts.length), from);
      if (waiting) this.histIn();
    } finally {
      this.loading = false;
      // the history did not come: the card still comes in, empty
      if (!this.histCard.wrap.visible && this.id === top()?.id) this.histIn();
    }
  }

  /** «ПОКАЗАТЬ ЕЩЁ»: a page more of rows, from what is loaded or, past it, from the server */
  private async showMore(): Promise<void> {
    if (this.loading) return;
    const from = Math.min(this.items.length, this.shownN);
    this.shownN += L.hist.page;
    if (this.items.length < this.shownN && this.next != null) await this.page_(false);
    else this.renderRows(true, from);
  }

  // ------------------------------------------------------------------ scrolling
  private down = (e: FederatedPointerEvent): void => {
    this.dragging = true;
    this.moved = false;
    this.stopCancel?.();
    // the browser took the finger away: the page stays where it is, without a fling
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
    const dy = e.global.y - this.dragY;
    if (!this.moved && Math.abs(dy) > M.scroll.slop) this.moved = true;
    if (!this.moved) return;
    this.scroll = this.clamp(this.dragScroll - dy);
    const now = performance.now(), dt = Math.max(1, now - this.lastT) / 1000;
    const v = (this.lastY - e.global.y) / dt;
    this.vel = this.vel * M.scroll.velSmooth + v * (1 - M.scroll.velSmooth);
    this.lastY = e.global.y;
    this.lastT = now;
  };
  private up = (): void => {
    this.dragging = false;
  };
  private stopCancel: (() => void) | null = null;
  private wheel = (e: WheelEvent): void => {
    if (top()?.id !== this.id) return;
    const unit = e.deltaMode === 1 ? M.scroll.unit.line : M.scroll.unit.px;
    this.target = this.clamp((this.target ?? this.scroll) + e.deltaY * unit);
    this.vel = 0;
  };
  private clamp = (v: number): number => Math.min(this.maxScroll, Math.max(0, v));

  // ------------------------------------------------------------------ frame
  private frame = (dtMs: number, now: number): void => {
    const dt = dtMs / 1000, t = now / 1000;
    this.bd.update(t);
    if (this.target !== null && !this.dragging) {
      this.scroll += (this.target - this.scroll) * (1 - Math.exp(-dt * M.scroll.follow));
      if (Math.abs(this.target - this.scroll) < 1) {
        this.scroll = this.target;
        this.target = null;
      }
    } else if (!this.dragging && Math.abs(this.vel) > M.scroll.minVel) {
      this.scroll = this.clamp(this.scroll + this.vel * dt);
      this.vel *= Math.exp(-dt * M.scroll.decay);
      if (this.scroll <= 0 || this.scroll >= this.maxScroll) this.vel = 0;
    }
    this.scroll = this.clamp(this.scroll);
    this.page.y = -Math.round(this.scroll);
    this.ribbon.update(t);
    for (const a of this.anims) a(t, now);
    // the staking card's income, read a few times a second (its counter changes only when its digits do)
    if (this.stake) {
      for (const a of this.stake.p.anims) a(t, now);
      if (t - this.stakeAt >= SK.motion.read) {
        this.stakeAt = t;
        const s = totals();
        this.stake.p.show(s.staked, s.income, s.perDay);
      }
    }
    // rows far off the screen are not drawn nor animated
    const H = this.L.height;
    const base = this.col.y + this.histCard.wrap.y + L.hist.list.y;
    const rowAnims = this.rowParts;
    for (let i = 0; i < rowAnims.length; i++) {
      const r = rowAnims[i];
      const y = base + r.y - this.scroll;
      const vis = y > -L.hist.cull - L.hist.list.rowH && y < H + L.hist.cull;
      r.wrap.visible = vis;
      if (vis) for (const a of r.part.anims) a(t, now);
    }
    if (this.emptyPart) for (const a of this.emptyPart.anims) a(t, now);
  };

  // ------------------------------------------------------------------ life
  private entrance(): void {
    this.tl?.kill();
    const tl = (this.tl = gsap.timeline());
    const E = M.head, C = M.cards;
    [this.backBtn, this.ribbonWrap].forEach((c, i) => tl.from(c, { y: c.y + E.dy, alpha: 0, duration: E.duration, ease: ease.pop }, i * E.stagger));
    // the history waits for its rows when there are none yet (an empty card first, then a jump as they came)
    const wait = !this.items.length;
    this.histCard.wrap.visible = !wait;
    this.cards.forEach((c, i) => (c !== this.histCard || !wait) && tl.from(c.inner, { y: C.dy, alpha: 0, duration: C.duration, ease: ease.pop }, C.delay + i * C.stagger));
  }

  /** the history card comes in with its rows, as the other cards did */
  private histIn(): void {
    const C = M.cards, c = this.histCard;
    c.wrap.visible = true;
    gsap.from(c.inner, { y: C.dy, alpha: 0, duration: C.duration, ease: ease.pop });
  }

  enter(): void {
    this.texts();
    this.stops.push(onWallet((w) => this.show(w, true)), onLang(this.texts), onFrame(this.frame));
    window.addEventListener("wheel", this.wheel, { passive: true });
    this.stops.push(() => window.removeEventListener("wheel", this.wheel));
    this.scroll = 0;
    this.target = null;
    this.vel = 0;
    this.entrance();
    void refresh().catch(() => undefined);
    void this.page_(true);
  }

  leave(): void {
    // keep what build() subscribed (layout); drop the per-visit stops
    this.visitStops();
    this.tl?.kill();
    release("home", "profile");
  }

  private visitStops(): void {
    const keep = 1;
    for (const s of this.stops.splice(keep)) s();
  }

  dispose(): void {
    this.leave();
    for (const s of this.stops.splice(0)) s();
    this.root.destroy({ children: true, context: true });
  }
}
