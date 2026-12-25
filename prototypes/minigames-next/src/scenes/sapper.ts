// «САПЁР»: nine hats «Шатёр», three of one prize win it, the bomb ends the game. The scene holds the room round the field
// (the still foyer, the shade, the wallet, the arrow), the first-game lesson (games/sapper/coach.ts) and the windows; the field itself is games/sapper/board.ts, the
// order of the turns games/sapper/turns.ts, every number of the look design/parts/sapper.ts, the pictures sapperArt.ts.
// It is built when the player comes in and taken down, with its pictures, when he goes.
import gsap from "gsap";
import { Container, Sprite, Texture } from "pixi.js";
import { runAhead, type Step } from "../core/ahead";
import { acquire, cool, drop, park, release, warm } from "../core/assets";
import type { Layout } from "../core/layout";
import { onFrame, quietFor, setIdle, setRest } from "../core/loop";
import { back, go, navBusy, popOverlay, pushOverlay, register, top, type Scene } from "../core/nav";
import { probeHook } from "../core/probe";
import { endShow, musicUnder, sfx } from "../core/sound";
import { haptic, on as tgOn } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { layout, onLayout } from "../core/viewport";
import { homeLook } from "../design/parts/home";
import { playLook } from "../design/parts/play";
import { sapperLook } from "../design/parts/sapper";
import { uiLook } from "../design/parts/ui";
import { ease, palette } from "../design/tokens";
import type { Prize } from "../design/catalog";
import { madeRays, vignette } from "../fx/textures";
import { openDeck } from "../games/chest/open";
import { Board } from "../games/sapper/board";
import { Coach } from "../games/sapper/coach";
import type { Hat } from "../games/sapper/hat";
import { Turns, type Line } from "../games/sapper/turns";
import { winAhead, winLights, WinWindow, type WinAction, type WinInfo } from "../games/wheel/win";
import { openAlmost, openShop, openStars, openTelegramOnly } from "../screens/sheets";
import { dropRules, openSapperRules, rulesAhead, rulesSources } from "../screens/sheets/sapperRules";
import { gameEnded } from "../services/events";
import { almostAhead, almostLetters } from "../screens/sheets/almost";
import { heroLight } from "../screens/sheets/parts";
import { ApiError, variant } from "../services/api";
import { applyWin, deckLeft, deckWaits, getOffer, getWallet, hatOpened, heldGame, last, leaveDeck, saleOf, nextSpin, onReturn, onWallet, resync, roundHere, spinForStars, takeHeld, telegramOnly } from "../services/game";
import { num, t as tr } from "../services/i18n";
import { markIntroDone, sapperIntroWanted, sapperRulesWanted } from "../services/intro";
import { askRound, roundComing, sapperLost, sapperSeen, sapperWaits, type SapperPlay } from "../services/sapper";
import { toChat } from "../services/session";
import { noticeError } from "../ui/notice";
import { openPages } from "../ui/pixi/atlas";
import { backArrow } from "../ui/pixi/back";
import { HELP, helpButton } from "../ui/pixi/help";
import { Backdrop } from "../ui/pixi/backdrop";
import { box, type Spot } from "../ui/intro/lit";
import { PriceTag } from "../ui/pixi/priceTag";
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
  softMusic = true;
  root = new Container({ label: ID });
  private bd!: Backdrop;
  private shade!: Shade;
  /** the stage under the shade (the field) and over it (nests, words, lights) */
  private under!: Container;
  private over!: Container;
  private hud!: Container;
  private wallet!: WalletRow;
  private priceTag!: PriceTag;
  private arrow!: ReturnType<typeof backArrow>;
  /** «?» at the wallet's outer end: «КАК ИГРАТЬ» */
  private help!: Container;
  /** the first-game lesson, for a player who never had it (it goes on its own layer, over the wallet, under the windows) */
  private coach: Coach | null = null;
  private coachLayer!: Container;
  /** the first hat of the game has opened (the lesson's second step waits for the field to stand still) */
  private firstOpened = false;
  private winLayer!: Container;
  private board!: Board;
  private turns!: Turns<Hat>;
  private win: WinWindow | null = null;
  private deck = false;
  /** pieces of the window of the game under way, made one by one while the field stands (games/wheel/win.ts winAhead) */
  private ahead: (() => void)[] = [];
  /** pieces of the «не хватает звёзд» sheet, made the same way: its first opening costs nothing then */
  private warm: (() => void)[] = [];
  /** «КАК ИГРАТЬ» in small steps (screens/sheets/sapperRules.ts rulesAhead): a few run every frame from the scene's first one, and the
   *  window opens when the last has run; `rulesDue`: it is to open by itself (no hat is taken before it) */
  private rulesQ: Step[] = [];
  private rulesDue = false;
  /** the rules (or that there are none) are still to come: until they are closed nothing else is made ahead */
  private rulesFirst = false;
  private rulesMade: (() => void) | null = null;
  /** the «не хватает звёзд» sheet's steps are still to be put in `warm` (its pictures are on their way) */
  private warmDue = false;
  /** the outcome of a round whose window is still to come: no hat opens before it, any hat asks for it again */
  private due: SapperPlay | null = null;
  /** an outcome is on its way to the screen: its window, chests and the fresh field */
  private ending = false;
  /** Back waits: the last hat's animation, or what follows the window's close (never a wait for the network) */
  private hold = false;
  /** something waits from before (a round, chests): no rules, no lesson */
  private begun = false;
  /** it opens by itself once the scene stands */
  private toOpen = false;
  private built = false;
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
    // the prizes' plates first: drawn in the queue's last step, they went to the graphics card in the frame «КАК ИГРАТЬ» rises in (CI 2026-12-22)
    this.rulesQ = [() => void this.board.ready()];
    rulesAhead(this.rulesQ);
  }

  private build(): void {
    this.built = true;
    this.left = this.alone = this.firstOpened = false;
    this.bd = new Backdrop({ bare: true });
    this.bd.light = L.room.lights.rest;
    this.shade = new Shade();
    this.under = new Container({ label: "stageUnder" });
    this.over = new Container({ label: "stageOver" });
    this.coachLayer = new Container({ label: "coachLayer" });
    this.winLayer = new Container({ label: "winLayer" });
    // the owner chose the open stage (2026-12-18); `?sapBg` in the demo still shows the others
    const bg = variant("sapBg", L.chosen.bg, L.bgs.length), bgLook = bg ? L.bgs[bg - 1] : undefined;
    this.board = new Board({ shown: () => this.s, shade: this.dim }, (h) => {
      this.stir();
      if (telegramOnly()) {
        void openTelegramOnly("spin");
        return;
      }
      // the outcome waits for its window: any hat brings it
      if (this.due && !this.turns.busy) {
        if (this.free()) void this.finish(this.due, false);
        return;
      }
      if (this.showOwed()) return;
      if (deckLeft() && this.free() && !this.turns.play && !roundComing()) return void this.openLeft(h);
      this.coach?.picked();
      void this.turns.tap(h);
    }, bgLook);
    this.turns = new Turns<Hat>(this.board, {
      // (a tap on a hat that is opening still hurries the prize: `busy`)
      can: () => !this.win && !this.deck && !this.rulesDue && !this.coach?.holds && !navBusy() && top()?.id === ID && (this.turns.busy || (!this.due && !this.ending)),
      // a round paid already needs nothing more
      afford: () => roundComing() || nextSpin() !== "none" || sapperLost(), ask: this.ask, say: (l) => this.said(l),
      broke: () => void openAlmost(getWallet().price), failed: (e) => this.failed(e),
      opened: (h) => {
        hatOpened(h.i);
        if (roundHere()?.over) this.hold = true;
      },
      over: (p) => this.finish(p),
    });
    // the same wallet as the home's: the stars open their withdrawal, the tickets' plus buys tries (owner 2026-12-24)
    const sells = (open: () => Promise<unknown>, what: "wallet" | "spin") => (): void => {
      if (this.free()) void (telegramOnly() ? openTelegramOnly(what) : open());
    };
    this.wallet = new WalletRow({ stars: sells(openStars, "wallet"), tries: sells(openShop, "spin") });
    this.priceTag = new PriceTag();
    this.arrow = backArrow(() => back(false, true));
    this.hud = new Container({ label: "hud" });
    this.help = helpButton(() => this.rules());
    this.hud.addChild(this.arrow, this.help, this.wallet);
    this.L = layout();
    this.fit(this.L);
    this.under.addChild(this.board.field);
    this.over.addChild(this.board.top, this.priceTag);
    this.root.addChild(this.bd, this.under, this.shade, this.over, this.hud, this.coachLayer, this.winLayer);
    this.root.eventMode = "passive";
    this.sync();
    this.place(this.L);
    this.takeUp();
  }
  /** What waits from before, as it was left: the round on the table (or how one of a page that is gone ended), else chests of
   *  «Сапёр» not decided. */
  private takeUp(): void {
    const round = sapperWaits(), chests = !round && heldGame() === "mines";
    this.due = null;
    this.ending = this.hold = false;
    if (round) {
      const openings = this.turns.resume(round.play, round.opened.length);
      this.board.restore(openings.map((opening, i) => ({ hat: round.opened[i], opening })));
      if (round.over) this.due = round.play;
    }
    this.begun = !!round || chests || roundComing();
    this.toOpen = !!this.due || chests;
  }

  enter(): void {
    this.stops.push(onFrame(this.frame), onLayout((l) => this.place(l)), onWallet(() => this.sync()));
    const back = () => void this.returned();
    document.addEventListener("visibilitychange", back);
    addEventListener("pointerdown", this.stir);
    this.stops.push(() => document.removeEventListener("visibilitychange", back), () => removeEventListener("pointerdown", this.stir), tgOn("activated", back));
    setRest(this.still);
    // the field that lives by itself is drawn 30 times a second between its jumps; standing under a window, as the window alone asks
    this.stops.push(() => setRest(null), setIdle(() => (this.board.living ? !this.board.acting && this.board.quiet : this.still())));
    probeHook("sapper", () => this.report());
    this.stops.push(() => probeHook("sapper", null));
    this.stir();
    this.board.enter();
    this.warmSheet();
    if (this.turns.play) this.prepareWin(this.turns.play);
    if (this.begun) {
      this.rulesDue = this.rulesFirst = false;
      return;
    }
    // the rules open on every entry (owner 2026-12-21): no hat is taken until they have
    this.rulesDue = sapperRulesWanted();
    this.rulesFirst = true;
    const turns = this.turns;
    // the player may have gone, or begun a game, while something was waited for: the rules and the lesson are for before the first tap only
    const over = (): boolean => this.left || this.turns !== turns || turns.busy || !!turns.play || roundComing();
    void sapperIntroWanted().then(async (wanted) => {
      if (this.left || this.turns !== turns) return;
      this.rulesDue ||= wanted;
      if (over()) return;
      // a newcomer then has the lesson on the field
      if (this.rulesDue) {
        // the window is made in small steps while the scene comes in (`frame`), and rises once the scene stands: made and shown in
        // the frames of the scene's own entrance it stopped the picture for half a second on a slow phone
        await new Promise<void>((done) => (this.rulesMade = done));
        if (this.left || this.turns !== turns) return;
        this.rulesDue = false;
        await this.showRules(over).catch(() => undefined);
      }
      if (!wanted || over()) return;
      this.coach = new Coach({ parent: this.coachLayer, hat: () => this.hatSpot(), nests: () => this.nestsSpot() });
      this.coach.open();
    }).finally(() => void (this.turns === turns && (this.rulesFirst = false)));
  }
  /** the hat the lesson lights first, on the screen: its cell less the air over the hat */
  private hatSpot(): Spot {
    const G = L.grid, H = L.coach.hat, col = H.index % G.cols, row = Math.floor(H.index / G.cols);
    return [box(this.onScreen(G.x + col * G.w, G.y + row * G.h + H.top, G.w, G.h - H.top + H.bottom), H.pad)];
  }
  /** the nests' row on the screen */
  private nestsSpot(): Spot {
    const N = L.nests, w = (N.n - 1) * N.step + N.ring;
    return [box(this.onScreen(L.stage.w / 2 - w / 2, N.y - N.ring / 2, w, N.ring), L.coach.nests.pad)];
  }
  private onScreen(x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
    return { x: this.under.x + x * this.s, y: this.under.y + y * this.s, w: w * this.s, h: h * this.s };
  }
  /** the sheet's pictures come to the GPU one by one, then its pieces are drawn, each in a quiet frame */
  private warmSheet(): void {
    this.warmDue = true;
    void acquire("win", ID, undefined, true).then(() => {
      if (this.left) return;
      this.warm = [];
      almostAhead(getWallet().price, this.warm);
      this.warmDue = false;
    }, () => undefined);
  }

  holdsBack(): boolean {
    return this.hold;
  }
  /** Leaving keeps the round: it waits on the table (services/game/round.ts). */
  leave(): void {
    this.left = true;
    for (const s of this.stops) s();
    this.stops = [];
    this.ahead = [];
    this.warm = [];
    this.rulesQ = [];
    this.rulesDue = false;
    this.rulesMade?.();
    this.rulesMade = null;
    this.turns.dispose();
    // the deck's way into the room still stands on this scene: it goes when that is over (showDeck)
    if (!this.deck) this.tearDown();
  }
  private tearDown(): void {
    if (!this.built) return;
    this.built = false;
    this.win?.dispose();
    this.win = null;
    this.coach?.dispose();
    this.coach = null;
    this.board.dispose();
    dropRules();
    // left from the win window: the sheets' light is back for the next screen, as it was before the window
    warm(heroLight());
    cool(winLights());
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
    this.priceTag.position.set(L.price.x, Math.min(L.price.y, (l.safe.top + homeLook.comp.topInset + homeLook.starsChip.h + L.price.under - y) / this.s));
    this.bd.resize(W, H, W / 2, y + (L.frame.y + L.frame.h * L.room.focusY) * this.s);
    this.shade.resize(W, H);
    this.coach?.fit();
    const BK = playLook.back;
    this.arrow.position.set(l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, l.safe.top + homeLook.comp.topInset + homeLook.starsChip.h / 2);
    this.arrow.arrow.scale.x = l.rtl ? -1 : 1;
    this.placeWallet();
    const w = this.winFit();
    this.winLayer.position.set(w.x, w.y);
    this.winLayer.scale.set(w.s);
  }
  /** «?» at the margin across from the arrow (owner 2026-12-21), the wallet beside it, the chips' gap between; on a screen
   *  too narrow for the three beside the arrow, the wallet ends at the margin and «?» stands under its end */
  private placeWallet(): void {
    const l = this.L, row = this.wallet, gap = homeLook.walletRow.gap, top = l.safe.top + homeLook.comp.topInset, mid = top + homeLook.starsChip.h / 2;
    const long = homeLook.starsChip.w - row.start, arrowEnd = uiLook.back.size / 2 + Math.abs(this.arrow.x - (l.rtl ? l.width : 0));
    // half the chips' gap is enough room by the arrow: a 360 px phone has the three in the row
    const fits = l.width - arrowEnd - gap / 2 - l.margin - HELP - gap >= long;
    const room = fits ? HELP + gap : 0, end = l.width - l.margin - HELP / 2;
    row.fromStart = l.rtl;
    row.room = l.width - arrowEnd - gap / 2 - l.margin - room;
    row.position.set(l.rtl ? l.margin + room - row.start : l.width - l.margin - room - homeLook.starsChip.w, top);
    this.help.position.set(l.rtl ? l.width - end : end, fits ? mid : mid + homeLook.starsChip.h / 2 + gap + HELP / 2);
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
    this.priceTag.text = num(w.price);
    if (this.L) this.placeWallet();
  }
  private dim = (tl: gsap.core.Timeline, at: number, to: number, time: number): void => {
    const R = L.room;
    tl.to(this.shade, { power: to, duration: time, ease: ease.out, overwrite: "auto" }, at);
    tl.to(this.bd, { light: to > 0 ? R.lights.hush : R.lights.rest, duration: time, ease: ease.out, overwrite: "auto" }, at);
  };

  // ---- the turns' words: only the lesson listens (the first hat has opened and more are to come) ----
  private said(line: Line): void {
    if (line === "start" || line === "pair") this.firstOpened = true;
  }

  /** «?»: the rules, when nothing else is going on */
  private rules(): void {
    this.stir();
    if (this.free()) void this.showRules(() => this.left).catch(noticeError);
  }
  /** «КАК ИГРАТЬ», once its pictures are here (the sheet waits for them by itself, and would rise over wherever the player is by
   *  then); `no`: it is not wanted any more */
  private async showRules(no: () => boolean): Promise<void> {
    const turns = this.turns;
    await acquire("win", ID, undefined, true);
    if (no() || this.turns !== turns || !this.free()) return;
    await openSapperRules();
  }
  /** nothing goes on in the scene: a window may open over it */
  private free(): boolean {
    return !(this.turns.busy || this.win || this.deck || this.ending || this.coach?.busy || navBusy() || top()?.id !== ID);
  }

  // ---- the game ----
  private ask = async (): Promise<SapperPlay> => {
    const turns = this.turns;
    const p = await askRound();
    markIntroDone(); // whoever has played does not need the tutorial
    if (!this.left && this.turns === turns) this.prepareWin(p);
    return p;
  };
  /** the window's pictures, then its pieces, ahead */
  private prepareWin(p: SapperPlay): void {
    const turns = this.turns;
    void acquire("win", ID, undefined, true).then(() => {
      if (!this.left && this.turns === turns) this.ahead = winAhead(this.winInfo(p), this.winFit().s);
    }, () => undefined); // the window asks for it again and says what is wrong
  }
  private failed(e: unknown): void {
    if (this.left) return;
    this.hold = false;
    const code = e instanceof ApiError ? e.code : undefined, broke = code === "no_tries" || code === "no_stars";
    if (code !== "busy") endShow();
    if (broke) {
      haptic("error");
      sfx("deny");
    } else if (code !== "busy") {
      if (!(e instanceof ApiError)) console.error(e);
      noticeError(e);
    }
    if (!(e instanceof ApiError) || code === "busy") return;
    // the server may have decided and only the answer was lost: the numbers are read again, and a deck it holds opens. Only then
    // is a try sold: nothing is sold over chests that wait
    void resync().then((waits) => {
      if (waits) return this.resume();
      if (!broke || !this.free()) return;
      // the server out of step with the wallet (it says no tries, the wallet still shows one): the pack shop
      if (nextSpin() === "none") void openAlmost(getWallet().price);
      else void openShop();
    });
  }
  private async returned(): Promise<void> {
    if (document.hidden) return;
    const waits = await onReturn(() => this.turns.busy || !!this.turns.play || !!this.win || this.deck || this.ending || roundComing());
    if (!this.left && !this.showOwed() && waits) await this.resume();
  }
  /** How a round of a page that is gone ended may be learnt only while he stands here (no answer at the start): it is
   *  shown before a new game is paid. */
  private showOwed(): boolean {
    if (this.due || this.turns.play || roundComing() || !this.free()) return false;
    const owed = sapperWaits();
    if (!owed) return false;
    void this.finish(owed.play, false);
    return true;
  }
  /** a deck left undecided (never before the next hat of a round) */
  private async resume(): Promise<void> {
    if (this.left || this.deck || this.win || this.ending || this.due || roundComing() || top()?.id !== ID) return;
    const h = takeHeld();
    if (h) await this.showDeck(h.prize);
  }

  /** Chests left undecided come before a new game: they are won already, and their time runs. */
  private async openLeft(h: Hat): Promise<void> {
    const turns = this.turns;
    if (await deckWaits()) return this.resume();
    // (gone and back meanwhile: the hat tapped is not on this field)
    if (this.left || this.turns !== turns || this.showOwed() || !this.free()) return;
    this.coach?.picked();
    void this.turns.tap(h);
  }
  /** The scene stands: the window of a round that is over, or chests of «Сапёр» not decided. */
  private openWaiting(): void {
    if (this.due) return void this.finish(this.due, false);
    void deckWaits().then((waits) => (waits ? this.resume() : undefined));
  }

  /** The outcome: its window, its chests, a fresh field. `jump`: the three of a kind have still to come into the middle. Left
   *  before the window is up, the round stays on the table. */
  private async finish(p: SapperPlay, jump = true): Promise<void> {
    const turns = this.turns, gone = (): boolean => this.left || this.turns !== turns;
    this.due = p;
    this.ending = true;
    this.toOpen = false;
    try {
      // the game ended at its first hat: the lesson has nothing more to show
      if (this.coach?.waiting) this.coach.opened(true);
      const at = p.bomb || !jump ? { x: L.win.meet.x, y: L.win.meet.y } : await this.board.finish();
      // the pictures may still be on their way: the player can go meanwhile
      this.hold = false;
      if (gone()) return;
      await acquire("win", ID, undefined, true);
      if (gone()) return;
      // on his way out (`leave` comes only when the change ends) or under a sheet: the round waits for a quiet frame
      if (navBusy() || top()?.id !== ID) return void (this.toOpen = true);
      const { act, drop, count } = await this.showWin(p, at);
      if (gone()) return;
      // won videos and a discount: their chests open whatever closed the window (as on the wheel)
      await this.showDeck(p.result.prize, drop);
      drop();
      if (gone()) return;
      // the coupon's «КУПИТЬ»: the bot, as after a spin (scenes/homePlay.ts)
      if (act === "buy" && p.result.play) {
        const url = getOffer()?.url;
        toChat(url ? `${url}_${count}` : "");
      }
      warm(heroLight()); // «не хватает звёзд» may be the next thing to open
      this.turns.play = null;
      gsap.to(this.hud, { alpha: 1, ...playLook.hud });
      await this.board.fresh();
      if (!gone() && act === "again" && nextSpin() === "none") void openAlmost(getWallet().price);
    } catch (e) {
      // the window's pictures did not come: the next hat tries again
      console.error(e);
      if (gone()) return;
      noticeError(e);
      if (!this.due) this.turns.play = null; // (the window had been up: the game is over)
    } finally {
      if (this.turns === turns) this.ending = this.hold = false;
    }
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
  private async showWin(p: SapperPlay, at: { x: number; y: number }): Promise<{ act: WinAction; drop: () => void; count: number }> {
    // the window is up: the prize is counted in, the server learns it was shown, the round is over
    applyWin(p.result);
    sapperSeen();
    this.due = null;
    gameEnded("sapper", p.bomb ? "bomb" : p.result.prize.kind);
    this.ahead = [];
    // the window has a light of its own (the same rays with another edge), and no sheet opens over it: one of the two is enough
    cool(heroLight());
    const f = this.winFit();
    const from = { x: (this.over.x + at.x * this.s - f.x) / f.s, y: (this.over.y + at.y * this.s - f.y) / f.s, s: (L.win.heroK * this.s) / f.s };
    const win = (this.win = new WinWindow(this.winInfo(p), this.L.width, this.L.height, from, f.s));
    // from the moment the window is closed (its entry leaves the history before it has gone) Back waits: two quick ones must
    // not take the scene away under what follows
    this.hold = true;
    pushOverlay("modal", "win", () => win.close("close"));
    setTeleScene("win");
    this.winLayer.addChild(win.dark, win.root);
    this.board.taken();
    this.shade.power = L.room.shade.window;
    gsap.to(this.hud, { alpha: 0, ...playLook.hud });
    if (p.bomb) musicUnder("spin");
    const act = await win.result, count = win.count;
    popOverlay("win");
    this.win = null;
    setTeleScene(ID);
    let dropped = false;
    return { act, count, drop: () => void (dropped || ((dropped = true), win.dispose())) };
  }
  private async showDeck(p: Prize, covered?: () => void): Promise<void> {
    if (p.kind !== "video" && !saleOf(last(), p)) return;
    this.deck = true;
    let gone = false;
    try {
      gone = await openDeck(this.root, this.L, p, covered, "sapper");
    } catch (e) {
      // the chests wait, a discount's too (nobody saw them): the server is asked, and the next tap opens them
      console.error(e);
      noticeError(e);
      leaveDeck();
      void resync();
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
  /** nothing on the screen moves: the picture may stand (core/loop.ts setRest; the lesson on the screen keeps it drawn, its window's
   *  rim pulses) */
  private still = (): boolean => !this.win && !this.deck && !this.coach?.busy && !navBusy() && this.board.quiet && !this.board.living && performance.now() - this.stirred > L.idle.awake * 1000;
  private frame = (dt: number, now: number): void => {
    this.board.live(!this.rulesFirst && !this.coach?.busy && !this.win && !this.deck && !this.due && !this.ending && !navBusy() && top()?.id === ID);
    this.board.step(dt);
    this.priceTag.show(!this.turns.busy && !this.turns.play && !this.win && !this.deck && !this.ending && !roundComing() && spinForStars() && !sapperLost());
    // the work ahead never runs while a window or the lesson is on the screen (a piece taking 20 ms would jerk it: the pieces of «не
    // хватает звёзд» ran under the rising «КАК ИГРАТЬ»). The rules' own steps are small and go first, a few a frame, the hats still
    // landing; the win window's and the sheet's pieces one a frame, once the field stands and nothing else moves (a window going
    // down: a piece of 30 ms under it showed as a jerk of its last frames)
    // (the field lives by itself: between two of its jumps)
    // the window rises in a frame of its own: the queue's last steps (pictures sent to the graphics card) are a frame behind it
    const made = !this.rulesQ.length;
    if (!this.coach?.busy && top()?.id === ID) {
      if (this.rulesQ.length) runAhead(this.rulesQ);
      else if (!this.rulesFirst && this.board.quiet && !this.board.acting && quietFor(0)) (this.ahead.length ? this.ahead : this.warm).shift()?.();
    }
    if (this.rulesMade && made && !navBusy()) {
      this.rulesMade();
      this.rulesMade = null;
    }
    if (this.toOpen && made && !navBusy() && this.board.quiet && top()?.id === ID) {
      this.toOpen = false;
      this.openWaiting();
    }
    this.win?.update(dt, now);
    if (this.firstOpened && this.coach?.waiting && this.board.quiet) {
      this.firstOpened = false;
      this.coach.opened(false);
    }
    this.coach?.update(now);
    // (once the rules are made: what they and the shop of tries draw stays on the graphics card, or their first opening would send it there again)
    if (!this.alone && !navBusy() && !this.rulesQ.length) {
      this.alone = true;
      park(this.root, { bundles: ["win", "shop"], sources: [...openPages(), ...rulesSources(), ...madeRays("shopChest")] }); // frame-ok: once, in the first frame after the way in
    }
  };
  /** for the checks (tests/e2e/sapper.spec.ts) */
  private report(): Record<string, unknown> {
    return {
      s: this.s, coach: this.coach?.report() ?? null, busy: this.turns.busy, playing: !!this.turns.play, still: this.still(), quiet: this.board.quiet, living: this.board.living, win: !!this.win, deck: this.deck,
      // nothing is left to make ahead (tests/bot/open-budget.spec.ts opens a window only then)
      made: !this.warmDue && !this.warm.length && !this.ahead.length && !this.rulesQ.length,
      shade: this.shade.power, light: this.bd.light,
      hats: this.board.hats.map((h) => ({ x: this.under.x + h.x * this.s, y: this.under.y + (h.y + L.grid.turnY) * this.s, state: h.state })),
    };
  }
}

let scene: Sapper | null = null;
/** The scene is known to the navigation from its first visit on. */
export function addSapper(): void {
  if (!scene) register((scene = new Sapper()));
}
/** Into the game from the home (its scene is a piece of the page of its own, fetched at the first visit). */
export async function goSapper(): Promise<void> {
  addSapper();
  await go(ID);
}
