// «САПЁР»: nine hats «Шатёр», three of one prize win it, the bomb ends the game. The scene holds the room round the field
// (the still foyer, the shade, the words, the wallet, the arrow) and the windows; the field itself is games/sapper/board.ts, the
// order of the turns games/sapper/turns.ts, every number of the look design/parts/sapper.ts, the pictures sapperArt.ts.
// It is built when the player comes in and taken down, with its pictures, when he goes.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import { acquire, drop, park, release } from "../core/assets";
import type { Layout } from "../core/layout";
import { onFrame, setRest } from "../core/loop";
import { back, go, navBusy, popOverlay, pushOverlay, register, top, type Scene, type Show } from "../core/nav";
import { probeHook } from "../core/probe";
import { haptic, on as tgOn } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { layout, onLayout } from "../core/viewport";
import { homeLook } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { sapperLook } from "../design/parts/sapper";
import { ease, palette } from "../design/tokens";
import type { Prize } from "../design/catalog";
import { vignette } from "../fx/textures";
import { openDeck } from "../games/chest/open";
import { Board } from "../games/sapper/board";
import { Callout } from "../games/sapper/callout";
import type { Hat } from "../games/sapper/hat";
import { Body, play as motion } from "../games/sapper/parts";
import { Turns, type Line } from "../games/sapper/turns";
import { winAhead, WinWindow, type WinAction, type WinInfo } from "../games/wheel/win";
import { openAlmost, openShop } from "../screens/sheets";
import { almostAhead, almostLetters } from "../screens/sheets/almost";
import { ApiError, variant, wording } from "../services/api";
import { applyWin, getWallet, keepHeld, nextSpin, onReturn, onWallet, resync, takeHeld } from "../services/game";
import { num, t as tr } from "../services/i18n";
import { markIntroDone } from "../services/intro";
import { sapperPlay, type SapperPlay } from "../services/sapper";
import { toast } from "../ui/dom/toast";
import { openPages } from "../ui/pixi/atlas";
import { backArrow } from "../ui/pixi/back";
import { Backdrop } from "../ui/pixi/backdrop";
import { HintPlate } from "../ui/pixi/hintPlate";
import { WalletRow } from "../ui/pixi/walletRow";

const L = sapperLook, ID = "sapper", WIN = homeLook.comp;

/** The shade over the field: dark edges and an even veil, one number for both. */
class Shade extends Container {
  private edge = new Sprite(vignette());
  private veil = new Sprite(Texture.WHITE);
  private v = 0;
  constructor() {
    super({ label: "shade" });
    this.veil.tint = palette[L.room.tint];
    this.edge.anchor.set(0.5);
    this.addChild(this.veil, this.edge);
    this.power = 0;
    this.eventMode = "none";
  }
  get power(): number {
    return this.v;
  }
  set power(v: number) {
    this.v = v;
    this.visible = v > 0;
    this.edge.alpha = v;
    this.veil.alpha = v * L.room.flat;
  }
  resize(w: number, h: number): void {
    this.veil.width = w;
    this.veil.height = h;
    this.edge.position.set(w / 2, h / 2);
    this.edge.width = w * L.room.edge;
    this.edge.height = h * L.room.edge;
  }
}

class Sapper implements Scene {
  id = ID;
  budget = "spin" as const;
  root = new Container({ label: ID });
  private bd!: Backdrop;
  private shade!: Shade;
  /** the stage under the shade (the field) and over it (nests, words, lights) */
  private under!: Container;
  private over!: Container;
  private hud!: Container;
  private wallet!: WalletRow;
  private arrow!: ReturnType<typeof backArrow>;
  private hint!: HintPlate;
  private word!: Body;
  /** the words in the middle of the screen over a dimmed room (variants 1 … 3 of `?sapText`); 0: the old plate at the top */
  private callout: Callout | null = null;
  private winLayer!: Container;
  private board!: Board;
  private turns!: Turns<Hat>;
  private win: WinWindow | null = null;
  private deck = false;
  /** pieces of the window of the game under way, made one by one while the field stands (games/wheel/win.ts winAhead) */
  private ahead: (() => void)[] = [];
  /** pieces of the «не хватает звёзд» sheet, made the same way: its first opening costs nothing then */
  private warm: (() => void)[] = [];
  /** the prize of the game under way is counted in and its window was shown */
  private settled = false;
  private line: Line | "bomb" = "start";
  private built = false;
  /** the words of the field now (the plate at the top shows them only without the words in the middle) */
  private said = "";
  private left = false;
  /** the home under the game has given the GPU back */
  private alone = false;
  private L!: Layout;
  private s = 1;
  private stops: (() => void)[] = [];
  /** when something was last touched or changed outside the field, ms */
  private stirred = 0;

