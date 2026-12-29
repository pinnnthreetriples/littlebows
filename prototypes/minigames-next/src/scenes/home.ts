// THE HOME and THE WHEEL GAME are one scene with two modes: the wheel on the home screen is the same wheel that flies
// in and spins, so entering the game is a camera move, never a page or a scene load (old shell/game.js openWheel).
//   home: top bar, winners ticker, the hero (halo, wheel, ticket), the discount bar, the game cards.
//   game: burst glow and rays behind the wheel, the wheel at its game place (the ruby in its hub spins), the wallet capsules.
import { untilBootGone } from "../ui/dom/down";
import gsap from "gsap";
import { Container, RenderLayer, Sprite } from "pixi.js";
import type { Scene } from "../core/nav";
import { back, navBusy, pushOverlay, popOverlay } from "../core/nav";
import { isSleeping, nextFrame, onFrame, setIdle } from "../core/loop";
import { scrolls } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { cue, soundFor } from "../core/sound";
import { gameBar, type GameBar } from "./gameBar";
import { haptic, on as tgOn } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { fetchAhead, hurry, letGo, parkedIn, preload, warmSpread } from "../core/assets";
import { ease, palette, time } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { pedestalLook } from "../design/parts/pedestal";
import { halo as haloTex, rays as raysTex, vignette } from "../fx/textures";
import { approach, clamp01, keyed, lerp, smooth, sprung, sprungPeak, sprungRest } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { Backdrop } from "../ui/pixi/backdrop";
import { Sheen } from "../ui/pixi/sheen";
import { pressable } from "../ui/pixi/kit";
import { ValueChip } from "../ui/pixi/chip";
import { PriceTag } from "../ui/pixi/priceTag";
import { WalletRow } from "../ui/pixi/walletRow";
import { Sticker } from "../ui/pixi/sticker";
import { num, t as tr, time as hms } from "../services/i18n";
import { deckLeft, demoKeys, heldGame, owedOfSapper, owedWheel, playLost, roundHere, spinForStars, streakGift, getOffer, getSectors, getWallet, spinsForNothing, onPractice, nextSpin, offerLeft, onReturn, onWallet, takeHeld, telegramOnly, wheelClosed, type Offer } from "../services/game";
import { DEMO, dev } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { RO, RS } from "../games/wheel/geometry";
import { overlayOpen, SwipeHint } from "../games/wheel/play";
import { ownArrow } from "../ui/pixi/back";
import { jelly } from "../ui/pixi/frames";
import { uiLook } from "../design/parts/ui";
import { playLook } from "../design/parts/play";
import { wheelLook } from "../design/parts/wheel";
import { camera } from "../games/wheel/spin";
import { tickFast } from "../games/wheel/round";
import { fetchTurbo, turboPiece } from "../games/wheel/turboPiece";
import { aheadAtRest } from "../core/ahead";
import { openPrize, giftAhead, giftAway, openStreak, prizesAtRest, openShop, openStars, openTelegramOnly } from "../screens/sheets";
import { sceneViewed } from "../services/events";
import { Rectangle } from "pixi.js";
import { probeHook } from "../core/probe";
import { Avatar } from "./homeAvatar";
import { bringTile, buildGames, cardsFor, layoutGames, type HomeAnim } from "./homeGames";
import { bodyOutline, HOME_K, homeFit, tagEnds, tagK, type HomeFit } from "./homeFit";
import { slideLook } from "../design/parts/slide";
import { MoreCards, type PrizeKind } from "./homeMore";
import { Ticker } from "./homeTicker";
import { Ticket } from "./homeTicket";
import { HomeAsk } from "./homeAsk";
import { HomeGifts } from "./homeGifts";
import { HomeGlide } from "./homeGlide";
import { HomeIntro } from "./homeIntro";
import { HomeNow, type Mode } from "./homeNow";
import { HomeRoom } from "./homeRoom";
import { HomePad } from "./homePad";
import { HomePlay, saysClosed } from "./homePlay";
import { PageScroll } from "./homeScroll";
import { HomeTurbo } from "./homeTurbo";
import { startOver } from "./homeUpdate";
import { OfferPlate } from "./offerPlate";
import { notice, noticeError } from "../ui/notice";
import { skipWhenClear } from "../ui/pixi/clear";
import { stage, type Staged } from "./stage";

const P_ST = pedestalLook.motion;

export function homeScene(): Scene {
  return new Home();
}

class Home implements Scene {
  id = "home";
  root = new Container({ label: "home" });
  private bd = new Backdrop();
  /** the scrolling part: everything of the home except the backdrop and the game layers (old `.scroll`) */
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private more!: MoreCards;
  /** the page's scroll: where, how fast it glides (px/s), how far it can go */
  private scroll = new PageScroll(this.page, {
    can: () => this.free(),
    claimed: () => !!this.room.night?.claimed,
  });
  // game background (burst behind the wheel)
  private burst = new Container({ label: "burst" });
  private burstGlow = new Sprite();
  private burstRays: Sprite[] = [];
  private vig = new Sprite();
  // home parts
  private ui = new Container({ label: "homeUI" });
  /** every additive bit of the home UI (sheens, lit lamps, glowing letters) draws here, after the UI, in one batch */
  private uiGlow = new RenderLayer();
  private top = new Container({ label: "top" });
  private tick!: Ticker;
  private offer!: OfferPlate;
  private games = new Container({ label: "games" });
  private hero = new Container({ label: "hero" });
  private heroHalo = new Sprite();
  private badge!: Ticket;
  private glide!: HomeGlide;
  private heroTap = new Container({ label: "heroTap" });
  // wheel
  private wheel!: WheelView;
  private wheelHolder = new Container({ label: "wheelHolder" });
  // game parts
  private gameUI = new Container({ label: "gameUI" });
  private hud = new Container({ label: "hud" });
  private gameWallet!: WalletRow;
  private fx = new Emitter(true);
  private front = new Emitter(false);
  private late!: HomeTurbo;
  private priceTag = new PriceTag();
  /** made with the home, before the wheel: it paints its hand into the atlas first, and what is painted after keeps its place there */
  private swipeHint = new SwipeHint();
  private gameBack = ownArrow(() => back(false, true));
  /** the ticket's tag, made with the home, before the wheel: what is painted into the atlas after it keeps its place there */
  private badgeTagBg = jelly(H.badge.tag.minW, uiLook.tag.h, "green");
  private backLayer = new Container({ label: "backLayer" });
  // numbers
  /** the top bar's wallet chips: they grow with their numbers, the row keeps its right end */
  private wallet!: WalletRow;
  private now = new HomeNow(this);
  private q = { k: 0 }; // 0 home … 1 game placement
  private stops: (() => void)[] = [];
  private loops: gsap.core.Animation[] = [];
  private homeAnims: HomeAnim[] = [];
  private gameAnims: ((t: number) => void)[] = [];
  private sheens: Sheen[] = [];
  private built = false;
  private L!: Layout;
  /** where everything stands in the window now (scenes/homeFit.ts) */
  private fit!: HomeFit;
  /** the whole window: where a tap drives the turning wheel */
  private window = new Rectangle();
  /** what the backdrop was last told (it is told only when it changes) */
  private bdCam = -1;
  private bdScroll = -1;
  /** the wallet's and the arrow's places in the layout (the camera's lunge moves them away from these) */
  private bar!: GameBar;
  private lunging = false;
  private spread = 0;
  private placeWallet(): void {
    this.bar = gameBar(this.L, this.gameWallet.start, 0, !!this.gameBack);
    this.gameWallet.room = this.bar.wallet.room;
    this.placeSpread();
    // the home's own row: its right end on the column's, or over the panel on the left, where the game's stands too
    const { top } = this.fit, start = this.wallet.start, av = H.layout.avX * top.av, taken = av + (H.top.avStar.x + H.avatarStar.size / 2) * top.av;
    this.wallet.fromStart = top.mirror;
    this.wallet.x = top.mirror ? -start : top.w - H.starsChip.w;
    this.wallet.room = top.w - taken - H.walletRow.gap;
  }
  private placeSpread(): void {
    const CL = H.camera.lunge, sp = this.spread;
    // Arabic: the arrow is on the right, the wallet on the left, its row growing away from there
    const side = this.L.rtl ? -1 : 1, { back, wallet } = this.bar;
    this.hud.position.set(wallet.x + CL.spread.hud[0] * sp * side, wallet.y + CL.spread.hud[1] * sp);
    this.gameBack?.position.set(back.x + CL.spread.back[0] * sp * side, back.y + CL.spread.back[1] * sp);
  }
  private lastSec = 0;
  private room!: HomeRoom;
  /** the slide the swipe hands the home's hero to: the first one is the day */
  private heroTapOn = true;
  private layoutStop: (() => void) | null = null;
  private stopPractice: (() => void) | null = null;
  private lesson!: HomeIntro;
  private ask!: HomeAsk;
  private days!: HomeGifts;
  private play!: HomePlay;
  private pad!: HomePad;

