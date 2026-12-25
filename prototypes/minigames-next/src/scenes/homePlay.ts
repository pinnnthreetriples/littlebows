// ONE PLAY OF THE WHEEL, from the press to its end, in its one order: the server's answer, the spin, the window of the win, the chest (or
// a sale's chests), the gift of the day, and what the player chose: the shop, the next spin. Broken off in the middle, the deck waits on
// the server and comes back by itself.
import gsap from "gsap";
import { Container, Rectangle } from "pixi.js";
import { acquire } from "../core/assets";
import type { Layout } from "../core/layout";
import { navBusy, popOverlay, pushOverlay } from "../core/nav";
import { endShow, sfx } from "../core/sound";
import { haptic } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { type Prize, samePrize } from "../design/catalog";
import { homeLook as H } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { soundLook } from "../design/parts/sound";
import { ease } from "../design/tokens";
import type { Emitter } from "../fx/particles";
import { type Grab, overlayOpen } from "../games/wheel/play";
import { giveBack, land, startSpin, take } from "../games/wheel/round";
import { settleBack, type Spin } from "../games/wheel/spin";
import type { WheelView } from "../games/wheel/view";
import type { WinInfo } from "../games/wheel/win";
import { giftAhead, openAlmost, openTelegramOnly } from "../screens/sheets";
import { ApiError, DEMO, dev } from "../services/api";
import { gameEnded, gameLeft, gameStarted } from "../services/events";
import { applyWin, breakOff, deckLeft, deckWaits, getOffer, getSectors, getWallet, heldGame, leaveDeck, nextSpin, owedOfSapper, owedWheel, playLost, prizeOfPlay, resync, saleOf, spin as askSpin, spinForStars, streakGift, streakLanded, takeHeld, takeOwed, telegramOnly, wheelClosed, type SpinResult } from "../services/game";
import { t as tr } from "../services/i18n";
import { markIntroDone } from "../services/intro";
import { toChat } from "../services/session";
import { notice, noticeError } from "../ui/notice";
import type { HomeGifts } from "./homeGifts";
import type { HomeNow } from "./homeNow";
import type { HomeTurbo } from "./homeTurbo";

/** The wheel is closed: a tap on it is told why, and starts nothing. */
export const saysClosed = (): void => notice("soon", tr("down.emptyText"));

/** What a play uses of the home. */
export interface PlayHost {
  now: HomeNow;
  wheel: WheelView;
  late: HomeTurbo;
  days: HomeGifts;
  fx: Emitter;
  front: Emitter;
  /** the whole home (the chest stands over it), its scrolling page and the parts of the wheel's game */
  root: Container;
  page: Container;
  gameUI: Container;
  hud: Container;
  gameBack: Container;
  layout(): Layout;
  /** where the game's stage stands in the window now */
  fit(): { x: number; y: number; s: number };
  /** `won`: for something he has won there already; it lets him in with the wheel closed too */
  enterGame(won?: boolean): Promise<void>;
  openShop(): void;
  /** into «Сапёр», where an outcome or chests of its own open */
  openSapper(): Promise<void>;
  /** the finger on the wheel: a spin takes the speed of its throw */
  grab(): Grab;
}

export class HomePlay {
  /** the light behind the wheel goes out under an open window */
  under = { v: 1 };
  winLayer = new Container({ label: "winLayer" });
  private againNext = false;
  /** only the first look after the page's start may take the player into «Сапёр» */
  private atStart = true;
  spinCtl: Spin | null = null;
  /** the spins the server was asked for (the checks) */
  asked = 0;
  private now: HomeNow;
  private wheel: WheelView;

  constructor(private host: PlayHost) {
    this.now = host.now;
    this.wheel = host.wheel;
  }

  /** A tap on the home's wheel. With nothing to spin it with its ticket says «КУПИТЬ»: what is sold opens over the wheel at once. */
  async toWheel(): Promise<void> {
    if (this.now.resuming) return; // won chests are on their way: they open by themselves
    // chests of «Сапёр» open in its own scene
    if (this.now.mode === "home" && heldGame() === "mines") return void this.host.openSapper();
    // a closed wheel is gone to only for chests that still wait there
    if (wheelClosed()) {
      if (!(await deckWaits())) return saysClosed();
      await this.host.enterGame(true);
      return void (await this.openLeft());
    }
    const broke = nextSpin() === "none" && !telegramOnly();
    await this.host.enterGame();
    if (await this.openLeft()) return;
    // the last spin's answer was lost: it is made and paid for, and its prize comes before anything is sold
    if (broke && playLost()) return void this.spin();
    if (broke && nextSpin() === "none" && this.now.mode === "game" && !this.now.busy && !this.now.chestOpen && !overlayOpen(["wheelGame"])) void openAlmost(getWallet().price);
  }