  async prepare(): Promise<void> {
    await acquire("sapper", ID, undefined, true);
    this.tearDown(); // he came back before the last visit was cleared (a deck stood open then)
    this.build();
    almostLetters(getWallet().price);
  }

  private build(): void {
    this.built = true;
    this.left = this.alone = false;
    this.line = "start";
    this.bd = new Backdrop({ still: true });
    this.bd.light = L.room.lights.rest;
    this.shade = new Shade();
    this.under = new Container({ label: "stageUnder" });
    this.over = new Container({ label: "stageOver" });
    this.winLayer = new Container({ label: "winLayer" });
    // the owner chose the open stage (2026-12-18); `?sapBg` in the demo still shows the others
    const bg = variant("sapBg", L.chosen.bg, L.bgs.length), bgLook = bg ? L.bgs[bg - 1] : undefined;
    this.board = new Board({ shown: () => Math.min(1, this.s), shade: this.dim, boom: () => this.say("bomb"), still: matchMedia("(prefers-reduced-motion: reduce)").matches }, (h) => {
      this.stir();
      void this.turns.tap(h);
    }, bgLook);
    this.turns = new Turns<Hat>(this.board, {
      can: () => !this.win && !this.deck && !navBusy() && top()?.id === ID,
      afford: () => nextSpin() !== "none", ask: this.ask, say: (l) => this.say(l),
      broke: () => void openAlmost(getWallet().price), failed: (e) => this.failed(e),
      over: (p) => this.finish(p), late: (p) => this.settle(p),
    });
    this.wallet = new WalletRow();
    this.arrow = backArrow(() => back());
    this.hud = new Container({ label: "hud" });
    this.hud.addChild(this.arrow, this.wallet);
    this.L = layout();
    this.fit(this.L);
    this.hint = new HintPlate(Math.min(1, this.s), (this.L.width - this.L.margin * 2) / this.s);
    this.word = new Body().stand(L.stage.w / 2, L.hint.y);
    this.word.addChild(this.hint);
    this.under.addChild(this.board.field);
    this.over.addChild(this.word, this.board.top);
    // the owner chose the wide plate that flies in from the side (2026-12-18); `?sapText` in the demo still shows the others
    const text = variant("sapText", L.chosen.text, 3);
    if (text) this.callout = new Callout(text as 1 | 2 | 3, matchMedia("(prefers-reduced-motion: reduce)").matches);
    // the old plate at the top stays only for the look of `?sapText=0`
    this.word.visible = !this.callout;
    this.root.addChild(this.bd, this.under, this.shade, this.over, ...(this.callout ? [this.callout] : []), this.hud, this.winLayer);
    this.root.eventMode = "passive";
    this.sync();
    this.place(this.L);
    // the words of the first moment have their plate made before the scene shows (it is made where nothing moves yet)
    this.callout?.prepare(this.lineText(), this.shortText());
  }