  /** nothing stands over the home, a window neither, and nothing goes on in it */
  private free(): boolean {
    return !this.now.taken() && !navBusy();
  }

  async prepare(): Promise<void> {
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.more = new MoreCards((kind) => void this.openPrize(kind));
    const sectors = getSectors();
    this.wheel = new WheelView(sectors.map((s) => s.prize), { pedestal: 0, onTick: (sp) => tickFast(sp) && haptic("tick") });
    // the wheel is painted: nothing in its sheets is drawn by itself (tests/unit/painted-pages.test.ts)
    letGo("wheel", () => true);
    // isolate the wheel's per-frame rig/light visibility toggles from the surrounding home UI batcher & index buffer
    this.wheel.root.isRenderGroup = true;
    this.wheelHolder.addChild(this.wheel.root);
    // closed, it is dimmed as the card of a game still to come is; the page starts over when it is back (homeUpdate.ts)
    if (wheelClosed()) this.wheelHolder.tint = palette[H.gameCard.soon.tint];
    this.late = new HomeTurbo(this.wheel, this.root, this.burst, this.gameUI, () => this.fit);
    // game background: glow + two ray fans, under the wheel
    this.burstGlow.texture = haloTex();
    this.burstGlow.anchor.set(0.5);
    this.burstGlow.blendMode = "add";
    for (const [k, a] of [["g1", H.life2.ray1Alpha], ["g2", H.life2.ray2Alpha]] as const) {
      const r = new Sprite(raysTex(k, "gold3", 0.5));
      r.anchor.set(0.5);
      r.blendMode = "add";
      r.alpha = a;
      this.burstRays.push(r);
    }
    this.burst.addChild(this.burstGlow, ...this.burstRays);
    this.burst.alpha = 0;
    this.vig.texture = vignette();
    this.vig.anchor.set(0.5);
    this.vig.alpha = 0;
    skipWhenClear(this.vig);
    this.buildTop();
    this.tick = new Ticker();
    this.homeAnims.push({ el: this.tick, fn: (t) => this.tick.anim(t) });
    this.sheens.push(this.tick.tickSheen);
    this.buildHero();
    this.buildOffer();
    this.buildCards();
    this.buildGame();
    this.room = new HomeRoom({
      now: this.now,
      slide: {
        day: { wheel: this.wheel, ticket: this.badge.badgeBox, lamps: this.tick.tickLampsOn },
        fx: this.fx,
        pageY: () => this.page.y,
        scrolled: () => this.scroll.dragging,
        can: () => this.free(),
        lit: () => !!this.now.intro,
        hold: (on) => (this.page.interactiveChildren = !on),
      },
      put: (n) => {
        this.root.addChildAt(n.sky, this.root.getChildIndex(this.bd) + 1);
        this.page.addChildAt(n.below, this.page.getChildIndex(this.wheelHolder) + 1);
        this.page.addChildAt(n.above, this.page.getChildIndex(this.badge) + 1);
      },
      shown: () => this.entered && !this.covered,
      layout: () => this.L,
      enterGame: () => this.enterGame(),
    });
    this.ui.addChild(this.more, this.tick, this.offer, this.games, this.top);
    this.glide = new HomeGlide(this.heroHalo, this.badge, this.games, this.more, this.offer, this.bd);
    this.more.sync();
    this.uiGlow.attach(...this.sheens, ...this.tick.tickLampsOn);
    this.lesson = new HomeIntro(this.now, this.root, this.wheel, this.badge, () => this.fit.ticket.stays, this.room, () => {
      if (this.offer.has || this.L.arrange !== "stack") return;
      this.offerMoved = true;
      this.syncOffer();
    });
    this.days = new HomeGifts({ now: this.now, wallet: this.wallet, gameWallet: this.gameWallet, gameBack: this.gameBack, room: this.room, offer: this.offer, syncOffer: () => this.syncOffer(true) });
    this.play = new HomePlay({
      now: this.now, wheel: this.wheel, late: this.late, days: this.days, fx: this.fx,
      front: this.front, root: this.root, page: this.page, gameUI: this.gameUI, hud: this.hud, gameBack: this.gameBack,
      layout: () => this.L,
      window: this.window,
      fit: () => this.fit,
      enterGame: (won) => this.enterGame(won),
      openShop: () => this.openShop(),
      openSapper: () => this.openSapper(),
      grab: () => this.pad.grab,
    });
    this.ask = new HomeAsk(this.now, () => this.enterGame());
    this.page.addChild(this.hero, this.wheelHolder, this.heroTap, this.badge, this.room.edgeLayer, this.ui, this.uiGlow);
    // the back arrow's own layer, above everything of the game (it is hidden for the spin and the win window)
    this.root.addChild(this.bd, this.burst, this.page, this.vig, this.gameUI, this.fx, this.front, this.late.turboTop, this.play.winLayer, this.backLayer);
    this.late.turboTop.eventMode = "none";
    // light and particles only: never hit-tested
    for (const c of [this.burst, this.vig, this.fx, this.front]) c.eventMode = "none";
    this.pad = new HomePad(this.now, this.wheel, this.page, this.play, this.swipeHint, () => this.fit.wheel.u);
    this.gameUI.addChildAt(this.pad.grabPad, 0);
    if (this.gameBack) this.backLayer.addChild(this.gameBack);
    this.stopPractice = onPractice(() => {
      this.wheel.pick = -1;
      this.lesson.introTried = false; // another player may look at the home now: a newcomer has the lesson
      this.layoutAll(layout());
      this.room.night?.syncKeys();
    });
    // during cruise a tap anywhere drives the wheel (the result is already decided; taps only change the show)
    this.root.on("pointerdown", (e) => {
      const sp = this.play.spinCtl;
      if (!sp || !sp.tap()) return;
      this.late.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
    });
    // the turbo's pictures and code: the start did not wait for them. They are asked for now, the first after it, and have the loading
    // screen's ending, the way into the game and the camera's to come in
    this.late.turboCame = fetchTurbo().then(() => aheadAtRest((q) => this.late.readyGame(q)), () => undefined);
    this.layoutStop = onLayout((l) => this.layoutAll(l));
    this.layoutAll(layout());
    onWallet(() => {
      // under another scene (the sapper pays on every game) nobody sees it: the numbers are set when the home is back
      if (this.covered) {
        this.stale = true;
        return;
      }
      this.syncCards();
      this.syncNumbers(true);
      this.syncMore();
      // the last: another layout after it would cut its glide short
      this.syncOffer();
      if (this.room.nightDue) this.room.maybeNight();
    });
    // the night slide comes a moment after the home shows: its pictures must not hold up the home's own (the demo's
    // ?slide=night and ?auto=room, and the checks, ask for it at once)
    if (dev("slide") === "night") this.room.dueNight();
    else gsap.delayedCall(H.timing.nightAfter, () => void this.late.turboCame.then(() => this.room.dueNight()));
    this.syncNumbers(false);
    stage.home = {
      free: () => this.free(),
      win: (p) => this.play.stagedWin(p),
      deck: (p) => this.play.resumeDeck(p),
      play: () => this.enterGame(),
      lesson: () => ((this.lesson.introTried = false), this.lesson.maybeIntro()),
      door: async () => void (await this.room.maybeNight(true))?.goTo(1),
      gifts: () => this.scroll.toEnd(),
      land: this.days.gifts,
    };
  }