  /** Chests left undecided open before a new spin, and before anything is sold: they are won already, and their time runs. */
  private async openLeft(): Promise<boolean> {
    if (!deckLeft() || this.now.busy) return false;
    this.now.busy = true;
    const waits = await deckWaits();
    this.now.busy = false;
    const h = waits && !overlayOpen(["wheelGame"]) ? takeHeld() : null;
    if (h) void this.resumeDeck(h.prize);
    return !!h;
  }

  /** The finger is on the ruby: heard at once, if its lift is going to spin (`spin`, `pressed`), be it once the camera has come in. */
  press(): boolean {
    const N = this.now;
    if ((N.busy && !N.entering) || this.wheel.S.spinning || N.win || N.resuming || N.chestOpen || telegramOnly() || deckLeft()) return false;
    sfx("press");
    return true;
  }

  /** `flick`: the speed of a throw when the finger started the spin; `pressed`: its press has been heard already */
  async spin(flick = 0, pressed = false): Promise<void> {
    if (this.now.busy || this.wheel.S.spinning || this.now.win) return;
    if (telegramOnly()) {
      if (this.host.grab().release()) this.host.grab().settle();
      void openTelegramOnly("spin");
      return;
    }
    // (won chests on their way: a play started now was paid for, and the old chests opened over its prize)
    if (this.now.resuming || this.now.chestOpen || (deckLeft() && (await this.openLeft()))) {
      if (this.host.grab().release()) this.host.grab().settle();
      return;
    }
    if (wheelClosed()) {
      if (this.host.grab().release()) this.host.grab().settle();
      return saysClosed();
    }
    this.now.busy = true;
    // the press answers at once, however long the server takes (a throw has moved the wheel already)
    if (flick) sfx("swing", soundLook.wheel.thrown);
    else if (!pressed) sfx("press");
    let failed = false, made: number | undefined, missed: Promise<unknown> | undefined;
    try {
      await this.host.late.turboReady();
      // the result first (server or demo); nothing moves before it is decided
      this.asked++;
      const r = await askSpin();
      made = r.play?.play_id;
      if (r.play) gameStarted("wheel", r.paid);
      void import("../games/wheel/win").then((m) => m.winDuring(this.winInfo(r.prize), this.host.fit().s, "wheelGame")).catch(() => undefined);
      const gift = streakGift();
      if (gift) void giftAhead(gift);
      // whoever has spun does not need the tutorial
      markIntroDone();
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.host.grab().release() || flick;
      setTeleScene("spin");
      // the wallet and the arrow step aside while the wheel turns and over the win window (owner 2026-12-16: «убери когда
      // идёт прокрутка»); the window has its own cross, and Telegram's Back still closes it
      gsap.to([this.host.hud, this.host.gameBack], { alpha: 0, ...playLook.hud });
      this.host.gameBack.eventMode = "none";
      const gs = this.host.fit().s;
      this.host.root.eventMode = "static";
      this.host.root.hitArea = new Rectangle(0, 0, this.host.layout().width, this.host.layout().height);
      const sp = startSpin(this.wheel, this.host.late.turbo, this.host.late.tapHint, this.host.fx, this.host.front, {
        hub: () => ({ x: this.wheel.root.x, y: this.wheel.root.y + this.host.page.y }),
        burst: () => ({ x: this.host.fit().x + H.comp.stageMidX * gs, y: this.host.fit().y + H.comp.turboBurstY * gs }),
        width: () => this.host.layout().width,
        ui: this.host.gameUI,
      }, r.index, flick);
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      this.host.root.eventMode = "passive";
      this.host.root.hitArea = null;
      await this.landed(r.index, r);
    } catch (e) {
      failed = true;
      gameLeft("wheel"); // a play the server took that did not reach its prize
      endShow();
      if (made !== undefined) breakOff(made); // its window never came
      if (this.host.grab().release()) this.host.grab().settle();
      this.host.late.turboMade?.show(false);
      if (e instanceof ApiError && (e.code === "no_tries" || e.code === "no_stars")) {
        haptic("error");
        sfx("deny");
        // no try left and the stars do not cover a spin → «almost enough» with what is missing (old wheel/wallet.js);
        // the server out of step with the wallet (it says no tries, the wallet still shows one) → the pack shop. The numbers are read
        // first (they were spent on another device), and chests that wait open instead: nothing is sold over them
        if (!(await this.afterFail())) {
          if (nextSpin() === "none") void openAlmost(getWallet().price);
          else this.host.openShop();
        }
      } else if (!(e instanceof ApiError && e.code === "busy")) {
        if (!(e instanceof ApiError)) console.error(e);
        noticeError(e);
      }
      // the server may have spun and only the answer was lost, or the window never came: the numbers are read again, and what
      // waits opens
      if (!(e instanceof ApiError && (e.code === "busy" || e.code === "no_tries" || e.code === "no_stars"))) {
        const look = this.afterFail();
        if (made !== undefined) missed = look;
      }
    } finally {
      gsap.to([this.host.hud, this.host.gameBack], { alpha: 1, ...playLook.hud });
      this.host.gameBack.eventMode = "static";
      this.spinCtl = null;
      this.host.root.eventMode = "passive";
      this.host.root.hitArea = null;
      // a next spin would write its mark over the one of the play not shown: it waits until that one is asked for
      if (missed) await missed;
      this.now.busy = false;
    }
    await this.after(failed);
  }