  enter(): void {
    this.stops.push(onFrame(this.frame), onLayout((l) => this.place(l)), onWallet(() => this.sync()));
    const back = () => void this.returned();
    document.addEventListener("visibilitychange", back);
    addEventListener("pointerdown", this.stir);
    // a finger on the screen takes the words away at once (they never take the touch: the hat under them is tapped as if they were not there)
    const touch = () => this.callout?.hide(true);
    addEventListener("pointerdown", touch, true);
    this.stops.push(() => document.removeEventListener("visibilitychange", back), () => removeEventListener("pointerdown", this.stir), () => removeEventListener("pointerdown", touch, true), tgOn("activated", back));
    setRest(this.still);
    this.stops.push(() => setRest(null));
    probeHook("sapper", () => this.report());
    this.stops.push(() => probeHook("sapper", null));
    this.stir();
    this.board.enter();
    this.warmSheet();
    if (this.callout) gsap.delayedCall(L.callout.first, () => (this.built && !this.left && this.line === "start" ? this.write(true) : undefined));
  }
  /** the sheet's pictures come to the GPU one by one, then its pieces are drawn, each in a quiet frame */
  private warmSheet(): void {
    void acquire("win", ID, undefined, true).then(() => {
      if (this.left) return;
      // the plates of the words the game says later, then the sheet
      const lines = [tr("sapper.pair"), tr("sapper.last"), tr("sapper.won"), tr("sapper.bomb")].map((t) => () => this.callout?.prepare(t));
      this.warm = lines;
      almostAhead(getWallet().price, this.warm);
    }, () => undefined);
  }

  /** On the way out: a game begun and not finished is over, its prize is the player's; a deck it won opens at the home. */
  outro(): Show | null {
    const p = this.turns.play;
    if (p && !this.settled) this.settle(p);
    return null;
  }
  leave(): void {
    this.left = true;
    for (const s of this.stops) s();
    this.stops = [];
    this.ahead = [];
    this.warm = [];
    this.turns.dispose();
    // the deck's way into the room still stands on this scene: it goes when that is over (showDeck)
    if (!this.deck) this.tearDown();
  }
  private tearDown(): void {
    if (!this.built) return;
    this.built = false;
    this.win?.dispose();
    this.win = null;
    this.board.dispose();
    for (const c of this.root.removeChildren()) c.destroy({ children: true, context: true });
    release("win", ID);
    drop("sapper", ID);
  }

  // ---- the room ----
  /** The stage: all of it fits between the wallet and the bottom, its middle on the screen's. */
  private fit(l: Layout): { x: number; y: number } {
    const K = L.keep, from = l.safe.top + K.under, room = l.height - l.safe.bottom - K.over - from, tall = K.bottom - K.top;
    this.s = Math.min(l.width / L.stage.w, room / tall, K.most);
    return { x: (l.width - L.stage.w * this.s) / 2, y: from + (room - tall * this.s) / 2 - K.top * this.s };
  }
  private place(l: Layout): void {
    this.L = l;
    this.stir();
    const { x, y } = this.fit(l), W = l.width, H = l.height;
    for (const c of [this.under, this.over]) {
      c.position.set(x, y);
      c.scale.set(this.s);
    }
    this.bd.resize(W, H, W / 2, y + (L.frame.y + L.frame.h * L.room.focusY) * this.s);
    this.shade.resize(W, H);
    this.callout?.resize(W, H);
    const BK = playLook.back;
    this.arrow.position.set(l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, l.safe.top + homeLook.comp.topInset + homeLook.starsChip.h / 2);
    this.arrow.arrow.scale.x = l.rtl ? -1 : 1;
    this.placeWallet();
    const w = this.winFit();
    this.winLayer.position.set(w.x, w.y);
    this.winLayer.scale.set(w.s);
  }
  /** the wallet ends at the margin across from the arrow */
  private placeWallet(): void {
    const l = this.L, row = this.wallet;
    row.position.set(l.rtl ? l.margin - Math.min(row.stars.x, row.tries.x) : l.width - l.margin - homeLook.starsChip.w, l.safe.top + homeLook.comp.topInset);
  }
  /** the win window's own stage (390 × 700), as the wheel's */
  private winFit(): { x: number; y: number; s: number } {
    const l = this.L, availH = l.height - l.safe.top - l.safe.bottom, s = Math.min(l.width / WIN.stageW, availH / WIN.stageH);
    return { x: (l.width - WIN.stageW * s) / 2, y: l.safe.top + (availH - WIN.stageH * s) / 2, s };
  }
  private sync(): void {
    this.stir();
    const w = getWallet();
    this.wallet.stars.text = num(w.stars);
    this.wallet.tries.text = num(w.tries);
    if (this.L) this.placeWallet();
    if (this.line === "start") this.write();
  }
  private dim = (tl: gsap.core.Timeline, at: number, to: number, time: number): void => {
    const R = L.room;
    tl.to(this.shade, { power: to, duration: time, ease: ease.out, overwrite: "auto" }, at);
    tl.to(this.bd, { light: to > R.shade.pair ? R.lights.hush : to > 0 ? R.lights.pair : R.lights.rest, duration: time, ease: ease.out, overwrite: "auto" }, at);
  };