  // ------------------------------------------------------------------ top bar
  private buildTop(): void {
    const av = new Avatar();
    this.homeAnims.push({ el: av, fn: (t) => av.anim(t) });
    // the wallet, the same in the game, «Сапёр» and the room (ui/pixi/walletRow.ts): the stars open their withdrawal (how
    // many are missing, when its window opens: owner 2026-12-24); the tickets and their plus buy tries (owner 2026-12-15: the stars chip opened a sheet
    // of tries, as the tickets did, and nothing led to the stars)
    const wallet = new WalletRow({ stars: () => this.openStars(), tries: () => this.openShop() });
    this.wallet = wallet;
    this.homeAnims.push({ el: wallet, fn: (t) => wallet.live(t) });
    this.uiGlow.attach(wallet.stars.sheen, wallet.tries.sheen);
    this.top.addChild(av, wallet);
  }

  // ------------------------------------------------------------------ hero: halo, ticket badge
  private buildHero(): void {
    this.heroHalo.texture = haloTex();
    this.heroHalo.anchor.set(0.5);
    this.heroHalo.blendMode = "add";
    skipWhenClear(this.heroHalo);
    this.hero.addChild(this.heroHalo);
    this.badge = new Ticket(this.badgeTagBg);
    pressable(this.heroTap, () => void this.play.toWheel());
    this.heroTap.on("pointerdown", () => this.wheel.press());
    // in the panel the ticket is a button of its own: into the game, and there the next spin
    this.badge.button(() => (this.now.mode === "home" ? void this.play.toWheel() : this.pad.pressTicket()));
    this.badge.face.on("pointerdown", () => this.wheel.press());
  }
  private heroK = 1;

  // ------------------------------------------------------------------ offer bar
  private buildOffer(): void {
    this.offer = new OfferPlate();
    this.homeAnims.push({ el: this.offer, fn: (t) => this.offer.anim(t) });
    this.sheens.push(this.offer.sheen);
    this.syncOffer();
  }

  /** The plate follows the player's discount (on every reading of the server's data, and when its time runs out): its
   * percent, its clock, the line of what it is for (only for the regular videos, the scope "video"); no discount, no
   * plate, and the home closes up the place it took. */
  private syncOffer(atOnce = false): void {
    const o: Offer | null = getOffer(), had = this.offer.has;
    // the plate came or went, or its words changed: the home lays itself out again (in the game it does so on the way back). While it is
    // busy that waits (`frame`), but for a gift on its way to the plate (`atOnce`): the plate's place is needed now
    if (this.offer.set(o, hms(o ? offerLeft(o) : 0))) this.offerMoved = true;
    if (!this.L || !this.offerMoved || this.now.mode !== "home" || (this.now.busy && !atOnce)) return;
    const was = this.fit;
    this.layoutAll(this.L);
    // (beside a panel the wheel keeps its size, only the panel is laid out anew; a gift's plate is shown by the gift)
    if (this.L.arrange === "stack") this.glide.from(was, !had && this.offer.has && !atOnce);
  }
  /** the plate (or the lesson, which takes its room) came or went and the home is not laid out for it yet */
  private offerMoved = false;

  /** The games' cards: built with the home, and anew when a game was opened to this player or closed meanwhile. */
  private buildCards(): boolean {
    if (this.cards === cardsFor()) return false;
    this.cards = cardsFor();
    buildGames(this.games, this.uiGlow, this.homeAnims, {
      free: () => this.now.mode === "home" && !this.now.busy && !navBusy(), sapper: () => this.openSapper(), reels: () => this.openReels(),
      // (a round or an outcome of it waits: its tile lets him in, the game closed meanwhile or not)
      waits: () => !!roundHere() || !!owedOfSapper() || heldGame() === "mines",
    });
    return true;
  }
  private cards = "";
  private syncCards(): void {
    void bringTile();
    const were = this.games.children.length;
    if (!this.L || this.now.mode !== "home" || this.now.busy || !this.buildCards()) return;
    this.layoutAll(this.L);
    // (before the entrance nobody has seen one card alone)
    if (this.entered && were === 1 && this.games.children.length > were) this.partCards();
  }
  /** One card gave way to two: they part from the row's middle, the new one coming up from under the old one. A part of the entrance: a new
   *  layout ends it at once. */
  private partCards(): void {
    const [reels, sapper] = this.games.children, x = (reels.x + sapper.x) / 2;
    const tl = (this.enterTl = gsap.timeline({ onComplete: () => (this.enterTl = null) }));
    tl.from([reels, sapper], { x, duration: time.long2, ease: ease.out }, 0);
    tl.from(reels, { alpha: 0, duration: time.long2, ease: ease.out }, 0);
  }

  /** «Сапёр» is a scene of its own, fetched at the first tap; «Барабаны» too. */
  private openSapper(): Promise<void> {
    return this.openGame(async () => (await import("./sapper")).goSapper());
  }
  private openReels(): Promise<void> {
    return this.openGame(async () => {
      // a visitor of the site plays in Telegram: he is told so before the game is fetched
      if (telegramOnly()) return void openTelegramOnly("spin");
      const [scene, { reelsEnter }] = await Promise.all([import("./reels"), import("../services/reels")]);
      if ((await reelsEnter()) === "off") notice("alert", tr("reels.closed"));
      else await scene.goReels();
    });
  }
  private async openGame(into: () => Promise<void>): Promise<void> {
    if (this.now.busy || this.now.mode !== "home" || navBusy()) return;
    this.now.busy = true;
    try {
      await hurry(into);
    } catch (e) {
      console.error(e);
      noticeError(e);
    } finally {
      this.now.busy = false;
      // the way in may have learned that the game is closed; the card's own answer to the tap ends first
      setTimeout(() => this.syncCards());
    }
  }