  /** What follows a play, once the wheel is free again. */
  private async after(failed: boolean): Promise<void> {
    // the gift for days in a row comes after all of the play, before the next spin. A deck that led on into the room keeps it for the
    // way back (`askGift`): until its window the player can use it, as another game's. After a failed spin it waits too: a deck the
    // server holds may be on its way (the gift's window stood over it)
    if (failed) {
      if (streakGift()) this.host.days.askGift();
    } else if (this.now.here() && !navBusy()) await this.host.days.showGift();
    else if (streakGift()) streakLanded();
    if (this.shopLink !== null) {
      toChat(this.shopLink);
      this.shopLink = null;
    }
    if (this.againNext) {
      this.againNext = false;
      void this.spin(0, true);
    }
  }

  /** A win of «Сапёр» not seen, or chests of its own not decided. */
  private sapperCalls(): boolean {
    const play = owedOfSapper();
    return heldGame() === "mines" || (!!play && prizeOfPlay(play).kind !== "empty");
  }
  /** What is known to wait opens by itself in a moment, once nothing else goes on over the home: undecided chests of the wheel, how a
   *  spin of a page that is gone ended and, after the page's start only, the way into «Сапёр». It is taken only then: gone to another
   *  screen meanwhile, the player finds it at the next tap on a game or back here. */
  bringDeck(): void {
    const start = this.atStart;
    this.atStart = false;
    const sapper = start && this.sapperCalls();
    if (this.now.resuming || (!sapper && !owedWheel() && (!deckLeft() || heldGame() === "mines"))) return;
    this.now.resuming = true;
    const look = (): void => {
      const here = this.now.here();
      if (here && (this.now.busy || this.now.intro || navBusy() || overlayOpen(["wheelGame"]))) return void gsap.delayedCall(H.timing.resumeDelay, look);
      this.now.resuming = false;
      if (!here) return;
      // (in the wheel's game already, he stays there)
      if (sapper && this.now.mode === "home" && this.sapperCalls()) return void this.host.openSapper();
      if (owedWheel()) return void this.showOwed().catch((e) => this.windowFailed(e));
      const h = heldGame() === "mines" ? null : takeHeld();
      if (h) void this.resumeDeck(h.prize);
    };
    gsap.delayedCall(H.timing.resumeDelay, look);
  }
  /** It is not told again by itself; its chests are looked for, so that a new spin is not paid over them. */
  private windowFailed(e: unknown): void {
    console.error(e);
    noticeError(e);
    void this.afterFail();
  }
  /** A spin of a page that is gone (closed in the middle of it): its window on the wheel, then what follows a spin. */
  private async showOwed(): Promise<void> {
    await this.host.enterGame(true);
    if (this.now.busy || this.now.mode !== "game" || overlayOpen(["wheelGame"])) return;
    // taken only now: it stays owed until here
    const o = takeOwed();
    if (!o) return;
    const at = o.play.sector ?? 0, sectors = getSectors();
    const index = sectors[at] && samePrize(sectors[at].prize, o.prize) ? at : Math.max(0, sectors.findIndex((s) => samePrize(s.prize, o.prize)));
    await this.windowOn({ index, prize: o.prize, play: o.play, paid: false, wallet: getWallet() });
  }
  /** The undecided deck: into the game, the chest straight away, then back to the wheel. */
  async resumeDeck(p: Prize): Promise<void> {
    // one deck at a time: the start check and the return check may both find it
    if (this.now.resuming || this.now.chestOpen || this.now.win) return;
    this.now.resuming = true;
    try {
      await this.resumeDeckNow(p);
    } finally {
      this.now.resuming = false;
    }
  }
  private async resumeDeckNow(p: Prize): Promise<void> {
    await this.host.enterGame(true);
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: H.timing.fade });
    this.host.gameUI.alpha = 0;
    await this.openDeck(p).catch((e) => this.deckFailed(e));
    gsap.to(this.wheel.root, { alpha: 1, duration: H.timing.fade, overwrite: true });
    gsap.to(this.host.gameUI, { alpha: 1, duration: H.timing.fadeShort });
    // the day's gift that waited with the deck, as after a spin's (led on into the room, it waits for the way back)
    if (this.now.here() && !navBusy()) await this.host.days.showGift();
  }

  lastDeck: Prize | null = null;
  /** The chest with the won videos (games/chest/open.ts) over the home. */
  async openDeck(p: Prize, covered?: () => void): Promise<void> {
    this.now.chestOpen = true;
    this.lastDeck = p;
    let entered = false;
    try {
      entered = await (await import("../games/chest/open")).openDeck(this.host.root, this.host.layout(), p, covered);
      this.deckRetried = false;
    } finally {
      this.now.chestOpen = false;
      if (!entered) setTeleScene(this.now.mode === "game" ? "wheel" : "home");
    }
  }

  /** the coupon's «КУПИТЬ»: the bot opens on the payment of so many videos (its /start videos_<count>; "": just the chat) once the play is
   *  over, the day's gift too; the owner's practice and the demo have none */
  private shopLink: string | null = null;

  /** After a failed spin or chest: the wallet and the last play are read again; a deck still waiting opens (true). */
  private async afterFail(): Promise<boolean> {
    const deck = await resync();
    if (streakGift()) this.host.days.askGift();
    if (deck || owedWheel()) this.bringDeck();
    return deck;
  }
  /** The chest could not open (its pictures, the deck): the deck still waits on the server and comes back once by
   * itself; after that the return check (back to the page, every 45 s) brings it. */
  private deckRetried = false;
  private deckFailed(e: unknown): void {
    console.error(e);
    noticeError(e);
    leaveDeck(); // they wait, a discount's too (the server holds no video by which it would be found again)
    if (this.deckRetried) return;
    this.deckRetried = true;
    void this.afterFail();
  }

  private async landed(index: number, r: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    await land(this.wheel, index, r.prize, this.host.fx, this.prizeScreen(index));
    gameEnded("wheel", r.prize.kind);
    await this.showWin(index, r);
  }

  private prizeScreen(i: number): { x: number; y: number } {
    const p = this.wheel.prizePoint(i);
    const root = this.wheel.root;
    return { x: root.x + p.x * root.scale.x, y: root.y + this.host.page.y + p.y * root.scale.y };
  }

  /** what the window says, by the wallet as it is now (`more`: tries it does not have yet) */
  private winInfo(p: Prize, more = 0): WinInfo {
    const w = getWallet();
    return { prize: p, total: p.kind === "ticket" ? w.tries + more : w.stars, againPrice: spinForStars() ? w.price : undefined };
  }
  async showWin(index: number, r?: SpinResult): Promise<void> {
    const p = r?.prize ?? getSectors()[index].prize;
    // the hero starts exactly as the cell draws the prize (its origin, size and turn): the hand-over does not jump
    const s = this.host.fit(), at = this.wheel.prizeAt(index), wr = this.wheel.root;
    const from = { x: (wr.x + at.x * wr.scale.x - s.x) / s.s, y: (wr.y + this.host.page.y + at.y * wr.scale.y - s.y) / s.s, s: (at.k * wr.scale.x) / s.s, rot: at.rot, rig: true };
    // the window's code (a piece of its own, fetched once the home is up) and its pictures, together
    const [{ WinWindow }] = await Promise.all([import("../games/wheel/win"), acquire("win", "wheelGame")]);
    take(this.wheel);
    // the window opens: the «УДАЧИ!» lamp goes; the numbers the win adds are counted first, so the window says the
    // tries after the credit and offers the next spin by what the player has now (a newbie read «+3 ПОПЫТКИ» over
    // «Всего попыток: 0»)
    this.host.late.turboMade?.show(false);
    if (r) applyWin(r);
    const win = new WinWindow(this.winInfo(p, r ? 0 : p.n), this.host.layout().width, this.host.layout().height, from, s.s);
    this.now.win = win;
    // Back closes the window (as its cross does)
    pushOverlay("modal", "win", () => win.close("close"));
    setTeleScene("win");
    this.winLayer.addChild(win.dark, win.root);
    const P = H.prize;
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: P.wheelDim.duration, ease: ease.wave, delay: P.wheelDim.delay });
    this.host.gameUI.alpha = 0;
    gsap.to(this.under, { v: 0, duration: P.underOut.duration, delay: P.underOut.delay, overwrite: true });
    const act = await win.result, count = win.count;
    popOverlay("win");
    this.now.win = null;
    setTeleScene("wheel");
    giveBack(this.wheel);
    // a video prize opens the chest, whatever closed the window (Back left the videos waiting with no word of them; owner 2026-12-24):
    // the cards are dealt and the player keeps or sells each (sold → keys); the window (its dark still on) goes once the chest's shade
    // covers it
    let dropped = false;
    const drop = () => void (dropped || ((dropped = true), win.dispose()));
    // a «Скидка» sector's chests (sale.ts) open the same way: their own cross asks before the discount burns
    if (p.kind === "video" || (p.kind === "discount" && saleOf(r?.play ?? null, p))) await this.openDeck(p, drop).catch((e) => this.deckFailed(e));
    drop();
    if (act === "buy" && r?.play) {
      const url = getOffer()?.url;
      this.shopLink = url ? `${url}_${count}` : "";
    }
    // overwrite: a window closed at once must not let its dim (it starts late) come after this
    gsap.to(this.wheel.root, { alpha: 1, duration: P.back, overwrite: true });
    gsap.to(this.under, { v: 1, duration: P.back, overwrite: true });
    await settleBack(this.wheel.S, this.wheel.g.n);
    gsap.to(this.host.gameUI, { alpha: 1, duration: H.timing.fadeShort });
    // «ЕЩЁ»: the next spin starts once this one has fully ended (it still holds `busy` here)
    if (act === "again" || (DEMO && dev("auto") !== null && dev("auto") !== "room")) {
      if (this.now.busy) this.againNext = true;
      else void this.spin(0, true);
    }
  }

  /** The owner's list of screens: the wheel stands on the prize (or on its first sector, when it has no such prize) and its window opens. */
  async stagedWin(prize: Prize): Promise<void> {
    await this.host.enterGame(true);
    const index = Math.max(0, getSectors().findIndex((s) => samePrize(s.prize, prize)));
    await this.windowOn({ index, prize, play: null, paid: false, wallet: getWallet() });
  }

  /** The window of a prize the wheel did not just spin to, and what follows it. */
  private async windowOn(r: SpinResult): Promise<void> {
    if (this.now.busy || this.now.mode !== "game") return;
    this.now.busy = true;
    // the wallet and the arrow are away, as after a spin
    gsap.to([this.host.hud, this.host.gameBack], { alpha: 0, ...playLook.hud });
    this.host.gameBack.eventMode = "none";
    try {
      this.wheel.S.theta = r.index * this.wheel.g.step;
      await this.showWin(r.index, r);
    } finally {
      gsap.to([this.host.hud, this.host.gameBack], { alpha: 1, ...playLook.hud });
      this.host.gameBack.eventMode = "static";
      this.now.busy = false;
    }
    await this.after(false);
  }
}
