// THE PRIZE OF A SPIN on the home, in its one order: the wheel lands, the window of the win, the chest (or a sale's chests), and what the
// player chose there: the shop, the next spin. Broken off in the middle, the deck waits on the server and comes back by itself.
import gsap from "gsap";
import { Container } from "pixi.js";
import { acquire } from "../core/assets";
import type { Layout } from "../core/layout";
import { popOverlay, pushOverlay } from "../core/nav";
import { setScene as setTeleScene } from "../core/telemetry";
import { type Prize, samePrize } from "../design/catalog";
import { homeLook as H } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { ease } from "../design/tokens";
import type { Emitter } from "../fx/particles";
import { giveBack, land, take } from "../games/wheel/round";
import { settleBack } from "../games/wheel/spin";
import type { WheelView } from "../games/wheel/view";
import type { WinInfo } from "../games/wheel/win";
import { DEMO, dev } from "../services/api";
import { gameEnded } from "../services/events";
import { applyWin, chooseSale, getOffer, getSectors, getWallet, resync, saleOf, type spin as askSpin, spinForStars, streakGift, takeHeld } from "../services/game";
import { noticeError } from "../ui/notice";
import type { HomeGifts } from "./homeGifts";
import type { HomeNow } from "./homeNow";
import type { HomeTurbo } from "./homeTurbo";

/** What a play uses of the home. */
export interface PlayHost {
  now: HomeNow;
  wheel: WheelView;
  late: HomeTurbo;
  days: HomeGifts;
  fx: Emitter;
  /** the whole home (the chest stands over it), its scrolling page and the parts of the wheel's game */
  root: Container;
  page: Container;
  gameUI: Container;
  hud: Container;
  gameBack: Container;
  layout(): Layout;
  /** where the game's stage stands in the window now */
  fit(): { x: number; y: number; s: number };
  enterGame(): Promise<void>;
  spin(): Promise<void>;
}

export class HomePlay {
  /** the light behind the wheel goes out under an open window */
  under = { v: 1 };
  winLayer = new Container({ label: "winLayer" });
  againNext = false;
  private now: HomeNow;
  private wheel: WheelView;

  constructor(private host: PlayHost) {
    this.now = host.now;
    this.wheel = host.wheel;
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
    await this.host.enterGame();
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: H.timing.fade });
    this.host.gameUI.alpha = 0;
    await this.openDeck(p).catch((e) => this.deckFailed(e));
    gsap.to(this.wheel.root, { alpha: 1, duration: H.timing.fade, overwrite: true });
    gsap.to(this.host.gameUI, { alpha: 1, duration: H.timing.fadeShort });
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
  shopLink: string | null = null;

  /** After a failed spin or chest: the wallet and the last play are read again; a deck still waiting opens. */
  async afterFail(): Promise<void> {
    const deck = await resync();
    if (streakGift()) this.host.days.askGift();
    const h = deck ? takeHeld() : null;
    if (h) gsap.delayedCall(H.timing.resumeDelay, () => void this.resumeDeck(h.prize));
  }
  /** The chest could not open (its pictures, the deck): the deck still waits on the server and comes back once by
   * itself; after that the return check (back to the page, every 45 s) brings it. */
  private deckRetried = false;
  private deckFailed(e: unknown): void {
    console.error(e);
    noticeError(e);
    if (this.deckRetried) return;
    this.deckRetried = true;
    void this.afterFail();
  }

  async landed(index: number, r: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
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
  winInfo(p: Prize, more = 0): WinInfo {
    const w = getWallet();
    return { prize: p, total: p.kind === "ticket" ? w.tries + more : w.stars, againPrice: spinForStars() ? w.price : undefined };
  }
  async showWin(index: number, r?: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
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
    // a video prize opens the chest: the cards are dealt and the player keeps or sells each (sold → keys); the window
    // (its dark still on) goes once the chest's shade covers it
    let dropped = false;
    const drop = () => void (dropped || ((dropped = true), win.dispose()));
    // a «Скидка» sector's chests (sale.ts) open the same way; closed unopened, they go back at once
    const sale = p.kind === "discount" ? saleOf(r?.play ?? null, p) : null;
    if (act === "open" && (p.kind === "video" || sale)) await this.openDeck(p, drop).catch((e) => this.deckFailed(e));
    else if (sale) void chooseSale("skip", null).catch(() => undefined);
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
      else void this.host.spin();
    }
  }

  /** The owner's list of screens: the wheel stands on the prize (or on its first sector, when it has no such prize) and its window opens. */
  async stagedWin(prize: Prize): Promise<void> {
    await this.host.enterGame();
    if (this.now.busy || this.now.mode !== "game") return;
    this.now.busy = true;
    // the wallet and the arrow are away, as after a spin
    gsap.to([this.host.hud, this.host.gameBack], { alpha: 0, ...playLook.hud });
    this.host.gameBack.eventMode = "none";
    try {
      const index = Math.max(0, getSectors().findIndex((s) => samePrize(s.prize, prize)));
      this.wheel.S.theta = index * this.wheel.g.step;
      await this.showWin(index, { index, prize, play: null, paid: false, wallet: getWallet() });
    } finally {
      gsap.to([this.host.hud, this.host.gameBack], { alpha: 1, ...playLook.hud });
      this.host.gameBack.eventMode = "static";
      this.now.busy = false;
    }
    if (!this.againNext) return;
    this.againNext = false;
    void this.host.spin();
  }
}