  // ------------------------------------------------------------------ game mode parts
  private buildGame(): void {
    // wallet capsules (top right)
    const row = new WalletRow({ stars: () => this.openStars(), tries: () => this.openShop() });
    this.gameWallet = row;
    this.hud.addChild(row);
    this.gameAnims.push((t) => row.live(t));
    // back to home: Telegram's BackButton, plus a small arrow on screen outside Telegram
    this.gameUI.addChild(this.hud, this.priceTag);
    this.gameUI.alpha = 0;
    this.gameUI.visible = false;
  }

  // ------------------------------------------------------------------ layout
  private layoutAll(l: Layout): void {
    // a new window size while the home still comes in (Telegram's sheet opening): the entrance ends at once, else its
    // tweens would bring the plate and the cards back to the old window's places, over the wheel (owner 2026-12-18)
    this.enterTl?.progress(1);
    // turned on the way into the game: the home's parts have left at once, they would fly by the old window's places
    this.leaving?.progress(1);
    this.L = l;
    this.offerMoved = false;
    const practice = spinsForNothing(); // a made-up player sees his own page: the crown at the edge says whose it is
    const words = this.badge.ticketWords(), W = l.width, Hh = l.height;
    const f = (this.fit = homeFit(l, { ticker: this.tick.tickOn || practice, plate: this.offer.has, lesson: !!this.now.intro, gifts: this.more.count }, words, this.badge.everWords(getWallet())));
    const { top, hero, ticket, gifts, wheel } = f;
    this.window.width = W;
    this.window.height = Hh;
    // top bar
    const [av] = this.top.children as Container[];
    this.top.position.set(Math.round(top.x), Math.round(top.y));
    av.scale.set(top.av);
    av.position.set(top.mirror ? top.w - H.layout.avX * top.av : H.layout.avX * top.av, H.layout.barMidY);
    // ticker
    this.tick.visible = f.ticker !== null;
    if (f.ticker !== null) this.tick.layout(top.x, f.ticker, top.w, practice);
    layoutGames(this.games, f.cards);
    // on whole pixels: words drawn half a pixel off are smeared over two (soft on screens of one pixel per point)
    this.offer.position.set(Math.round(f.plate.x), Math.round(f.plate.y));
    this.offer.layout(f.plate.w, f.ticket.stays);
    const sectionH = this.more.layout(gifts.w, gifts.cols, l.rtl, gifts.alike);
    this.scroll.reach(gifts.fold ? Math.max(0, gifts.y + sectionH + l.safe.bottom - Hh) : 0);
    // the hero
    this.heroK = hero.k;
    // the wheel, its light, the ticket, the cards' row, the gifts, the backdrop
    this.glide.put(f, l);
    this.room.layout({ W, H: Hh, cx: hero.wheel.x, s: hero.wheel.k, rtl: l.rtl, ...f.night });
    this.badge.badgeTag.scale.set(tagK(ticket.s, words));
    this.badge.keepTag(ticket.end);
    this.badge.shapeTicket();
    this.heroTap.hitArea = new Rectangle(hero.x, hero.y, hero.w, hero.h);
    // the wheel's game
    if (this.wheel.stand) this.wheel.stand.cut = wheel.cut;
    this.burstGlow.width = this.burstGlow.height = H.layout.burstSize * wheel.u;
    this.burstRays.forEach((r) => (r.width = r.height = H.layout.burstSize * wheel.u));
    this.vig.position.set(f.show.mid, Hh * H.comp.vigY);
    this.vig.width = W * H.comp.vigW;
    this.vig.height = Hh * H.comp.vigH;
    this.pad.grabPad.hitArea = new Rectangle(f.pad.x, f.pad.y, f.pad.w, f.pad.h);
    this.gameWallet.fromStart = l.rtl;
    this.placeWallet();
    if (this.gameBack) this.gameBack.arrow.scale.x = l.rtl ? -1 : 1;
    this.late.placeTapHint();
    this.late.placeTurbo();
    if (f.price) {
      this.priceTag.position.set(f.price.x, f.price.y);
      this.priceTag.fit(f.price.k);
    }
    // the win window's stage
    this.play.winLayer.position.set(f.stage.x, f.stage.y);
    this.play.winLayer.scale.set(f.stage.s);
  }

  // ------------------------------------------------------------------ numbers
  private syncNumbers(bump: boolean): void {
    const w = getWallet();
    const setN = (c: Sticker | ValueChip, v: string) => {
      if (c.text === v) return;
      c.text = v;
      const s = c instanceof ValueChip ? c.num : c;
      if (bump) gsap.fromTo(s.scale, { x: H.bump.from, y: H.bump.from }, { x: H.bump.to, y: H.bump.to, duration: time.xlong1, ease: ease.spring });
    };
    for (const row of [this.wallet, this.gameWallet]) {
      setN(row.stars.chip, num(w.stars));
      setN(row.tries.chip, num(w.tries));
    }
    if (this.L) this.placeWallet();
    this.priceTag.text = num(w.price);
    const nx = nextSpin();
    // nothing to spin with: the button says «КУПИТЬ» (a dimmed «×0» ticket looked broken) and sells, the tag says why
    const none = !w.free && nx === "none" && !wheelClosed(), left = deckLeft();
    this.badge.badgeText.text = left ? tr("win.open.short") : none ? tr("win.buy") : tr("wheel.spin");
    // the owner's practice spins for nothing: «БЕСПЛАТНО»
    const tag = left ? tr("home.prizeWaits") : wheelClosed() ? tr("home.soonTag") : w.free || spinsForNothing() ? tr("home.free") : w.tries > 0 ? tr("home.triesTag", { n: w.tries }) : nx === "stars" ? tr("home.forPrice", { price: w.price }) : tr("home.noTries");
    if (this.badge.badgeTagText.text !== tag) {
      this.badge.badgeTagText.text = tag;
      const grew = this.badge.layoutTag() && !!this.L;
      // a wider tag reaches lower on the tilted ticket: the home keeps the plate clear of it
      if (grew && this.now.mode === "home" && !this.now.busy) this.layoutAll(this.L);
    }
  }

