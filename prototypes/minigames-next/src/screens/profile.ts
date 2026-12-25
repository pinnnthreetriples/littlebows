// THE PROFILE (old shell/profile.html): back, the «ПРОФИЛЬ» ribbon, the player card, the stars' card (the stars to play with
// «ПОПОЛНИТЬ», the ways to the withdrawal and the staking), three tiles (попытки / ключи / выиграно), the sound's switches and the
// history panel whose rows load page by page at the end of the scroll. One tall page that scrolls under a fixed backdrop (drag with
// inertia, wheel).
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import type { Scene } from "../core/nav";
import { back, top } from "../core/nav";
import { acquire, release } from "../core/assets";
import { onFrame, setIdle } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { user } from "../core/telegram";
import { ease, time } from "../design/tokens";
import { D2R } from "../fx/curves";
import { profileLook } from "../design/parts/profile";
import type { HistoryItem } from "../services/api";
import type { ArtName } from "../design/art";
import { getWallet, history, isOwner, onWallet, playerName, playerPhoto, refresh, telegramOnly, wasOwner, type Wallet } from "../services/game";
import { date, num, onLang, t as tr, type Key } from "../services/i18n";
import { noticeError } from "../ui/notice";
import { Backdrop } from "../ui/pixi/backdrop";
import { panel, type Frame } from "../ui/pixi/frames";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";
import { type PlayerCard, gearButton, emptyState, historyRow, playerCard, tile, type Anim, type Part, type Tile } from "./profile/cards";
import { starsBlock, type StarsBlock } from "./profile/stars";
import { musicCredits, soundBlock, type SoundBlock } from "./profile/sound";
import { openStars, openTelegramOnly } from "./sheets";
import { openWithdraw } from "./sheets/withdraw";
import { smallButton, type SmallButton } from "./sheets/parts";
import { screenHit } from "../ui/pixi/hit";
import { pressable, type Label } from "../ui/pixi/kit";
import { scrolls } from "../core/probe";
import { onCancel } from "../core/pointer";
import { openEditor } from "../services/owner";
import { backArrow, type BackArrow } from "../ui/pixi/back";
import { go } from "../core/nav";
import { stopTweens } from "../core/tweens";
import { stakingLook } from "../design/parts/staking";
import { stakingOn, totals } from "../services/staking";

const P = profileLook, L = P.layout, M = P.motion, SK = stakingLook;

export function profileScene(): Scene {
  return new Profile();
}

/** What a row of the ledger says: stars topped up, spent on a spin, on tries or on the newbie's chests, won in the room (the old kinds), and the wheel's
 * wins (the new game's kinds): videos, tries, keys, a discount, each with its own unit after the amount (a percent
 * has none). An unknown kind reads as a win of stars, as before. */