  // ---- the words ----
  private say(line: Line | "bomb"): void {
    if (this.line === line) return;
    this.line = line;
    const tl = gsap.timeline();
    motion(tl, this.word, L.hint.change);
    tl.call(() => this.write(true), [], L.hint.change[0][1]);
    this.stir();
  }
  private lineText(): string {
    // a new game for stars says its price before the first hat
    const paid = !this.turns.play && nextSpin() === "stars";
    return this.line === "start" ? (paid ? tr("sapper.price", { price: num(getWallet().price) }) : tr("sapper.start")) : tr(`sapper.${this.line}`);
  }
  /** the first line's shorter wording, for a window too narrow for it (the others are short already) */
  private shortText(): string | undefined {
    return this.line === "start" && this.lineText() === tr("sapper.start") ? tr("sapper.start.short") : undefined;
  }
  private write(say = false): void {
    if (!this.built) return;
    const text = this.lineText();
    this.said = text;
    // the plate at the top is drawn only when it is the one on show (the words in the middle have their own plates)
    if (!this.callout) this.hint.text = text;
    if (!this.callout) return;
    // the words stand up when a line changes (not at every change of the wallet), or when what they say has changed while they stand
    if (say || (this.callout.shown && this.callout.text !== text)) this.callout.show(text, this.line === "start" ? "start" : this.line === "bomb" || this.line === "won" ? "end" : "line", this.shortText());
  }

  // ---- the game ----
  private ask = async (): Promise<SapperPlay> => {
    this.settled = false;
    const p = await sapperPlay();
    markIntroDone(); // whoever has played does not need the tutorial
    void acquire("win", ID, undefined, true).then(() => {
      if (!this.left) this.ahead = winAhead(this.winInfo(p), this.winFit().s);
    }, () => undefined); // the window asks for it again and says what is wrong
    return p;
  };
  /** The prize is counted in, the server learns it was shown. */
  private settle(p: SapperPlay): void {
    this.settled = true;
    applyWin(p.result);
    keepHeld(p.result);
  }
  private failed(e: unknown): void {
    if (this.left) return;
    const code = e instanceof ApiError ? e.code : undefined;
    this.write();
    if (code === "no_tries" || code === "no_stars") {
      haptic("error");
      // the server out of step with the wallet (it says no tries, the wallet still shows one): the pack shop
      if (code === "no_stars" || nextSpin() === "none") void openAlmost(getWallet().price);
      else void openShop();
    } else if (code !== "busy") {
      if (!(e instanceof ApiError)) console.error(e);
      toast(wording(e));
    }
    // the server may have decided and only the answer was lost: the numbers are read again, and a deck it holds opens
    if (e instanceof ApiError && code !== "busy") void resync().then((waits) => (waits ? this.resume() : undefined));
  }
  private async returned(): Promise<void> {
    if (document.hidden) return;
    if (await onReturn(() => this.turns.busy || !!this.turns.play || !!this.win || this.deck)) await this.resume();
  }
  /** a deck left undecided */
  private async resume(): Promise<void> {
    if (this.left || this.deck || this.win) return;
    const h = takeHeld();
    if (h) await this.showDeck(h.prize);
  }