  // ------------------------------------------------------------------ frame
  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    const nt = this.room.night;
    if (this.bd.visible) this.bd.update(t);
    const S = this.wheel.S;
    // the camera's move in draws back first (k < 0 for a moment): the wheel's place follows it, everything else stays in 0..1
    const qm = this.q.k, q = Math.max(0, qm);
    // wheel placement: home ⇄ game camera
    const z = Math.max(0, S.z), hp = this.glide.wheel, { idle, near, u: gs } = this.fit.wheel;
    const camK = lerp(idle.k, near.k, S.z), camY = lerp(idle.y, near.y, S.z), gx = lerp(idle.x, near.x, S.z);
    const tense = 1 + H.camera.tense * S.tense + S.punch;
    const shX = S.shake * H.shake.ampX * Math.sin(H.shake.freqX * t) * gs, shY = S.shake * H.shake.ampY * Math.sin(H.shake.freqY * t + H.shake.phaseY) * gs;
    this.scroll.stepScroll(dt);
    this.page.y = -this.scroll.y;
    nt?.update(dt, t, qm);
    if (!nt) {
      const ui = 1 - smooth(0, slideLook.game.fade, qm);
      this.room.edgeLayer.alpha = ui;
      this.room.edgeLayer.visible = ui > slideLook.snap.eps;
      this.room.edgeTab.live(this.room.tabEnter.k * ui, t, !!this.now.intro);
      this.room.edgeTab.eventMode = this.free() && qm <= 0 && this.room.tabEnter.k >= 1 ? "static" : "none";
    }
    // the wheel lives in the scrolling page: home place in the page's own space, game place on the screen
    this.wheel.root.position.set(lerp(hp.x, gx, qm) + shX, lerp(hp.y, camY - this.page.y, qm) + shY);
    this.wheel.root.scale.set(lerp(hp.k, camK, qm) * tense);
    nt?.dayApply(this.wheel);
    // the backdrop's layers move against the wheel: they grow with the camera (the spin's lunge too) and follow the scroll
    // …with a lag: the far layers arrive a moment after the wheel, which gives the move its depth
    const CL = H.camera.lunge, want = CL.parallax.game * q + CL.parallax.spin * clamp01(z);
    const cam = Math.abs(want - this.bdCam) < CL.parallax.still ? want : approach(this.bdCam, want, CL.parallax.lag, dt);
    if (cam !== this.bdCam) this.bd.setCamera((this.bdCam = cam));
    if (this.scroll.y !== this.bdScroll) this.bd.setScroll((this.bdScroll = this.scroll.y));
    // half of a frame's work: not for a wheel nobody sees (the night slide; a deck or a chest that covers the page). A spin goes on
    if ((this.page.renderable && this.wheel.root.visible) || S.spinning) this.wheel.update(dt, t);
    // home life
    this.heroHalo.alpha = (1 - H.life2.haloDip * (0.5 - 0.5 * Math.cos((t / H.life2.haloPeriod) * Math.PI * 2))) * (nt?.dayShare ?? 1) * this.bd.aura;
    this.heroHalo.scale.set((this.heroHalo.texture.width ? this.heroHalo.width / this.heroHalo.texture.width : H.life.haloFallback) * 1);
    if (nt) {
      // the day's backdrop goes under the night's sky
      this.bd.visible = nt.dayBackdrop;
      this.bd.sleeping = !nt.dayBackdrop;
    }
    // only the day slide answers a tap on the hero (in the game it is the wheel's own: homePad.ts)
    const day = (nt?.atDay ?? true) && this.now.mode === "home";
    if (day !== this.heroTapOn) {
      this.heroTapOn = day;
      this.heroTap.eventMode = day ? "static" : "none";
    }
    if (this.ui.visible) for (const a of this.homeAnims) a.fn(t);
    if (this.ui.visible) this.more.update(t, -this.page.y, -this.page.y + this.L.height);
    if (this.ui.visible) for (const s of this.sheens) s.tick(t);
    // game life
    // under an open win window the dark cover hides these anyway: switching them off keeps the full-screen layers in budget
    this.burst.alpha = q * this.play.under.v;
    // the throw's flash: the light behind the wheel swells and its rays brighten, the screen's edges darken
    const lg = S.lunge;
    if (lg > 0 || this.lunging) {
      this.lunging = lg > 0;
      const size = H.layout.burstSize * gs * (1 + lg * CL.burst.scale);
      this.burstGlow.width = this.burstGlow.height = size;
      this.burstRays.forEach((r, i) => (r.width = r.height = size, (r.alpha = (i ? H.life2.ray2Alpha : H.life2.ray1Alpha) * (1 + lg * CL.burst.rays))));
    }
    // the wallet and the arrow step away from the centre as the camera comes in, and come back with it
    const sp = clamp01(z);
    if (sp !== this.spread) {
      this.spread = sp;
      this.placeSpread();
    }
    this.burst.visible = this.burst.alpha > H.life2.minAlpha;
    this.burst.position.set(gx, lerp(idle.y, near.y - H.comp.lightUp * near.k, clamp01(z)));
    this.burstRays[0].rotation = (t / H.life2.rays1S) * Math.PI * 2;
    this.burstRays[1].rotation = H.life.ray2Phase - (t / H.life2.rays2S) * Math.PI * 2;
    this.vig.alpha = Math.min(1, S.tense * H.life2.vigTense + S.lunge * CL.vig);
    if (this.gameUI.visible) for (const f of this.gameAnims) f(t);
    this.late.turboTop.visible = this.gameUI.visible;
    this.late.turboTop.alpha = this.gameUI.alpha;
    this.backLayer.visible = this.gameUI.visible && !this.now.chestOpen;
    this.backLayer.alpha = this.now.win ? 1 : this.gameUI.alpha;
    // turbo lamps & arcs live only in game mode: running them while hidden on home toggled child visibility every frame
    // and forced a full RenderGroup/index-buffer rebuild at 30–60 Hz
    const turbo = this.late.turboMade; // none yet: it is still on its way
    if (turbo && (this.now.mode === "game" || qm > 0 || S.spinning || S.heat > 0 || this.late.turboTop.visible)) {
      turbo.place(this.wheel.root.x, this.wheel.root.y + this.page.y, RO * this.wheel.root.scale.x, this.fit.show);
      turbo.update(S, t, dt, this.L.width, this.L.height);
    }
    if (this.gameBack) this.gameBack.renderable = !this.late.turboMade?.plaqueUp;
    // no hint over an open chest, win window, sheet or scene change (owner 2026-12-15: a hand stayed over the chest's summary)
    const covered = this.now.chestOpen || !!this.now.win || overlayOpen(["wheelGame"]);
    const waiting = !covered && !wheelClosed() && this.now.mode === "game" && this.gameUI.alpha > playLook.swipe.fadeIn && !this.now.busy && !S.spinning && !this.pad.grab.held && z < playLook.swipe.zMax;
    if (covered) {
      this.swipeHint.hold(t);
      this.late.tapMade?.hold();
    }
    this.swipeHint.update(t, waiting);
    this.priceTag.show(!!this.fit.price && waiting && spinForStars() && !playLost());
    this.ticketFrame(t, z, waiting);
    // the ruby, the spin button, swells softly while the wheel waits for the player
    this.wheel.hubPulse = waiting ? H.hub.pulse * (0.5 - 0.5 * Math.cos((t / H.hub.period) * Math.PI * 2)) : 0;
    if (!covered) this.late.tapMade?.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.now.win?.update(dt, now);
    // once a second: the offer clock
    const sec = Math.floor(t);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      if (this.ui.visible && (this.offer.has || this.offerMoved)) {
        const o = getOffer();
        if (o && !this.offerMoved) this.offer.setClock(hms(offerLeft(o)));
        else this.syncOffer();
      }
    }
  };

  /** The ticket of the panel waits for the next spin in the game too, and lives there as on the home; it leaves as the camera comes in, and
   *  goes out and lights up with the wheel, which is dimmed under a win and a chest. Under the wheel it has gone with the home. Asked every
   *  frame, so a turned phone has it as it is there. */
  private ticketFrame(t: number, z: number, waiting: boolean): void {
    const T = this.badge, now = this.now, home = now.mode === "home", dim = H.timing.dimAlpha;
    if (this.fit.ticket.stays) {
      T.alpha = clamp01((this.wheel.root.alpha - dim) / (1 - dim)) * (1 - smooth(0, H.panel.ticket.gone, z));
      T.rotation = 0;
    } else if (!home && !this.leaving) T.alpha = 0;
    if (T.alpha > 0) T.anim(t);
    const live = this.fit.ticket.stays && (home ? this.heroTapOn && !now.busy : waiting || now.entering);
    T.face.eventMode = live ? "static" : "none";
  }

  /** Nothing decisive moves: only the home's ambient loops (sway, lamps, halos). core/loop.ts then draws it at 30 frames a
   *  second once no finger touched the screen for a while; a spin, a win, a chest, the camera, a drag or flying sparks keep 60. */
  private quiet = (): boolean => {
    const S = this.wheel.S;
    return !this.now.busy && !S.spinning && S.omega === 0 && S.lunge <= 0 && !this.now.win && !this.now.chestOpen && !this.scroll.dragging && !this.pad.grab.held
      && this.scroll.v === 0 && !navBusy() && this.fx.count === 0 && this.front.count === 0 && !(this.room.night?.moving ?? false);
  };

  /** another scene stands over the home; its numbers wait */
  private covered = false;
  private stale = false;
  enter(params?: unknown): void {
    this.covered = false;
    if (this.now.mode === "game") soundFor("wheel");
    if (this.stale) {
      this.stale = false;
      this.syncCards();
      this.syncNumbers(false);
      this.syncMore();
      this.syncOffer();
      this.room.maybeNight();
    }
    this.bd.sleeping = false;
    // back over another screen: what the day's side had on the graphics card goes there again while the home rests, a picture a frame
    const day = parkedIn(this.root), one = (): void => {
      day.shift()?.();
      if (day.length) void nextFrame().then(() => aheadAtRest((q) => q.unshift(one)));
    };
    if (day.length) aheadAtRest((q) => q.unshift(one));
    this.stops.push(onFrame(this.frame), this.scroll.listenScroll());
    this.stops.push(setIdle(this.quiet));
    this.room.listenNight();
    // the win pictures come in the background while the player looks at the home
    void this.late.turboCame.then(() => {
      preload("win", 3);
      // the gifts of «ДНИ ПОДРЯД» with them, but not onto the GPU: that is for their window (screens/sheets/streak.ts)
      gsap.delayedCall(3, () => void fetchAhead("streak").catch(() => undefined)); // not-look: the wait of the line above
    });
    // the parts arrive one by one only when the game opens. Back from the profile or the room the home is already whole:
    // the scenes' own cross-fade shows it (played again, the entrance left it half empty under that fade, its plates
    // and cards still rising: owner 2026-12-16, «странная анимация перехода из профиля на главный экран»)
    if (!this.entered) {
      // from here on the home hears that the picture of the reels' card has come: the start did not wait for it
      this.syncCards();
      this.entrance();
    }
    this.entered = true;
    if ((params as Staged | undefined)?.staged) {
      // the day's wheel from the top, and nothing opens by itself
      this.lesson.introTried = this.visited = true;
      this.scroll.y = this.scroll.v = 0;
      this.room.night?.jump(0);
      return;
    }
    // the last day of the withdrawal window: after the tutorial, a deck or the three chests, never over a spin
    void this.lesson.maybeIntro().then(() => this.ask.askWithdraw());
    const gift = streakGift();
    if (gift) {
      this.days.giftMade = false;
      void giftAhead(gift).then(() => (this.days.giftMade = true));
      this.days.askGift();
    }
    this.stops.push(() => this.ask.askCall?.kill(), () => this.days.giftCall?.kill());
    if (DEMO) {
      const show = dev("show");
      if (show !== null) gsap.delayedCall(H.timing.showDelay, () => void this.enterGame().then(() => this.play.showWin(Number(show))));
      // demo ?streak=3 | 2:play | lost | start: «ДНИ ПОДРЯД» in that state
      const streak = dev("streak");
      if (streak !== null) gsap.delayedCall(H.timing.showDelay, () => void openStreak(streak, this.days.gifts).then((spin) => (spin ? this.enterGame() : undefined)));
      // demo ?auto: the wheel spins by itself (onto ?to=N), lands and opens the win from its cell; again once the window closes
      // (?auto=room: through the door into the secret room, which spins by itself the same way)
      const auto = dev("auto");
      const toRoom = (): void => void (this.now.busy || !this.room.night ? gsap.delayedCall(H.timing.showDelay, toRoom) : this.room.openRoom());
      if (auto === "room") gsap.delayedCall(H.timing.showDelay, () => void this.room.maybeNight().then(toRoom));
      else if (auto !== null) gsap.delayedCall(H.timing.showDelay, () => void this.enterGame().then(() => this.play.spin()));
    }
    // a deck the player left undecided (closed or reloaded the app in the middle of it) opens again
    this.play.bringDeck();
    // back from the background: the server's numbers are read again, and a deck left open elsewhere comes back
    const back = () => {
      if (document.hidden || isSleeping()) return;
      void onReturn(() => this.now.busy || this.wheel.S.spinning || !!this.now.win || this.now.chestOpen || this.now.resuming).then((yes) => {
        // (never under an open sheet: the next tap on the wheel opens it, or the next look)
        // (chests of «Сапёр» wait for his own way there)
        const h = yes && !overlayOpen(["wheelGame"]) && heldGame() !== "mines" ? takeHeld() : null;
        if (streakGift()) this.days.askGift();
        if (h) void this.play.resumeDeck(h.prize);
        else if (owedWheel()) this.play.bringDeck();
        // (at the room's door too it waits: the new page stands at the day's wheel)
        else if (!this.now.taken() && this.quiet() && (!this.room.night || this.room.night.atDay)) startOver(cameBack);
      });
    };
    let cameBack = -Infinity;
    const returned = () => {
      if (!document.hidden) cameBack = performance.now();
      back();
    };
    document.addEventListener("visibilitychange", returned);
    const idle = setInterval(back, 45_000);
    this.stops.push(() => document.removeEventListener("visibilitychange", returned), tgOn("activated", returned), () => clearInterval(idle));
    // the demo's checks open the last video prize's chest again (memory over several chests in a row)
    if (DEMO) probeHook("chestAgain", () => (this.play.lastDeck && !this.now.chestOpen ? void this.play.openDeck(this.play.lastDeck) : undefined));
    probeHook("homeRects", () => this.rects());
    probeHook("homeEntrance", () => ({ wheel: this.wheelHolder.scale.x, aura: this.bd.aura }));
    probeHook("spinShow", () => this.spinShow());
    // the checks: the slide's place; `homeSlideTo(1)` goes to the night, `({ hold: 0.5 })` stops half way, `({ hold: null })` lets go
    probeHook("homeSlide", () => this.room.night?.state() ?? { p: 0, slide: 0, locked: true });
    probeHook("homeKeys", (n: number) => demoKeys(n));
    probeHook("homeSlideTo", (a: unknown) => {
      const n = this.room.night;
      if (!n) return;
      if (typeof a === "number") void n.goTo(a ? 1 : 0);
      else n.hold((a as { hold: number | null }).hold);
    });
    this.stops.push(() => probeHook("chestAgain", null), () => probeHook("homeRects", null), () => probeHook("homeEntrance", null), () => probeHook("spinShow", null), () => probeHook("homeSlide", null), () => probeHook("homeKeys", null), () => probeHook("homeSlideTo", null));
    // back on the home from the profile or the room; the first time the numbers have only just come with the start
    if (this.visited) {
      back();
      // back from the room: the door stands on its slide and greets the player (never on return from the profile)
      if (this.room.fromRoom) {
        this.room.fromRoom = false;
        this.room.night?.afterRoom();
      }
    }
    this.visited = true;
  }

  /** The checks (tests/e2e/discount.spec.ts): where the home's parts are on the screen, as rectangles round what is drawn
   * — the discount plate (null without a discount), the ticket (its notched outline) and its tag (a capsule), the night
   * slide's plaque and pager (null before the room's pictures are in), the wheel's rim (the square round it), the game cards' frames
   * and the demo's badges on them — and the hero's scale `k`. */
  private rects(): Record<string, { x: number; y: number; w: number; h: number } | Record<string, unknown> | number | null> {
    type P = { x: number; y: number };
    const box = (ps: P[], pad = 0) => {
      const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
      const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
      return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
    };
    const r = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x, y: b.y, w: b.width, h: b.height });
    const n = this.room.night ? this.room.night.rects() : null;
    const rim = RO * this.wheel.root.scale.x;
    const tag = tagEnds(this.badge.badgeTag.scale.x, this.badge.tagW, this.badge.badgeTag.x), wt = this.badge.badgeInner.worldTransform;
    // the round ends: circles under the ticket's turn and squash (half extents r·|(a, c)| and r·|(b, d)|)
    const ends = tag.ends.map((p) => this.badge.badgeInner.toGlobal(p));
    const rx = tag.r * Math.hypot(wt.a, wt.c), ry = tag.r * Math.hypot(wt.b, wt.d);
    return {
      plate: this.offer.visible ? { x: this.offer.x, y: this.offer.y + this.page.y, w: this.offer.w, h: H.offerBar.h } : null,
      ticket: box(bodyOutline().map((p) => this.badge.badgeInner.toGlobal(p))),
      tag: box(ends.flatMap((p) => [{ x: p.x - rx, y: p.y - ry }, { x: p.x + rx, y: p.y + ry }])),
      keyTag: n && r(n.keyTag),
      tab: this.room.edgeTab.visible ? r(this.room.edgeTab.body()) : null,
      doorLock: n ? n.lock : null,
      wheel: { x: this.wheel.root.x - rim, y: this.wheel.root.y + this.page.y - rim, w: rim * 2, h: rim * 2 },
      cards: box(this.games.children.flatMap((c) => {
        const b = (c as Container & { p: { fr: Container } }).p.fr.getBounds();
        return [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }];
      })),
      pointer: { x: this.wheel.root.x - H.comp.pointerUp * this.heroK / 2, y: this.wheel.root.y + this.page.y - (RO * HOME_K + H.comp.pointerUp) * this.heroK, w: H.comp.pointerUp * this.heroK, h: H.comp.pointerUp * this.heroK },
      plateParts: this.offer.visible ? this.offer.parts() : null,
      ticker: this.tick.visible ? r(this.tick.getBounds()) : null,
      top: r(this.top.getBounds()),
      k: this.heroK,
    };
  }

  /** The checks (tests/e2e/spin-show.spec.ts, turn.spec.ts): the camera of the spin, the turbo's bar, the hints, the
   *  spins asked of the server, whether the way in or out, a spin or a window still goes on, the wheel's centre; how far the game's camera has come in, how far the wheel is turned past a sector's middle. */
  private spinShow(): Record<string, unknown> {
    const st = this.late.turboMade?.state, sh = this.swipeHint, th = this.late.tapMade;
    return {
      camSettled: camera.settled, z: this.wheel.S.z, q: this.q.k, askew: Math.abs(Math.sin((this.wheel.S.theta / this.wheel.g.step) * Math.PI)), meterVisible: !!st?.visible, meterAlive: !st?.spent, asked: this.play.asked, busy: this.now.busy,
      hands: [sh, th].some((h) => !!h?.visible && h.alpha > playLook.swipe.shown),
      wheel: { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y },
      // the owner's practice: a point on the sector under the pointer, the picked sector, the one under the pointer
      pickAt: this.wheel.root.toGlobal({ x: 0, y: -RS * wheelLook.view.pick.probeR }), pick: this.wheel.pick, under: this.wheel.indexAt(),
    };
  }

  /** the home has been on the screen before */
  private visited = false;
  private entered = false;
  /** the entrance while it plays: its tweens bring the parts to where the layout stood when it began */
  private enterTl: gsap.core.Timeline | null = null;
  private entrance(): void {
    const tl = gsap.timeline({ onComplete: () => (this.enterTl = null) });
    this.enterTl = tl;
    const [av] = this.top.children as Container[], { stars, tries } = this.wallet;
    const E = H.enter;
    tl.from(av.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(av, { rotation: -Math.PI / 2, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(stars, { x: stars.x + E.stars.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.stars.at);
    tl.from(tries, { x: tries.x + E.tries.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.tries.at);
    tl.from(this.tick, { alpha: 0, duration: time.long2, ease: ease.pop }, E.ticker.at);
    // the wheel pops out of its middle, like the avatar and the ticket. Not a fade: a holder of many layers at half alpha
    // shows each of them through the others, a ghost of a wheel over the stage (owner's recording 2026-12-20). The holder
    // has no place or size of its own (the wheel inside it has): nothing else may set them while this plays
    const pop = { k: E.wheel.from }, hold = this.wheelHolder;
    const grow = (): void => {
      const p = this.glide.wheel;
      hold.scale.set(pop.k);
      hold.position.set(p.x * (1 - pop.k), p.y * (1 - pop.k));
    };
    grow();
    tl.to(pop, { k: 1, duration: time.xlong2, ease: ease.pop, onUpdate: grow }, E.wheel.at);
    this.bd.aura = 0;
    tl.to(this.bd, { aura: 1, duration: time.long2, ease: ease.out }, E.aura.at);
    tl.from(this.badge.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.badge.at);
    if (dev("slide") !== "night") {
      this.room.tabEnter.k = 0;
      tl.to(this.room.tabEnter, { k: 1, duration: time.long2, ease: ease.pop }, E.wheel.at);
    }
    tl.from(this.offer, { y: this.offer.y + E.offer.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.offer.at);
    this.games.children.forEach((c, i) => tl.from(c, { y: c.y + E.cards.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.cards.at + i * E.cards.step));
    this.more.cards.forEach((c, i) => tl.from(c, { y: c.y + H.more.enter.rise, alpha: 0, duration: time.long2, ease: ease.pop }, H.more.enter.at + i * H.more.enter.step));
    // it plays where it is seen: once the loading screen is off the page (until then the parts wait at their start)
    tl.pause();
    void untilBootGone().then(() => {
      if (this.enterTl !== tl) return;
      performance.mark("lb-entrance");
      tl.resume();
    });
  }

  // ------------------------------------------------------------------ the two saving cards
  private async openPrize(kind: PrizeKind): Promise<void> {
    if (this.now.mode !== "home" || this.now.busy || this.now.intro) return;
    if (await openPrize(kind)) await this.enterGame();
  }
  /** the cards count the stars spent in the games; their windows say how many are left, so they are made again while the home rests */
  private syncMore(): void {
    if (this.more.sync()) this.layoutAll(layout());
    prizesAtRest();
  }

  // ------------------------------------------------------------------ home → game → home
  /** the home's parts on their way out into the game, while they are */
  private leaving: gsap.core.Timeline | null = null;
  /** Into the wheel's game; a closed wheel lets in only for what is `won` there already. */
  async enterGame(won = false): Promise<void> {
    if (wheelClosed() && !won) return saysClosed();
    if (this.now.mode === "game" || this.now.busy) return;
    // the game starts from the day's wheel (a deck resumed, the lure's «играть»: the slide goes back first)
    if (this.room.night && !this.room.night.atDay) await this.room.night.goTo(0);
    if ((this.now.mode as Mode) === "game" || this.now.busy) return;
    // the hall behind the curtain, on the card before the curtain parts (it went up in one frame, in the middle of the camera's move);
    // not in the frame of the tap: the game's own pictures go up there
    void nextFrame().then(() => warmSpread(this.bd.hall));
    // the camera never waits for the turbo: while it is not in, the first press makes it (`turboReady`)
    if (turboPiece()) this.late.readyGame();
    this.now.busy = this.now.entering = true;
    this.now.mode = "game";
    soundFor("wheel");
    this.glide.end();
    // the home's parts are on their way out: none of them takes a tap till it is back
    this.ui.interactiveChildren = false;
    this.scroll.v = 0;
    setTeleScene("wheel");
    sceneViewed("wheel");
    pushOverlay("modal", "wheelGame", () => this.backFromGame());
    const tl = gsap.timeline();
    const S = this.wheel.S;
    const G = H.toGame;
    // the tap presses the wheel in; the camera draws back with it, then flies in on a spring: one clear overshoot, a swing
    // back and rest (homeLook.toGame.cam). The wheel pops out of the press on its own, livelier spring.
    const C = G.cam, M = C.spring, end = sprungRest(M), peak = G.camIn.at + sprungPeak(M), cam = { t: 0 }, from = this.scroll.y;
    const fly = (k: number): void => {
      this.q.k = k;
      // a page scrolled down comes back to its top with the camera (and does not swing with it): the game stands on the page unscrolled
      this.scroll.y = Math.min(this.scroll.y, from * (1 - clamp01(k)));
    };
    tl.to(cam, { t: end, duration: end, ease: ease.linear, onUpdate: () => fly(sprung(M, cam.t)), onComplete: () => fly(1) }, G.camIn.at);
    tl.to(S, { punch: G.press.to, duration: G.press.duration, ease: G.press.ease }, 0);
    tl.to(S, { punch: 0, ...G.pop }, G.camIn.at + M.backT);
    cue(tl, "swing", peak);
    tl.to(S, { lunge: C.accent.to, duration: C.accent.in, ease: ease.out }, peak - C.accent.in);
    tl.to(S, { lunge: 0, duration: C.accent.out, ease: ease.out }, peak);
    tl.to(S, { theta: S.theta + Math.PI * 2, duration: time.loop1, ease: ease.outStrong }, G.spin.at);
    if (this.wheel.stand) tl.to(this.wheel.stand.ped, { v: 1, ...P_ST.rise }, P_ST.riseAt);
    const out = (this.leaving = gsap.timeline({ onComplete: () => (this.leaving = null) }));
    if (!this.fit.ticket.stays) out.to(this.badge, { alpha: 0, rotation: G.badgeTurn, duration: time.long1, ease: ease.windup }, 0);
    tl.to(this.heroHalo, { alpha: 0, duration: time.long1 }, 0);
    out.to(this.top, { y: this.top.y - G.topLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.topAt);
    out.to(this.tick, { y: this.tick.y - G.tickLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.tickAt);
    out.to(this.offer, { y: this.offer.y + G.offerDrop, alpha: 0, duration: time.long1, ease: ease.windup }, G.offerAt);
    // the section under the fold leaves with the offer: a tall screen shows its top edge under the wheel (owner 2026-12-16)
    out.to(this.more, { y: this.more.y + G.offerDrop, alpha: 0, duration: time.long1, ease: ease.windup }, G.offerAt);
    this.games.children.forEach((c, i) => {
      out.to(c, { y: c.y + G.cards.drop, rotation: i ? G.cards.turn : -G.cards.turn, alpha: 0, duration: time.long1, ease: ease.windup }, G.cards.at + i * G.cards.step);
    });
    tl.call(() => {
      const p = { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y };
      for (let i = 0; i < G.sparks.count; i++) sparks(this.fx, p.x + Math.cos(i * G.sparks.step) * G.sparks.reach, p.y + Math.sin(i * G.sparks.step) * G.sparks.reach, 2, 1);
    }, [], peak);
    this.gameUI.visible = true;
    // the game's UI comes right after the overshoot: the wallet drops in from above on a soft bounce, the arrow pops
    tl.to(this.gameUI, { alpha: 1, duration: time.medium3 }, peak + G.uiLag);
    tl.fromTo(this.hud.pivot, { y: G.hudDrop }, { y: 0, ...G.hudIn }, peak + G.uiLag);
    const arrow = { k: 0 }, { gameBack } = this;
    if (gameBack) tl.to(arrow, { k: 1, ...G.hudIn, onUpdate: () => void gameBack.scale.set(arrow.k) }, peak + G.uiLag);
    await tl;
    this.ui.visible = false;
    this.now.busy = this.now.entering = false;
    // a tap on the ruby or the ticket while the camera came in
    if (this.pad.spinQueued) {
      this.pad.spinQueued = false;
      void this.play.spin(0, this.pad.queuedHeard);
    }
  }

  /** Back in the game: it leaves unless the wheel is still turning (then the step stays in the history) */
  private backFromGame(): void {
    if (this.now.mode !== "home" && (this.now.busy || this.wheel.S.spinning || this.now.win)) {
      pushOverlay("modal", "wheelGame", () => this.backFromGame());
      return;
    }
    void this.leaveGame();
  }

  async leaveGame(): Promise<void> {
    if (this.now.mode === "home" || this.now.busy || this.wheel.S.spinning || this.now.win) return;
    this.now.busy = true;
    this.now.mode = "home";
    soundFor("home");
    setTeleScene("home");
    sceneViewed("home");
    popOverlay("wheelGame");
    this.ui.visible = true;
    const tl = gsap.timeline();
    const B = H.toHome;
    tl.to(this.gameUI, { alpha: 0, duration: time.medium2 }, B.uiOutAt);
    const back = { t: 0 }, end = B.cam[B.cam.length - 1][0];
    tl.to(back, { t: end, duration: end, ease: ease.linear, onUpdate: () => void (this.q.k = keyed(B.cam, back.t)) }, B.camOutAt);
    if (this.wheel.stand) tl.to(this.wheel.stand.ped, { v: 0, ...P_ST.fall }, P_ST.fallAt);
    tl.to(this.badge, { alpha: 1, rotation: 0, duration: time.long2, ease: ease.pop }, B.badgeAt);
    tl.to(this.heroHalo, { alpha: 1, duration: time.long2 }, B.haloAt);
    tl.call(() => this.layoutAll(this.L), [], 0);
    tl.to([this.top, this.tick, this.offer, this.more, ...this.games.children], { alpha: 1, rotation: 0, duration: time.long2, ease: ease.pop }, B.backAt);
    await tl;
    this.gameUI.visible = false;
    this.ui.interactiveChildren = true;
    this.now.busy = false;
    // a game opened or closed while he was at the wheel
    this.syncCards();
  }

  private openStars(): void {
    if (telegramOnly()) void openTelegramOnly("wallet");
    else void openStars();
  }

  private openShop(): void {
    if (telegramOnly()) void openTelegramOnly("spin");
    else void openShop();
  }

  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.room.leave();
    this.bd.sleeping = true; // the game over the home does not pay for its lights
    this.covered = true;
    if (streakGift()) giftAway();
  }

  dispose(): void {
    this.leave();
    this.layoutStop?.();
    this.stopPractice?.();
    this.loops.forEach((l) => l.kill());
    this.room.dispose();
    this.now.intro?.dispose();
    this.swipeHint.dispose();
    this.late.tapMade?.dispose();
    this.late.turboMade?.dispose();
    this.wheel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}