const ROWS = {
  topup: { title: "hist.topup", unit: "rb_star" },
  spin: { title: "hist.spin", unit: "rb_star" },
  tries: { title: "hist.boughtTries", unit: "rb_star" },
  win: { title: "hist.win", unit: "rb_star" },
  reelwin: { title: "hist.reelwin", unit: "rb_star" },
  chests: { title: "hist.chests", unit: "rb_star" },
  chest_tries: { title: "hist.chests", unit: "ic_ticket" },
  streak: { title: "hist.streak", unit: "rb_star" },
  won_video: { title: "hist.wonVideo", unit: "ic_video" },
  won_tries: { title: "hist.wonTries", unit: "ic_ticket" },
  bought_tries: { title: "hist.boughtTries", unit: "ic_ticket" },
  won_key: { title: "hist.wonKey", unit: "nt_key" },
  won_discount: { title: "hist.wonDiscount", unit: null },
  withdraw: { title: "hist.withdraw", unit: "rb_star" },
  wd_back: { title: "hist.wdBack", unit: "rb_star" },
  refund: { title: "hist.refund", unit: "rb_star" },
} as const satisfies Record<string, { title: Key; unit: ArtName | null }>;
function rowOf(it: HistoryItem): { kind: keyof typeof ROWS; title: Key; unit: ArtName | null } {
  const kind = it.kind in ROWS ? (it.kind as keyof typeof ROWS) : "win";
  return { kind, ...ROWS[kind], ...(it.gift ? { title: ROWS.streak.title } : {}) };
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
  private player!: PlayerCard;
  /** «ЗВЁЗДЫ»: the player's stars and «ВЫВОД ЗВЁЗД»; the chips under them only when there is more to say (profile/stars.ts) */
  private stars!: StarsBlock;
  private starsCard!: Card;
  private tiles: Tile[] = [];
  private tileCards: Card[] = [];
  private cards: Card[] = [];
  /** «Музыка» and «Звуки», and whose music it is at the page's end */
  private sound!: SoundBlock;
  private soundCard!: Card;
  private by!: Card;
  private credits: Label | null = null;
  private histCard!: Card;
  private stakeAt = 0;
  private histTitle!: Sticker;
  private list = new Container({ label: "list" });
  private rowParts: { part: Part & { h: number }; y: number; wrap: Container }[] = [];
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
  /** the history did not come and there are no rows to show: the card says so, with «ПОВТОРИТЬ» */
  private failed = false;
  private retryBtn: SmallButton | null = null;
  /** the stars and tries the rows were read with: others are a payment or a withdrawal, with a row of its own */
  private known = "";
  private again = false;
  private get hasMore(): boolean {
    return this.items.length > this.shownN || this.next != null;
  }
  /** the server's cursor of the next page, sent back as it came */
  private next: string | null = null;
  private loading = false;
  private stops: (() => void)[] = [];
  private tl: gsap.core.Timeline | null = null;
  private visit = 0;

  async prepare(): Promise<void> {
    await acquire("home", "profile");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.bd = new Backdrop();
    this.bd.sleeping = true;
    // header
    this.backBtn = backArrow(() => !this.moved && back(false, true));
    this.ribbon = new Ribbon(tr("profile.title"), "legend", L.ribbon.scale);
    this.ribbonWrap.addChild(this.ribbon);
    this.head.addChild(this.backBtn, this.ribbonWrap);
    // the owner's gear: at once if he was the owner last time, then confirmed (or taken away) by the server
    if (wasOwner()) this.showGear(false);
    void isOwner().then((yes) => (yes ? this.showGear(true) : this.gear?.destroy()));
    // cards
    const pc = card(0, L.player.h, L.player.border);
    this.player = playerCard();
    // the player's Telegram photo comes from the bot's server once (the initial stands until then, or for good)
    void playerPhoto().then((img) => this.player.setPhoto(img));
    pc.inner.addChild(this.player.root);
    this.cards.push(pc);
    const tap = (f: () => void) => () => !this.moved && f();
    this.stars = starsBlock({
      main: tap(() => void (telegramOnly() ? openTelegramOnly("wallet") : openStars())),
      withdraw: tap(() => void (telegramOnly() ? openTelegramOnly("wallet") : openWithdraw())),
      staking: tap(() => void go("staking")),
    }, stakingOn());
    this.starsCard = card(0, this.stars.h, L.stars.border);
    this.starsCard.inner.addChild(this.stars.root);
    this.cards.push(this.starsCard);
    for (const kind of ["tries", "keys", "won"] as const) {
      const t = tile(kind), c = card(0, L.mini.h, L.mini.border);
      c.inner.addChild(t.root);
      this.tiles.push(t);
      this.tileCards.push(c);
      this.cards.push(c);
    }
    this.sound = soundBlock(() => !this.moved);
    this.soundCard = card(0, L.sound.h, L.sound.border);
    this.soundCard.inner.addChild(this.sound.root);
    this.cards.push(this.soundCard);
    this.histCard = card(0, L.mini.h, L.hist.border);
    this.histTitle = new Sticker({ text: " ", role: "head" });
    this.histTitle.y = L.hist.title.y;
    this.list.position.set(L.hist.list.x, L.hist.list.y);
    const Mo = L.hist.more;
    this.moreBtn = smallButton(tr("profile.more"), { kind: "cap", h: Mo.h, minW: Mo.minW });
    pressable(this.moreBtn, () => !this.moved && void this.showMore());
    screenHit(this.moreBtn, { x: 0, y: 0, w: this.moreBtn.w, h: this.moreBtn.h }, { y: Mo.gap / 2 });
    this.moreBtn.visible = false;
    this.retryBtn = smallButton(tr("net.retry"), { kind: "cap", h: Mo.h, minW: Mo.minW });
    pressable(this.retryBtn, () => !this.moved && void this.page_(true));
    screenHit(this.retryBtn, { x: 0, y: 0, w: this.retryBtn.w, h: this.retryBtn.h }, { y: Mo.gap / 2 });
    this.retryBtn.visible = false;
    this.histCard.inner.addChild(this.histTitle, this.list, this.moreBtn, this.retryBtn);
    this.by = card(0, L.sound.h, L.credits.border);
    this.cards.push(this.histCard, this.by);
    this.col.addChild(this.head, ...this.cards.map((c) => c.wrap));
    this.page.addChild(this.col);
    this.root.addChild(this.bd, this.page);
    this.anims.push(...this.player.anims, ...this.stars.anims, ...this.tiles.flatMap((t) => t.anims));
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
    const pc = this.cards[0];
    pc.wrap.y = L.player.y;
    pc.frame.resize(cw, L.player.h);
    this.player.setW(cw);
    this.starsCard.frame.resize(cw, (this.starsH = this.stars.h));
    this.stars.setW(cw);
    this.tileCards.forEach((t, i) => {
      t.frame.resize(tw, L.mini.h);
      this.tiles[i].setW(tw);
    });
    this.soundCard.frame.resize(cw, L.sound.h);
    this.sound.setW(cw, l.margin);
    if (was !== cw) {
      this.credits?.destroy({ children: true });
      this.by.inner.addChild((this.credits = musicCredits(cw)));
      this.credits.position.set(cw / 2, L.credits.pad + this.credits.height / 2);
      this.by.frame.resize(cw, this.credits.height + 2 * L.credits.pad);
    }
    this.placeCards();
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

  /** the cards one under another, `gap` apart: the player, the stars, the three tiles, the history */
  private histY = 0;
  /** the stars card's height as it is laid (it grows by the line of the stars to play with) */
  private starsH = 0;
  private placeCards(): void {
    const sy = L.player.y + L.player.h + L.gap, my = sy + this.stars.h + L.gap;
    this.starsCard.wrap.y = sy;
    this.tileCards.forEach((t, i) => t.wrap.position.set(i * ((this.cw - 2 * this.L.gutter) / 3 + this.L.gutter), my));
    this.soundCard.wrap.y = my + L.mini.h + L.gap;
    this.histY = this.soundCard.wrap.y + L.sound.h + L.gap;
  }

  private layoutHistory(): void {
    const H = L.hist;
    this.histCard.wrap.y = this.histY;
    let y = 0;
    this.rowParts.forEach((r) => {
      r.y = y;
      r.wrap.y = y;
      y += r.part.h + H.list.gap;
    });
    let body = this.rowParts.length ? y - H.list.gap : this.emptyPart ? H.empty.h : 0;
    // under the rows: «ПОКАЗАТЬ ЕЩЁ» while there is more, or «ПОВТОРИТЬ» under the word that they did not come
    for (const [b, on] of [[this.moreBtn, this.hasMore], [this.retryBtn, this.failed]] as const) {
      if (!b) continue;
      b.visible = on;
      if (!on) continue;
      b.position.set((this.cw - b.w) / 2, H.list.y + body + H.more.gap);
      body += H.more.gap + b.h;
    }
    this.histCard.frame.resize(this.cw, H.list.y + body + H.padB);
    if (this.emptyPart) this.emptyPart.root.x = 0;
    this.by.wrap.y = this.histY + H.list.y + body + H.padB + L.gap;
    this.contentH = this.by.wrap.y + (this.credits?.height ?? 0) + 2 * L.credits.pad + L.bottomPad + (this.L?.safe.bottom ?? 0) + (this.L?.safe.top ?? 0);
  }

  private get maxScroll(): number {
    return Math.max(0, this.contentH - (this.L?.height ?? 0));
  }

  // ------------------------------------------------------------------ texts and numbers
  private texts = (): void => {
    // Telegram's first name, else the bot's (the server's), else «Игрок»
    this.player.setName(user()?.first_name || playerName() || tr("profile.player"), user()?.username);
    this.stars.texts();
    this.sound.texts();
    const labels = [tr("profile.tries"), tr("profile.keys"), tr("profile.won")];
    this.tiles.forEach((t, i) => t.say(labels[i], i === 2 ? tr("profile.won.short") : labels[i]));
    this.histTitle.text = tr("profile.history");
    this.ribbon.setText(tr("profile.title"));
    this.show(getWallet(), false);
    this.renderRows(false);
  };

  private show(w: Wallet, roll: boolean): void {
    this.tiles[0].num.text = num(w.tries);
    this.tiles[1].num.text = num(w.keys);
    this.tiles[2].num.text = num(w.won);
    this.stars.show(w, stakingOn() ? totals() : null, roll);
    if (!this.cw || this.stars.h === this.starsH) return;
    this.starsCard.frame.resize(this.cw, (this.starsH = this.stars.h));
    this.placeCards();
    this.layoutHistory();
  }

  // ------------------------------------------------------------------ history
  /** the rows rising one after another: ended by its own `kill`, `killTweensOf` does not stop a stagger (core/tweens.ts) */
  private rowsIn: gsap.core.Tween | null = null;
  /** draws the rows from `from` on; from the top (0) the old rows go first, animated or not (a reset used to add the
   *  whole history again under the old one on every visit) */
  private renderRows(animate: boolean, from = 0): void {
    const w = this.cw - 2 * L.hist.list.x;
    if (!animate) from = 0;
    if (from === 0) {
      this.emptyPart = null;
      this.rowsIn?.kill();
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
      this.emptyPart = this.failed ? emptyState(tr("hist.failTitle"), tr("net.check"), w) : emptyState(tr("hist.emptyTitle"), tr("profile.historyEmpty"), w);
      this.list.addChild(this.emptyPart.root);
    }
    this.layoutHistory();
    if (animate && fresh.length) this.rowsIn = gsap.fromTo(fresh, { y: M.rows.dy, alpha: 0 }, { y: 0, alpha: 1, duration: M.rows.duration, ease: ease.pop, stagger: M.rows.stagger });
  }

  /** the wallet changed: a payment that came while the player looks has its row at once */
  private moved_(w: Wallet): void {
    const now = `${w.stars} ${w.tries}`, was = this.known;
    this.known = now;
    if (!was || was === now) return;
    if (this.loading) this.again = true;
    else void this.page_(true);
  }

  private async page_(reset: boolean): Promise<void> {
    if (this.loading) return;
    const token = this.visit;
    this.loading = true;
    try {
      const r = await history(reset ? undefined : (this.next ?? undefined));
      if (token !== this.visit) return;
      this.failed = false;
      const from = reset ? 0 : this.items.length;
      if (reset) this.shownN = L.hist.page;
      this.items = reset ? r.items : [...this.items, ...r.items];
      this.next = r.next;
      // rows already on the card (from the last visit) are only refreshed: they do not vanish and rise again; a card
      // still waiting comes in with them
      const waiting = !this.histCard.wrap.visible;
      this.renderRows(!waiting && (!reset || !this.rowParts.length), from);
      if (waiting) this.histIn();
    } catch (e) {
      if (token === this.visit) this.pageLost(e, reset);
    } finally {
      // (a visit left before its answer has nothing to say of the next one's)
      if (token === this.visit) {
        this.loading = false;
        if (this.again) {
          this.again = false;
          void this.page_(true);
        }
      }
    }
  }
  /** The history did not come: rows already on the card stay; with none it says so, never «Пока пусто». */
  private pageLost(e: unknown, reset: boolean): void {
    if (this.items.length) {
      if (reset) return;
      this.shownN = Math.max(L.hist.page, this.shownN - L.hist.page);
      return noticeError(e);
    }
    this.failed = true;
    this.renderRows(false);
    if (!this.histCard.wrap.visible && this.id === top()?.id) this.histIn();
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
    // the staking's income and the window's clock, read a few times a second (a counter changes only when its digits do)
    if (t - this.stakeAt >= SK.motion.read) {
      this.stakeAt = t;
      this.show(getWallet(), false);
    }
    // rows far off the screen are not drawn nor animated
    const H = this.L.height;
    const base = this.col.y + this.histCard.wrap.y + L.hist.list.y;
    const rowAnims = this.rowParts;
    for (let i = 0; i < rowAnims.length; i++) {
      const r = rowAnims[i];
      const y = base + r.y - this.scroll;
      const vis = y > -L.hist.cull - r.part.h && y < H + L.hist.cull;
      r.wrap.visible = vis;
      if (vis) for (const a of r.part.anims) a(t, now);
    }
    if (this.emptyPart) for (const a of this.emptyPart.anims) a(t, now);
  };

  // ------------------------------------------------------------------ life
  private resetMotion(): void {
    this.tl?.kill();
    this.tl = null;
    this.rowsIn?.kill();
    stopTweens(this.backBtn, this.ribbonWrap, ...this.cards.map((c) => c.inner));
    this.backBtn.y = L.back.y;
    this.backBtn.alpha = 1;
    this.ribbonWrap.y = L.ribbon.top - L.topPad;
    this.ribbonWrap.alpha = 1;
    for (const c of this.cards) {
      c.inner.y = 0;
      c.inner.alpha = 1;
    }
    for (const r of this.rowParts) {
      const inner = r.wrap.children[0];
      if (inner) {
        inner.y = 0;
        inner.alpha = 1;
      }
    }
  }

  private entrance(): void {
    this.resetMotion();
    const tl = (this.tl = gsap.timeline());
    const E = M.head, C = M.cards;
    // explicit rest positions (fromTo, never relative from): rapid back-and-forth visits never drift cards downward
    const head: [Container, number][] = [[this.backBtn, L.back.y], [this.ribbonWrap, L.ribbon.top - L.topPad]];
    head.forEach(([c, restY], i) => tl.fromTo(c, { y: restY + E.dy, alpha: 0 }, { y: restY, alpha: 1, duration: E.duration, ease: ease.pop }, i * E.stagger));
    // the history waits for its rows when there are none yet (an empty card first, then a jump as they came)
    const wait = !this.items.length;
    this.histCard.wrap.visible = !wait;
    this.cards.forEach((c, i) => (c !== this.histCard || !wait) && tl.fromTo(c.inner, { y: C.dy, alpha: 0 }, { y: 0, alpha: 1, duration: C.duration, ease: ease.pop }, C.delay + i * C.stagger));
  }

  /** the history card comes in with its rows, as the other cards did */
  private histIn(): void {
    const C = M.cards, c = this.histCard;
    c.wrap.visible = true;
    gsap.killTweensOf(c.inner);
    gsap.fromTo(c.inner, { y: C.dy, alpha: 0 }, { y: 0, alpha: 1, duration: C.duration, ease: ease.pop });
  }

  /** the page stands (no finger, no fling, no glide to a target): its ambient loops at 30 frames a second (core/loop.ts) */
  private quiet = (): boolean => !this.dragging && this.target === null && Math.abs(this.vel) <= M.scroll.minVel;

  enter(): void {
    this.visit++;
    this.bd.sleeping = false;
    this.texts();
    this.known = "";
    this.moved_(getWallet());
    this.stops.push(onWallet((w) => {
      this.show(w, true);
      this.moved_(w);
    }), onLang(this.texts), onFrame(this.frame));
    this.stops.push(setIdle(this.quiet));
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
    this.visit++;
    this.loading = this.again = false;
    this.bd.sleeping = true;
    // keep what build() subscribed (layout); drop the per-visit stops
    this.visitStops();
    this.resetMotion();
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