  private async finish(p: SapperPlay): Promise<void> {
    const at = p.bomb ? { x: L.win.meet.x, y: L.win.meet.y } : await this.board.finish(p.result.prize);
    const { act, drop } = await this.showWin(p, at);
    if (act === "open") await this.showDeck(p.result.prize, drop);
    drop();
    if (this.left) return;
    this.turns.play = null;
    this.say("start");
    gsap.to(this.hud, { alpha: 1, ...playLook.hud });
    await this.board.fresh();
    this.write();
    if (act === "again" && nextSpin() === "none") void openAlmost(getWallet().price);
  }
  /** what the window says, by the wallet as it is now */
  private winInfo(p: SapperPlay): WinInfo {
    const w = getWallet(), prize = p.result.prize, stars = nextSpin() === "stars";
    return {
      prize, total: prize.kind === "ticket" ? w.tries : w.stars, againPrice: stars ? w.price : undefined,
      words: { again: tr("sapper.again") },
    };
  }
  /** `drop` takes the window down: «ОТКРЫТЬ СУНДУК» leaves its dark on until the chest's shade covers it */
  private async showWin(p: SapperPlay, at: { x: number; y: number }): Promise<{ act: WinAction; drop: () => void }> {
    await acquire("win", ID, undefined, true);
    applyWin(p.result);
    this.settled = true;
    this.ahead = [];
    const f = this.winFit();
    const from = { x: (this.over.x + at.x * this.s - f.x) / f.s, y: (this.over.y + at.y * this.s - f.y) / f.s, s: (L.win.heroK * this.s) / f.s };
    const win = (this.win = new WinWindow(this.winInfo(p), this.L.width, this.L.height, from, f.s));
    pushOverlay("modal", "win", () => win.close("close"));
    setTeleScene("win");
    this.callout?.hide(true);
    this.winLayer.addChild(win.dark, win.root);
    this.board.taken();
    this.shade.power = L.room.shade.window;
    gsap.to(this.hud, { alpha: 0, ...playLook.hud });
    const act = await win.result;
    popOverlay("win");
    this.win = null;
    setTeleScene(ID);
    let dropped = false;
    return { act, drop: () => void (dropped || ((dropped = true), win.dispose())) };
  }
  private async showDeck(p: Prize, covered?: () => void): Promise<void> {
    if (p.kind !== "video") return;
    this.deck = true;
    let gone = false;
    try {
      gone = await openDeck(this.root, this.L, p, covered);
    } catch (e) {
      // the deck still waits on the server: the home, or the next look at it, opens it again
      console.error(e);
      toast(wording(e));
    } finally {
      this.deck = false;
      if (!gone) setTeleScene(ID);
      if (this.left) this.tearDown();
      this.stir();
    }
  }

  // ---- every frame ----
  private stir = (): void => {
    this.stirred = performance.now();
  };
  /** nothing on the screen moves: the picture may stand (core/loop.ts setRest) */
  private still = (): boolean => !this.win && !this.deck && !navBusy() && this.board.quiet && performance.now() - this.stirred > L.idle.awake * 1000;
  private frame = (dt: number, now: number): void => {
    this.board.step(dt);
    // the work ahead (the sheet's, the win window's) goes one piece a frame, and never while the words come or go: a piece taking
    // 20 ms was the jerk of their slide
    if (this.board.quiet && (this.callout?.calm ?? true)) (this.ahead.length ? this.ahead : this.warm).shift()?.();
    this.win?.update(dt, now);
    this.callout?.update(now);
    if (!this.alone && !navBusy()) {
      this.alone = true;
      park(this.root, { bundles: ["win"], sources: openPages() });
    }
  };
  /** for the checks (tests/e2e/sapper.spec.ts) */
  private report(): Record<string, unknown> {
    return {
      s: this.s, line: this.line, text: this.said, callout: this.callout ? { shown: this.callout.shown, text: this.callout.text, dim: this.callout.dimAlpha } : null, busy: this.turns.busy, playing: !!this.turns.play, still: this.still(), quiet: this.board.quiet, win: !!this.win, deck: this.deck,
      hats: this.board.hats.map((h) => ({ x: this.under.x + h.x * this.s, y: this.under.y + (h.y + L.grid.turnY) * this.s, state: h.state })),
    };
  }
}

let scene: Sapper | null = null;
/** Into the game from the home (its scene is a piece of the page of its own, fetched at the first visit). */
export async function goSapper(): Promise<void> {
  if (!scene) register((scene = new Sapper()));
  await go(ID);
}
