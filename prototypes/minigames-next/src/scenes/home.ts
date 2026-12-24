// THE HOME and THE WHEEL GAME are one scene with two modes: the wheel on the home screen is the same wheel that flies
// in and spins, so entering the game is a camera move, never a page or a scene load (old shell/game.js openWheel).
//   home: top bar, winners ticker, the hero (halo, wheel, ticket), the discount bar, the two game cards.
//   game: burst glow and rays behind the wheel, the wheel at its game place (the ruby in its hub spins), the wallet capsules.
import { untilBootGone } from "../ui/dom/down";
import gsap from "gsap";
import { Container, Graphics, type Point, RenderLayer, Sprite, type Texture } from "pixi.js";
import type { Scene } from "../core/nav";
import { activeScene, back, navBusy, pushOverlay, popOverlay, top } from "../core/nav";
import { app } from "../core/app";
import { onFrame, setIdle } from "../core/loop";
import { scrolls } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic, on as tgOn, user } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { acquire, fetchAhead, preload, tex } from "../core/assets";
import type { Way } from "../fx/portal";
import { ease, grid, hex, palette, rgba, time, touch } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { sheenLook } from "../design/parts/sheen";
import { uiLook } from "../design/parts/ui";
import { pedestalLook } from "../design/parts/pedestal";
import { iconOf, prizeOf, samePrize } from "../design/catalog";
import { edgeFade, halo as haloTex, rays as raysTex, vignette } from "../fx/textures";
import { approach, clamp01, keyed, lerp, smooth, sprung, sprungPeak, sprungRest, D2R } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { Backdrop } from "../ui/pixi/backdrop";
import { capsule, jelly, panel } from "../ui/pixi/frames";
import { Sheen } from "../ui/pixi/sheen";
import { label, legibleScale, pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { screenHit } from "../ui/pixi/hit";
import { blit } from "../ui/pixi/painter";
import { ValueChip } from "../ui/pixi/chip";
import { WalletRow } from "../ui/pixi/walletRow";
import { isRtlText, Sticker } from "../ui/pixi/sticker";
import { num, t as tr, time as hms } from "../services/i18n";
import { applyWin, chooseSale, demoKeys, demoGift, streakCoupon, streakGift, streakLanded, takeStreakGift, spinForStars, getOffer, playerPhoto, getSectors, getWallet, getWithdraw, inPractice, sapperOpen, spinsForNothing, pretending, onPractice, pickSector, wantsWithdraw, withdrawOpened, wantsFreeVideo, freeVideoOpened, withdrawSeen, nextSpin, offerLeft, onReturn, onWallet, resync, saleOf, spin as askSpin, takeHeld, telegramOnly, wheelChanged, winsFeed, type Offer } from "../services/game";
import { toChat } from "../services/session";
import type { ServerWin } from "../services/api";
import type { ArtName } from "../design/art";
import type { Prize } from "../design/catalog";
import { ApiError, DEMO, dev } from "../services/api";
import { reloadOnce } from "../services/reload";
import { WheelView } from "../games/wheel/view";
import { K0, RO, RS } from "../games/wheel/geometry";
import { Grab, overlayOpen, SwipeHint, TapHint } from "../games/wheel/play";
import { backArrow } from "../ui/pixi/back";
import { playLook } from "../design/parts/play";
import { wheelLook } from "../design/parts/wheel";
import { camera, settleBack, type Spin } from "../games/wheel/spin";
import { land, startSpin, giveBack, take, tickFast } from "../games/wheel/round";
import type { TurboFx } from "../games/wheel/turbo";
import { fetchTurbo, turboPiece } from "../games/wheel/turboPiece";
import { aheadAtRest, runAhead, type Step } from "../core/ahead";
import { openAlmost, openFreeVideo, openNoKey, openPrize, openGift, giftAhead, giftAway, openStreak, prizesAtRest, openRoomLure, openShop, openTelegramOnly, openTopup } from "../screens/sheets";
import { gameEnded, gameLeft, gameStarted, inertWhen, sceneViewed } from "../services/events";
import { go, ready } from "../core/nav";
import { Rectangle } from "pixi.js";
import type { WinInfo, WinWindow } from "../games/wheel/win";
import { probeHook } from "../core/probe";
import { onCancel } from "../core/pointer";
import { roomKnown } from "../games/chest/known";
import { CardAnswer } from "./homeAnswer";
import { hopAt } from "./homeHop";
import { EdgeTab } from "./homeNightCta";
import { NightSlide, type SlideFrame } from "./homeSlide";
import { slideLook } from "../design/parts/slide";
import { MoreCards, type PrizeKind } from "./homeMore";
import { takeBuild } from "./homeUpdate";
import { OfferPlate } from "./offerPlate";
import { notice, noticeError } from "../ui/notice";
import type { Intro } from "../ui/intro/intro";
import type { Spot } from "../ui/intro/lit";
import { withdrawLook } from "../design/parts/withdraw";
import { introWanted, markIntroDone } from "../services/intro";
import { skipWhenClear } from "../ui/pixi/clear";
import { stage, type Staged } from "./stage";

type Mode = "home" | "game";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked once per size
// (instead of a mask and a translucent band on top every frame).
const cardCache = new Map<string, ReturnType<typeof atlasPiece>>();
/** The picture of a feed line's prize (videos: by how many, as in the lists). */
const FEED_ART: Record<ServerWin["kind"], ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", stars: "rb_star", keys: "nt_key" };
const feedArt = (w: ServerWin): ArtName => (w.kind === "videos" ? iconOf(prizeOf({ videos: w.n })) : FEED_ART[w.kind]);

/** «Барабаны» is not in the bot's build yet: nothing of it is fetched or shown there */
const REELS = import.meta.env.MODE !== "bot", REELS_NAME = "БАРАБАНЫ";
type CardArt = "dice_sq" | "mines_sq" | "reels_sq";
function cardArt(art: CardArt, w: number, h: number): ReturnType<typeof atlasPiece> {
  const key = `${art}:${Math.round(w)}x${Math.round(h)}`;
  let t = cardCache.get(key);
  if (t) return t;
  t = atlasPiece(w, h, (c) => {
    c.beginPath();
    c.roundRect(0, 0, w, h, H.card.radius);
    c.clip();
    const src = tex(art);
    const s = Math.max((w + H.card.bleed) / src.width, (h + H.card.bleed) / src.height);
    const pw = src.width * s, phh = src.height * s;
    blit(c, art, w / 2 - pw / 2, (h + H.card.bleed) * H.card.focusY - H.card.shiftY - phh * H.card.focusY, pw, phh);
    const g = c.createLinearGradient(0, h - H.card.bandH, 0, h);
    g.addColorStop(0, rgba("ink5", 0));
    g.addColorStop(H.card.bandMidAt, rgba("ink5", H.card.bandMidAlpha));
    g.addColorStop(1, rgba("ink5", H.card.bandEndAlpha));
    c.fillStyle = g;
    c.fillRect(0, h - H.card.bandH, w, H.card.bandH);
  });
  cardCache.set(key, t);
  return t;
}
const HOME_K = H.comp.homeK;
/** the player's photo cut to the avatar's glass, drawn into the atlas once */
let photoTex: Texture | null = null;
/** The edge between lo and hi where `ok` changes, by halving: the least value that is ok (`least`; ok at hi), else the
 * most (ok at lo). */
function search(lo: number, hi: number, ok: (v: number) => boolean, least: boolean): number {
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    if (ok(m) === least) hi = m;
    else lo = m;
  }
  return least ? hi : lo;
}
const P_ST = pedestalLook.motion;
const TURBO_WAIT_MS = 10_000; // not-look: as long as a request to the server may take (services/api.ts)
const SC = H.more.scroll;

export function homeScene(): Scene {
  return new Home();
}

/** the room is found with the first key (written as it always was: once the wallet has one, or the room is known) */
function markFound(): void {
  if (pretending() || (getWallet().keys <= 0 && !roomKnown())) return;
  try {
    localStorage.setItem("lbRoom.found", "1");
  } catch {
    /* fine */
  }
}

class Home implements Scene {
  id = "home";
  root = new Container({ label: "home" });
  private bd = new Backdrop();
  /** the scrolling part: everything of the home except the backdrop and the game layers (old `.scroll`) */
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private more!: MoreCards;
  /** the page's scroll: where, how fast it glides (px/s), how far it can go */
  private scroll = { y: 0, v: 0, max: 0 };
  // game background (burst behind the wheel)
  private burst = new Container({ label: "burst" });
  private burstGlow = new Sprite();
  private burstRays: Sprite[] = [];
  private vig = new Sprite();
  // home parts
  private ui = new Container({ label: "homeUI" });
  /** every additive bit of the home UI (sheens, lit lamps, glowing letters) draws here, after the UI, in one batch */
  private uiGlow = new RenderLayer();
  private tickLampsOn: Sprite[] = [];
  private under = { v: 1 };
  private top = new Container({ label: "top" });
  private tick = new Container({ label: "ticker" });
  private offer!: OfferPlate;
  private games = new Container({ label: "games" });
  private hero = new Container({ label: "hero" });
  private heroHalo = new Sprite();
  private badge = new Container({ label: "ticketBadge" });
  private badgeText!: Sticker;
  private heroTap = new Container({ label: "heroTap" });
  // wheel
  private wheel!: WheelView;
  private wheelHolder = new Container({ label: "wheelHolder" });
  // game parts
  private gameUI = new Container({ label: "gameUI" });
  /** a press on the ruby in the hub (it is the spin button, owner 2026-12-16: no «КРУТИТЬ» over it), and a tap that came while
   *  the camera was still coming in: it spins once the wheel can */
  private hubDown: { x: number; y: number } | null = null;
  /** where a finger came down on the glass: in practice a tap there picks the sector (services/game.ts) */
  private glassDown: { x: number; y: number } | null = null;
  private practiceTag: Container | null = null;
  private spinQueued = false;
  private hud = new Container({ label: "hud" });
  private gameWallet!: WalletRow;
  private fx = new Emitter(true);
  private front = new Emitter(false);
  /** the turbo's show and the «tap here» hint. Nothing of them is seen before the first spin, so the start does not make them (0.15 s of
   *  it on a slow phone): the home does when it rests, or the way into the game, if the player is quicker (`readyGame`), or the first
   *  press, if he is quicker than the turbo itself too (`turboReady`) */
  private turboMade: TurboFx | null = null;
  /** the turbo's pictures and code came (or did not). The first press needs them, so what the home fetches for later waits behind them:
   *  side by side on a slow net they came after 15 s instead of 5, and the first play with them (2026-12-23) */
  private turboCame = Promise.resolve();
  /** only once they came: `readyGame` and `spin` (behind `turboReady`) are the ones that make it */
  private get turbo(): TurboFx {
    return this.turboMade ?? this.makeTurbo();
  }
  private tapMade: TapHint | null = null;
  private get tapHint(): TapHint {
    return this.tapMade ?? this.makeTapHint();
  }
  /** the turbo button over all of the turbo's light and particles: its word reads in every frame (owner 2026-12-15) */
  private turboTop = new Container({ label: "turboTop" });
  /** the finger on the wheel (old input.js / hints.js): throw to spin, the swipe hint, the tap hint, the back arrow */
  private grab!: Grab;
  private swipeHint = new SwipeHint();
  private grabPad = new Container({ label: "grabPad" });
  private gameBack = backArrow(() => back());
  private spinCtl: Spin | null = null;
  private stage = new Container({ label: "stage390" });
  private winLayer = new Container({ label: "winLayer" });
  private backLayer = new Container({ label: "backLayer" });
  private win: WinWindow | null = null;
  // numbers
  /** the top bar's wallet chips: they grow with their numbers, the row keeps its right end */
  private wallet!: WalletRow;
  private mode: Mode = "home";
  private q = { k: 0 }; // 0 home … 1 game placement
  private stops: (() => void)[] = [];
  private loops: gsap.core.Animation[] = [];
  private homeAnims: { el: Container; fn: (t: number) => void }[] = [];
  private gameAnims: ((t: number) => void)[] = [];
  private sheens: Sheen[] = [];
  private tickSheen = new Sheen(sheenLook.home.ticker);
  /** the light on the ticket: its picture, «КРУТИТЬ» and the green tag as one */
  private badgeSheen = new Sheen(sheenLook.home.ticket);
  private tickRun = new Container({ label: "tickRun" });
  /** the names fade softly into the band's ends (owner 2026-12-15: they were cut off there) */
  private tickMask = new Sprite();
  private tickW = 0;
  /** the ticker's lines (every copy of the feed's cycle) and their widths */
  private tickItems: { e: Container; w: number }[] = [];
  /** the feed had enough lines to show the ticker (else it is not built, nor drawn) */
  private tickOn = false;
  /** the ticker band's width (the capsule's own bounds include its glow) */
  private tickBand: number = H.tickerBar.bandFallback;
  /** the ticker band's distance from the screen's sides */
  private tickX = 0;
  private built = false;
  private L!: Layout;
  private homePlace = { x: 0, y: 0, s: 1 };
  /** what the backdrop was last told (it is told only when it changes) */
  private bdCam = -1;
  private bdScroll = -1;
  /** the wallet's and the arrow's places in the layout (the camera's lunge moves them away from these) */
  private hudAt = { x: 0, y: 0 };
  private backAt = { x: 0, y: 0 };
  /** the spins the server was asked for (the checks) */
  private asked = 0;
  private lunging = false;
  private spread = 0;
  private placeSpread(): void {
    const CL = H.camera.lunge, sp = this.spread;
    this.hud.position.set(this.hudAt.x + CL.spread.hud[0] * sp, this.hudAt.y + CL.spread.hud[1] * sp);
    this.gameBack.position.set(this.backAt.x + CL.spread.back[0] * sp * (this.L.rtl ? -1 : 1), this.backAt.y + CL.spread.back[1] * sp);
  }
  private stageFit = { x: 0, y: 0, s: 1 };
  private busy = false;
  private lastSec = 0;
  /** the second slide: the secret room's night wheel (built once the room's pictures are in); the day is slide 0 */
  private night: NightSlide | null = null;
  /** the right-edge tab to the secret room: shown from the first frame using core assets; handed to NightSlide once built */
  private edgeLayer = new Container({ label: "nightTab" });
  private edgeTab!: EdgeTab;
  private tabEnter = { k: 1 };
  private tabPending = false;
  /** true while returning from the secret room (so afterRoom greets only after the room, never after the profile) */
  private fromRoom = false;
  /** skip the post-load build delay when the player tapped the tab before NightSlide was ready */
  private nightUrgent = false;
  private nightBuildWake: (() => void) | null = null;
  /** the slide the swipe hands the home's hero to: the first one is the day */
  private heroTapOn = true;
  private slideFrame: SlideFrame | null = null;
  private nightStop: (() => void) | null = null;
  private nightLoading = false;
  private nightLoad: Promise<NightSlide | null> | null = null;
  /** the home has stood long enough: the night slide may be fetched (maybeNight) */
  private nightDue = false;
  private dueNight(): void {
    if (this.nightDue) return;
    this.nightDue = true;
    void this.maybeNight();
  }
  private layoutStop: (() => void) | null = null;
  private stopPractice: (() => void) | null = null;
  /** the first-visit tutorial while it is open (the page does not scroll, and nothing else answers a tap) */
  private intro: Intro | null = null;
  private introTried = false;

  async prepare(): Promise<void> {
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.more = new MoreCards((kind) => void this.openPrize(kind));
    const sectors = getSectors();
    this.wheel = new WheelView(sectors.map((s) => s.prize), { pedestal: 0, onTick: (sp) => tickFast(sp) && haptic("tick") });
    // isolate the wheel's per-frame rig/light visibility toggles from the surrounding home UI batcher & index buffer
    this.wheel.root.isRenderGroup = true;
    this.wheelHolder.addChild(this.wheel.root);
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
    this.buildTicker();
    this.buildHero();
    this.buildOffer();
    this.buildGames();
    this.buildGame();
    this.edgeTab = new EdgeTab(1, () => void this.tapEdgeTab());
    this.edgeLayer.addChild(this.edgeTab);
    this.ui.addChild(this.more, this.tick, this.offer, this.games, this.top);
    this.more.sync();
    this.uiGlow.attach(...this.sheens, ...this.tickLampsOn);
    this.page.addChild(this.hero, this.wheelHolder, this.heroTap, this.badge, this.edgeLayer, this.ui, this.uiGlow);
    // the back arrow's own layer, above everything of the game (it is hidden for the spin and the win window)
    this.root.addChild(this.bd, this.burst, this.page, this.vig, this.gameUI, this.fx, this.front, this.turboTop, this.winLayer, this.backLayer);
    this.turboTop.eventMode = "none";
    // light and particles only: never hit-tested
    for (const c of [this.burst, this.vig, this.fx, this.front]) c.eventMode = "none";
    this.wheel.root.addChild(this.swipeHint);
    // the pad under the game UI takes a finger on the wheel (the wallet sits above it; the ruby in the hub is taken here too)
    this.grabPad.eventMode = "static";
    // the pad covers the screen; a tap off the wheel and its hub does nothing (the analytics' dead_tap)
    inertWhen(this.grabPad, (x, y) => !this.onHub(x, y) && !this.grab.over(x, y));
    this.gameUI.addChildAt(this.grabPad, 0);
    this.backLayer.addChild(this.gameBack);
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => this.mode === "game" && !this.busy && !this.wheel.S.spinning && !this.win && !this.chestOpen && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y + this.page.y, r: RO * this.wheel.root.scale.x, s: this.stageFit.s }),
      onThrow: (v) => void this.spin(v),
      onTouch: () => {
        this.swipeHint.seen(performance.now() / 1000);
      },
    });
    // a press on the wheel springs it (a lighter spring when the finger does not take it: spinning, busy)
    this.grabPad.on("pointerdown", (e) => {
      if (this.onHub(e.global.x, e.global.y)) {
        this.swipeHint.seen(performance.now() / 1000);
        this.wheel.press();
        this.hubDown = { x: e.global.x, y: e.global.y };
      } else if (this.grab.down(e.global.x, e.global.y)) {
        this.wheel.press();
        this.glassDown = { x: e.global.x, y: e.global.y };
        onCancel(e.pointerId, () => this.grab.cancel());
      } else if (this.grab.over(e.global.x, e.global.y)) this.wheel.press(wheelLook.view.press.light);
    });
    this.grabPad.on("globalpointermove", (e) => this.grab.move(e.global.x, e.global.y));
    this.grabPad.on("pointerup", (e) => {
      const d = this.hubDown, g = this.glassDown;
      this.hubDown = this.glassDown = null;
      if (d && Math.hypot(e.global.x - d.x, e.global.y - d.y) <= H.hub.slop && this.onHub(e.global.x, e.global.y)) this.hubTap();
      else if (g && inPractice() && Math.hypot(e.global.x - g.x, e.global.y - g.y) <= wheelLook.view.pick.slop) this.pickAt(e.global);
      this.grab.up();
    });
    this.grabPad.on("pointerupoutside", () => {
      this.hubDown = this.glassDown = null;
      this.grab.up();
    });
    this.stopPractice = onPractice(() => {
      this.wheel.pick = -1;
      this.introTried = false; // another player may look at the home now: a newcomer has the lesson
      this.layoutAll(layout());
      this.night?.syncKeys();
    });
    // during cruise a tap anywhere drives the wheel (the result is already decided; taps only change the show)
    this.root.on("pointerdown", (e) => {
      const sp = this.spinCtl;
      if (!sp || !sp.tap()) return;
      this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
    });
    // the turbo's pictures and code: the start did not wait for them. They are asked for now, the first after it, and have the loading
    // screen's ending, the way into the game and the camera's to come in
    this.turboCame = fetchTurbo().then(() => aheadAtRest((q) => this.readyGame(q)), () => undefined);
    this.layoutStop = onLayout((l) => this.layoutAll(l));
    this.layoutAll(layout());
    onWallet(() => {
      // under another scene (the sapper pays on every game) nobody sees it: the numbers are set when the home is back
      if (this.covered) {
        this.stale = true;
        return;
      }
      this.syncOffer();
      this.syncNumbers(true);
      this.syncMore();
      if (this.nightDue) this.maybeNight();
    });
    // the night slide comes a moment after the home shows: its pictures must not hold up the home's own (the demo's
    // ?slide=night and ?auto=room, and the checks, ask for it at once)
    if (dev("slide") === "night") this.dueNight();
    else gsap.delayedCall(H.timing.nightAfter, () => void this.turboCame.then(() => this.dueNight()));
    this.syncNumbers(false);
    stage.home = {
      free: () => !this.taken() && !navBusy(),
      win: (p) => this.stagedWin(p),
      deck: (p) => this.resumeDeck(p),
      play: () => this.enterGame(),
      lesson: () => ((this.introTried = false), this.maybeIntro()),
      door: async () => void (await this.maybeNight(true))?.goTo(1),
      gifts: () => void (this.scroll.y = this.scroll.max),
      land: this.gifts,
    };
  }

  // ------------------------------------------------------------------ top bar
  private buildTop(): void {
    // avatar: the polished gold ring and glossy violet glass of the game's round buttons (the close and plus ones, owner
    // 2026-12-14: as tall as the wallet chips), the player's silhouette on the glass, the star badge
    const av = new Container({ label: "avatar" });
    const frame = pic("cx_base", H.avatar.size);
    // the silhouette baked once (a mask would cost three extra draw calls every frame), cut to the glass
    const ph = new Sprite(atlasPiece(H.photo.size, H.photo.size, (c) => {
      c.beginPath();
      c.arc(H.photo.mid, H.photo.mid, H.photo.mid, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = hex("violet2");
      c.beginPath();
      c.arc(H.photo.mid, H.photo.headY, H.photo.headR, 0, Math.PI * 2);
      c.ellipse(H.photo.mid, H.photo.bodyY, H.photo.bodyRx, H.photo.bodyRy, 0, 0, Math.PI * 2);
      c.fill();
    }));
    ph.anchor.set(0.5);
    ph.alpha = H.avatar.figureAlpha;
    // the player's Telegram photo takes the silhouette's place once it comes (baked the same way, cut to the glass)
    void playerPhoto().then((img) => {
      if (!img || ph.destroyed) return;
      photoTex ??= atlasPiece(H.photo.size, H.photo.size, (c) => {
        const k = H.photo.size / Math.min(img.width, img.height), w = img.width * k, h = img.height * k;
        c.beginPath();
        c.arc(H.photo.mid, H.photo.mid, H.photo.mid, 0, Math.PI * 2);
        c.clip();
        c.drawImage(img, (H.photo.size - w) / 2, (H.photo.size - h) / 2, w, h);
      });
      ph.texture = photoTex;
      ph.alpha = H.avatar.photoAlpha;
    });
    const star = pic("rb_star", H.avatarStar.size);
    star.position.set(H.top.avStar.x, H.top.avStar.y);
    av.addChild(frame, ph, star);
    this.homeAnims.push({ el: av, fn: (t) => {
      const u = Math.sin((t / H.avatarStar.swingS) * Math.PI * 2);
      star.rotation = (u * H.avatarStar.swingDeg * Math.PI) / 180;
      star.scale.set((H.avatarStar.size / star.texture.width) * (H.avatarStar.scaleBase + H.avatarStar.scaleAmp * u));
    } });
    const name = user()?.first_name;
    if (name) av.accessibleTitle = name;
    pressable(av, () => void go("profile"), { hit: { ...H.top.avHit } });
    // the narrow window draws it smaller: the zone grows back to the touch minimum on the screen, a gap short of the chips
    screenHit(av, H.top.avHit, { x: touch.gap, y: touch.gap });
    av.label = "avatar";
    // the wallet, the same in the game, «Сапёр» and the room (ui/pixi/walletRow.ts): the star balance tops the stars up
    // (the profile's «ПОПОЛНИТЬ»); the tickets and their plus buy tries (owner 2026-12-15: the stars chip opened a sheet
    // of tries, as the tickets did, and nothing led to the stars)
    const wallet = new WalletRow({ stars: () => this.openTopup(), tries: () => this.openShop() });
    this.wallet = wallet;
    this.homeAnims.push({ el: wallet, fn: (t) => wallet.live(t) });
    this.uiGlow.attach(wallet.stars.sheen, wallet.tries.sheen);
    this.top.addChild(av, wallet);
  }

  // ------------------------------------------------------------------ winners ticker
  /** The ticker shows the server's feed of the latest wins (`winsFeed`): fewer than `minItems` lines, or none, and there is no
   *  ticker at all (the layout gives its place to the hero); nothing in it is made up outside the demo. */
  private buildTicker(): void {
    const T = H.tickerBar;
    const all = winsFeed().filter((w) => w.n > 0 && w.kind in FEED_ART).slice(0, T.maxItems);
    // too short a feed is no ticker; its capsule is still made for the owner's practice tag
    this.tickOn = all.length >= T.minItems;
    const feed = this.tickOn ? all : [];
    const cap = capsule(T.w, T.h);
    cap.label = "cap";
    // one cycle of the feed; copies follow it until a band of the widest column is covered at any moment of the run
    const cycle = (x0: number, into: Container): number => {
      let x = x0;
      for (const w of feed) {
        const e = new Container({ label: "feedLine" });
        const ic = pic(feedArt(w), T.iconPic, 0, 0.5);
        ic.height = H.ticker.iconH;
        ic.scale.x = ic.scale.y;
        // the winner's name in white (the server hides it: «М***»), what was won in gold, in the reading order of the script.
        // The letters' middle (between the capitals' top and the line) stands on the icon's middle; the hiding asterisks,
        // which the font draws at the capitals' top, come down to that middle too
        const who = w.who || tr("feed.player");
        const hid = /^(.*?)(\*+)$/.exec(who);
        const name = label(hid ? hid[1] : who, "row");
        const stars = hid ? label(hid[2], "row") : null;
        const prize = label(tr(`feed.${w.kind}`, { n: w.n }), "hot");
        const pieces: Container[] = stars ? [name, stars, prize] : [name, prize];
        if (isRtlText(prize.text)) pieces.reverse();
        let px = ic.width + T.nameGap;
        pieces.forEach((p, i) => {
          if (i) px += [p, pieces[i - 1]].includes(name) && [p, pieces[i - 1]].includes(stars as Container) ? T.starsGap : T.prizeGap;
          p.position.set(px, T.textDy + (p === stars ? T.starsDy : 0));
          px += p.width;
        });
        const ew = px;
        e.addChild(ic, ...pieces);
        e.x = x;
        x += ew + T.itemGap;
        this.tickItems.push({ e, w: ew });
        into.addChild(e);
      }
      return x - x0;
    };
    this.tickW = cycle(0, this.tickRun);
    if (this.tickW > 0) for (let k = 1; k <= Math.ceil(H.comp.colMax / this.tickW); k++) cycle(k * this.tickW, this.tickRun);
    else this.tickW = 1;
    const tag = label(tr("home.practice"), "hot");
    tag.label = "practiceTag";
    this.practiceTag = tag;
    const lamps: Sprite[] = [];
    for (const side of [0, 1]) {
      const off = pic("bulb_off", H.tickerBar.lampSize);
      const on = pic("bulb_on", H.tickerBar.lampSize);
      on.blendMode = "add";
      off.label = on.label = side ? "lampR" : "lampL";
      lamps.push(off, on);
    }
    this.tick.addChild(cap, this.tickRun, ...lamps, this.tickMask, tag);
    this.tickRun.setMask({ mask: this.tickMask, channel: "alpha" });
    this.tickLampsOn = [lamps[1], lamps[3]];
    this.homeAnims.push({ el: this.tick, fn: (t) => {
      const w = this.tickBand;
      const run = this.tickRun;
      run.x = H.ticker.runX - (t * T.speed) % this.tickW;
      // the band's mask fades the run into its ends. A piece (icon, text) reaching the screen's edge, past the band and so
      // under the mask's clear end, also fades itself out before it would be drawn off the screen.
      const lo = -this.tickX, hi = w + this.tickX, G = T.fade.guard;
      for (const { e, w: ew } of this.tickItems) {
        const ex = run.x + e.x;
        e.visible = ex < hi + G && ex + ew > lo - G;
        if (!e.visible) continue;
        for (const p of e.children) {
          // the piece's real left edge (texts are centred on their x); measured once, the texts never change
          const q = p as Container & { lx?: number };
          q.lx ??= q.getLocalBounds().x * q.scale.x;
          const l = ex + p.x + q.lx, r = l + q.width;
          p.alpha = Math.min(smooth(lo, lo + G, l), smooth(hi, hi - G, r));
          p.visible = p.alpha > 0;
        }
      }
      const ph = (tt: number) => 0.5 + 0.5 * Math.cos((tt / H.tickerBar.lampPeriod) * Math.PI * 2);
      lamps[1].alpha = ph(t);
      lamps[3].alpha = ph(t + H.tickerBar.lampPhase);
    } });
    this.tick.addChild(this.tickSheen);
    this.sheens.push(this.tickSheen);
  }

  // ------------------------------------------------------------------ hero: halo, ticket badge
  private buildHero(): void {
    this.heroHalo.texture = haloTex();
    this.heroHalo.anchor.set(0.5);
    this.heroHalo.blendMode = "add";
    skipWhenClear(this.heroHalo);
    this.hero.addChild(this.heroHalo);
    // the free-try ticket stuck on the rim
    const body = pic("tk_body", H.badge.bodyW);
    this.badgeBody = body;
    // the home's main button (owner 2026-12-15): «КРУТИТЬ» big on the ticket, what it costs on a small tag at its corner
    this.badgeText = new Sticker({ text: tr("wheel.spin"), role: "btn", fit: H.badge.textFit });
    this.badgeText.y = H.badge.wordY;
    const TG = H.badge.tag;
    this.badgeTagText = new Sticker({ text: tr("home.free"), role: "btnS" });
    this.badgeTag.addChild(this.badgeTagBg, this.badgeTagText);
    this.badgeTag.position.set(TG.x, TG.y);
    this.badgeTag.rotation = TG.turn * D2R;
    this.layoutTag();
    const star = pic("tk_star", H.badge.starSize);
    star.position.set(H.hero.badgeStar.x, H.hero.badgeStar.y);
    this.homeAnims.push({ el: this.badge, fn: (t) => {
      // hop once per 3.6 s
      const k = (t % H.badge.hopPeriod) / H.badge.hopPeriod;
      const { rot, sx, sy, ty } = hopAt(k);
      body.parent!.rotation = 0;
      body.rotation = this.badgeText.rotation = 0;
      this.badgeInner.rotation = (rot * Math.PI) / 180;
      this.badgeInner.scale.set(sx, sy);
      this.badgeInner.y = ty;
      const pr = k < H.hop.t1 ? lerp(-H.hopStar.rotA, H.hopStar.rotB, k / H.hop.len1) : k < H.hop.t2 ? lerp(H.hopStar.rotB, -H.hopStar.rotA, (k - H.hop.t1) / H.hop.len2) : k < H.hop.t4 ? lerp(-H.hopStar.rotA, H.hopStar.peak, (k - H.hop.t2) / H.hopStar.len3) : k < H.hopStar.t5 ? lerp(H.hopStar.peak, -H.hopStar.rotD, (k - H.hop.t4) / H.hopStar.len4) : lerp(-H.hopStar.rotD, -H.hopStar.rotA, (k - H.hopStar.t5) / H.hopStar.len5);
      star.rotation = (pr * Math.PI) / 180;
      this.badgeSheen.tick(t);
    } });
    const inner = new Container();
    inner.addChild(body, this.badgeText, this.badgeTag, this.badgeSheen, star);
    inner.pivot.set(H.badge.bodyW * (H.badge.pivotX - 0.5), H.badge.bodyH * (H.badge.pivotY - 0.5));
    inner.position.copyFrom(inner.pivot);
    this.badgeInner = inner;
    this.badgeBox.addChild(inner);
    this.badge.addChild(this.badgeBox);
    pressable(this.heroTap, () => this.enterGame());
    this.heroTap.on("pointerdown", () => this.wheel.press());
  }
  private badgeInner = new Container();
  /** the ticket as the second slide's swap moves it (the hop turns `badgeInner` inside it; the badge's own tweens are the game's) */
  private badgeBox = new Container({ label: "ticketBox" });
  /** the ticket's picture (the tutorial lights it) */
  private badgeBody!: Sprite;
  private heroK = 1;
  private badgeTag = new Container({ label: "badgeTag" });
  private badgeTagBg = jelly(H.badge.tag.minW, uiLook.tag.h, "green");
  private badgeTagText!: Sticker;
  /** the tag is as wide as its words */
  private layoutTag(): void {
    const TG = H.badge.tag;
    const w = Math.max(TG.minW, Math.ceil(this.badgeTagText.textWidth) + uiLook.tag.pad * 2);
    const grew = !!this.L && w !== this.tagW;
    this.tagW = w;
    this.badgeTagBg.resize(w, uiLook.tag.h);
    this.badgeTagBg.position.set(-w / 2, -uiLook.tag.h / 2);
    this.shapeTicket();
    // a wider tag reaches lower on the tilted ticket: the home keeps the plate clear of it
    if (grew && this.mode === "home" && !this.busy) this.layoutAll(this.L);
  }
  private tagW = 0;
  /** the light's shape: the ticket with its tag as it stands now */
  private shapeTicket(): void {
    const g = this.badgeTag, w = this.tagW * g.scale.x, h = uiLook.tag.h * g.scale.y;
    this.badgeSheen.pic(this.badgeBody, { x: g.x - w / 2, y: g.y - h / 2, w, h });
  }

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
  private syncOffer(): void {
    const o: Offer | null = getOffer();
    // the plate came or went, or its words changed: the home lays itself out again (in the game it does so on the way back)
    const changed = this.offer.set(o, hms(o ? offerLeft(o) : 0));
    if (this.L && changed && this.mode === "home" && !this.busy) this.layoutAll(this.L);
  }

  // ------------------------------------------------------------------ game cards
  /** A tile of a game still to come is dimmed with a «СКОРО» tag in the corner (a newbie took it for a game to play), and a
   *  tap says so on a plate off the tile. A game that is open to this player is bright and opens. */
  private buildGames(): void {
    const GC = H.gameCard, SN = GC.soon;
    const mk = (art: CardArt, name: string, k: number, open?: () => Promise<void>) => {
      const c = new Container({ label: art });
      const fr = panel(GC.w, GC.h, GC.r);
      fr.label = "frame";
      const pic0 = new Sprite();
      pic0.label = art;
      if (!open) pic0.tint = palette[SN.tint];
      const shade = new Graphics();
      const nm = new Sticker({ text: name, role: "head", letters: true, hot: true, layer: this.uiGlow });
      if (!open) nm.alpha = SN.nameAlpha;
      const soon = new Container({ label: "soon" });
      const st = new Sticker({ text: tr("home.soonTag"), role: "btnS" });
      const sw = Math.max(SN.minW, Math.ceil(st.textWidth) + uiLook.tag.pad * 2);
      st.position.set(sw / 2, uiLook.tag.h / 2);
      soon.addChild(capsule(sw, uiLook.tag.h), st);
      soon.visible = !open;
      c.addChild(fr, pic0, shade, nm, soon);
      const answer = open ? new CardAnswer(c, pic0) : null;
      if (answer) c.addChild(answer.lights);
      (c as Container & { p?: unknown }).p = { fr, pic0, shade, nm, soon, answer };
      pressable(c, open ? () => {
        // a second tap while the scene loads opens nothing, and must not put out the answer to the first
        if (this.busy || this.mode !== "home" || navBusy()) return;
        // the tap is answered at once: the game's scene is fetched and built meanwhile
        answer?.start();
        void open().finally(() => answer?.stop());
      } : (() => notice("soon", tr("home.soon"), c.getBounds())), { scale: GC.pressScale });
      this.homeAnims.push({ el: c, fn: (t) => {
        c.pivot.y = H.games.bob - H.games.bob * Math.cos(((t + k * GC.bobPhase) / 4) * Math.PI * 2);
      } });
      return c;
    };
    // the reels stand in the demo alone until the server has them (services/reels.ts)
    const first = REELS && DEMO ? mk("reels_sq", REELS_NAME, 0, () => this.openReels()) : mk("dice_sq", tr("home.dice"), 0);
    this.games.addChild(first, mk("mines_sq", tr("home.mines"), 1, sapperOpen() ? () => this.openSapper() : undefined));
  }

  /** «Сапёр» is a scene of its own, fetched at the first tap; «Барабаны» too. */
  private openSapper(): Promise<void> {
    return this.openGame(async () => (await import("./sapper")).goSapper());
  }
  private openReels(): Promise<void> {
    return this.openGame(async () => {
      if (REELS) await (await import("./reels")).goReels();
    });
  }
  private async openGame(into: () => Promise<void>): Promise<void> {
    if (this.busy || this.mode !== "home" || navBusy()) return;
    this.busy = true;
    try {
      await into();
    } catch (e) {
      console.error(e);
      noticeError(e);
    } finally {
      this.busy = false;
    }
  }

  // ------------------------------------------------------------------ game mode parts
  private buildGame(): void {
    // wallet capsules (top right)
    const row = new WalletRow({ stars: () => this.openTopup(), tries: () => this.openShop() });
    this.gameWallet = row;
    this.hud.addChild(row);
    this.gameAnims.push((t) => row.live(t));
    // back to home: Telegram's BackButton, plus a small arrow on screen outside Telegram
    this.gameUI.addChild(this.hud);
    this.gameUI.alpha = 0;
    this.gameUI.visible = false;
  }

  private makeTurbo(): TurboFx {
    const { TurboFx, wireTurbo } = turboPiece()!;
    const T = (this.turboMade = new TurboFx());
    // its hot light rides on the glass, under the rim: over the stand (0) and the turning disc (1)
    this.wheel.root.addChildAt(T.streaks, 2);
    // its salute: the sun of rays and the fireworks behind the wheel; the wheel springs at its hit and when it cools
    this.root.addChildAt(T.back, this.root.getChildIndex(this.burst) + 1);
    this.root.addChildAt(T.edges, this.root.getChildIndex(this.gameUI));
    this.root.addChildAt(T.screen, this.root.getChildIndex(this.gameUI) + 1);
    this.turboTop.addChild(T.meter);
    wireTurbo(T, this.wheel);
    this.placeTurbo();
    return T;
  }
  private makeTapHint(): TapHint {
    const h = (this.tapMade = new TapHint());
    this.gameUI.addChild(h);
    this.placeTapHint();
    return h;
  }
  private placeTapHint(): void {
    const f = this.stageFit;
    this.tapMade?.position.set(f.x + playLook.tap.x * f.s, f.y + playLook.tap.y * f.s);
    this.tapMade?.scale.set(f.s);
  }
  /** the turbo meter: where the old #spin bar stood (stage 195, 620) */
  private placeTurbo(): void {
    const f = this.stageFit, m = this.turboMade?.meter;
    m?.position.set(f.x + H.comp.stageMidX * f.s, f.y + H.comp.meterY * f.s);
    m?.scale.set(f.s);
  }
  /** what the first spin shows, made now if it is not yet (the turbo is in: `turboPiece`); `ahead`: a piece a step */
  private readyGame(ahead?: Step[]): void {
    const steps: Step[] = [...turboPiece()!.turboAhead(), () => void this.tapHint, () => void this.turbo];
    if (ahead) ahead.push(...steps);
    else if (!this.turboMade || !this.tapMade) runAhead(steps, Infinity);
  }

  /** The first press of a player quicker than the turbo's pictures and code waits for them here, before the play is asked for: the wheel
   *  stands (a thrown one turns on) as it does while the server answers, nothing has begun to move, and what does not come costs no try. */
  private async turboReady(): Promise<void> {
    if (this.turboMade) return;
    await Promise.race([fetchTurbo(acquire("turbo", "home")), new Promise((_, no) => setTimeout(() => no(new ApiError("network", "network")), TURBO_WAIT_MS))]);
    this.readyGame();
  }

  // ------------------------------------------------------------------ layout
  private layoutAll(l: Layout): void {
    // a new window size while the home still comes in (Telegram's sheet opening): the entrance ends at once, else its
    // tweens would bring the plate and the cards back to the old window's places, over the wheel (owner 2026-12-18)
    this.enterTl?.progress(1);
    this.L = l;
    const W = l.width, Hh = l.height;
    // landscape (a wide, low window): the wheel on the left, the discount and the game cards in a column on the right
    const land = W > Hh * H.comp.landRatio;
    const colW = land ? Math.min(W - 2 * l.margin, H.comp.colMaxLand) : Math.min(W - 2 * l.margin, H.comp.colMax);
    const x0 = (W - colW) / 2;
    const sideW = land ? Math.min(H.comp.sideMax, colW * H.comp.sideShare) : colW;
    const sideX = land ? x0 + colW - sideW : x0;
    const top = l.safe.top + H.comp.topInset;
    const bottom = Hh - l.safe.bottom - H.comp.bottomInset - H.comp.bottomExtra;
    const compact = l.mode === "compact" || l.mode === "landscape";
    // top bar
    const [av, wallet] = this.top.children as Container[];
    this.top.position.set(Math.round(x0), Math.round(top));
    const avS = W < H.comp.narrowW ? H.comp.avNarrow / H.layout.avW : 1;
    av.scale.set(avS);
    av.position.set(H.layout.avX * avS, H.layout.barMidY);
    // the wallet's right end on the column's
    wallet.x = colW - H.starsChip.w;
    // ticker
    let y = top + H.starsChip.h + H.comp.gap;
    const practice = spinsForNothing(); // a made-up player sees his own page: the crown at the edge says whose it is
    this.tick.visible = (this.tickOn || practice) && !compact && !land;
    if (this.tick.visible) {
      this.tickRun.visible = !practice;
      if (this.practiceTag) {
        // in the middle of the band, between its lamps (smaller when the column is narrow)
        const tag = this.practiceTag, room = colW - 2 * (H.layout.ticker.lampX + H.tickerBar.lampSize);
        tag.visible = practice;
        const own = tag.width / tag.scale.x;
        tag.scale.set(Math.min(1, room / Math.max(1, own)));
        tag.position.set(Math.round((colW - tag.width) / 2), H.layout.ticker.midY + H.tickerBar.textDy);
      }
      this.tick.position.set(Math.round(x0), Math.round(y));
      const cap = this.tick.children[0] as ReturnType<typeof capsule>;
      cap.resize(colW, H.tickerBar.h);
      this.tickSheen.box(0, 0, colW, H.tickerBar.h);
      this.tickBand = colW;
      this.tickX = Math.round(x0);
      this.tickRun.y = H.layout.ticker.midY;
      const F = H.tickerBar.fade;
      this.tickMask.texture = edgeFade(Math.max(1, Math.round(colW)), H.tickerBar.h, F.inset, F.len);
      this.tickMask.position.set(0, 0);
      const [, , lo, lon, ro, ron] = this.tick.children as Sprite[];
      lo.position.set(H.layout.ticker.lampX, H.layout.ticker.midY);
      lon.position.copyFrom(lo.position);
      ro.position.set(colW + H.comp.lampOut - H.comp.lampHalf, H.layout.ticker.midY);
      ron.position.copyFrom(ro.position);
      y += H.tickerBar.h + H.comp.gap;
    }
    // bottom: games and offer (landscape: the right column, offer on top, cards filling the rest); no discount, no plate:
    // the cards take its place
    const plate = this.offer.has;
    const plateRoom = plate ? H.offerBar.h + H.comp.gap : 0;
    const gw = (sideW - H.comp.cardGap) / 2;
    const gh = land ? Math.max(H.comp.landCardMin, Math.min(H.comp.landCardMax, bottom - (y + plateRoom))) : Math.max(Hh < H.comp.shortH ? H.comp.cardMinShort : H.comp.cardMin, Math.min(H.comp.cardMax, Hh * H.comp.cardShare));
    const heroTop = y;
    const hw = land ? colW - sideW - H.comp.landGap : colW;
    const cx = land ? x0 + hw / 2 : W / 2;
    let k: number, compTop: number, oy: number, gy: number;
    if (land) {
      gy = Math.min(bottom - gh, y + plateRoom);
      oy = gy - H.comp.cardGap - H.offerBar.h;
      const hh = Math.max(H.comp.heroMinLand, bottom + H.comp.bottomExtra - heroTop);
      k = Math.min(hw / H.comp.refW, hh / H.comp.refH);
      compTop = heroTop + (hh - H.comp.refH * k) * H.comp.topShare;
    } else ({ k, compTop, oy, gy } = this.stack(heroTop, bottom, gh, hw / H.comp.refW, plate));
    const heroBot = land ? bottom + H.comp.bottomExtra : (plate ? oy : gy) - H.comp.gap;
    this.games.children.forEach((c, i) => {
      const card = c as Container & { p: { fr: ReturnType<typeof panel>; pic0: Sprite; shade: Graphics; nm: Sticker; soon: Container; answer: CardAnswer | null } };
      card.position.set(sideX + i * (gw + H.comp.gap), gy);
      const p = card.p;
      p.fr.resize(gw, gh);
      p.pic0.texture = cardArt(p.pic0.label as CardArt, gw - H.card.inset * 2, gh - H.card.inset * 2);
      p.pic0.position.set(H.card.inset, H.card.inset);
      p.shade.clear();
      p.nm.setFit(gw - H.comp.nameInset - H.card.inset * 2);
      const inset = H.card.inset + (gh < H.comp.lowH ? H.comp.soonLow : H.gameCard.soon.inset);
      p.nm.position.set(gw / 2, gh - H.comp.nameLift + (gh < H.comp.lowH ? H.comp.nameLow : 0));
      p.soon.position.set(gw - p.soon.width - inset, inset);
      p.answer?.place(gw, gh, card.x, card.y);
    });
    // on whole pixels: words drawn half a pixel off are smeared over two (soft on screens of one pixel per point)
    this.offer.position.set(Math.round(sideX), Math.round(oy));
    this.offer.layout(sideW);
    // below the fold: the two scale cards start under the game cards (as drawn, where the first screen ends: the window
    // less 34 px)
    const appBottom = land ? bottom + H.comp.bottomInset : gy + gh;
    const moreW = Math.min(W - 2 * l.margin, H.more.layout.maxW);
    this.more.position.set((W - moreW) / 2, appBottom);
    const sectionH = this.more.layout(moreW);
    this.scroll.max = Math.max(0, appBottom + sectionH + l.safe.bottom - Hh);
    this.scroll.y = Math.min(this.scroll.y, this.scroll.max);
    // hero between
    this.heroK = k;
    const comp = (px: number, py: number) => ({ x: cx + (px - H.comp.refMidX) * k, y: compTop + py * k });
    const wc = comp(H.comp.wheelX, H.comp.wheelY);
    // the rim spans the hero box's whole width (386 px at k = 1: 0.4327 of the wheel units)
    this.homePlace = { x: wc.x, y: wc.y, s: HOME_K * k };
    const hc = comp(H.comp.haloX, H.comp.refH * H.comp.haloY);
    this.heroHalo.position.set(hc.x, hc.y);
    this.heroHalo.width = this.heroHalo.height = H.layout.haloRef * H.layout.haloK * k;
    const bp = comp(H.comp.badgeX + H.comp.badgeDx, H.comp.badgeY + H.comp.badgeDy);
    this.badge.position.set(bp.x, bp.y);
    this.badge.scale.set(this.badgeK(k));
    this.slideFrame = { W, H: Hh, cx, wy: wc.y, s: this.homePlace.s, hw, top: heroTop, bot: heroBot, compTop, k, land, rtl: l.rtl, cta: { x: bp.x, y: bp.y, s: this.badgeK(k) } };
    if (this.night) this.night.layout(this.slideFrame);
    else {
      this.edgeTab.side = l.rtl ? -1 : 1;
      this.edgeTab.edge = l.rtl ? 0 : W;
      this.edgeTab.y = wc.y;
    }
    this.badgeTag.scale.set(this.tagK(k));
    this.shapeTicket();
    this.heroTap.hitArea = { contains: (x: number, yy: number) => x >= cx - hw / 2 && x <= cx + hw / 2 && yy >= heroTop && yy <= heroBot };
    // backdrop focused on the wheel
    this.bd.resize(W, Hh, cx, wc.y - H.comp.bdLift, k);
    // game stage 390 × 700 fitted in the safe area
    const availH = Hh - l.safe.top - l.safe.bottom;
    const s = Math.min(W / H.comp.stageW, availH / H.comp.stageH);
    this.stageFit = { x: (W - H.comp.stageW * s) / 2, y: l.safe.top + (availH - H.comp.stageH * s) / 2, s };
    this.stage.position.set(this.stageFit.x, this.stageFit.y);
    this.stage.scale.set(s);
    this.burst.position.set(this.stageFit.x + H.comp.stageMidX * s, this.stageFit.y + H.comp.burstY * s);
    this.burstGlow.width = this.burstGlow.height = H.layout.burstSize * s;
    this.burstRays.forEach((r) => (r.width = r.height = H.layout.burstSize * s));
    this.vig.position.set(W / 2, Hh * H.comp.vigY);
    this.vig.width = W * H.comp.vigW;
    this.vig.height = Hh * H.comp.vigH;
    this.hudAt = { x: W - l.margin - H.starsChip.w, y: l.safe.top + H.comp.topInset };
    this.grabPad.hitArea = new Rectangle(0, 0, W, Hh);
    const BK = playLook.back;
    this.backAt = { x: l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, y: l.safe.top + H.comp.topInset + H.starsChip.h / 2 };
    this.placeSpread();
    this.gameBack.arrow.scale.x = l.rtl ? -1 : 1;
    this.placeTapHint();
    this.placeTurbo();
    this.winLayer.position.set(this.stageFit.x, this.stageFit.y);
    this.winLayer.scale.set(s);
  }

  /** The ticket's scale at hero scale k: its share of the hero (`badge.k`), and not so small that the word «КРУТИТЬ» shows under
   * `badge.wordMin` px. */
  private badgeK(k: number): number {
    return Math.max(k * H.badge.k, H.badge.wordMin / (this.badgeText.style.size * H.hop.stX));
  }

  /** The tag's own scale on the ticket (1 or more): its words stay legible at their narrowest in the hop. */
  private tagK(k: number): number {
    const s = this.badgeK(k);
    return legibleScale(s, this.badgeTagText.style.size * H.hop.stX) / s;
  }

  /** The first screen under the ticker (portrait): the hero (wheel, the ticket at its foot), the
   * discount plate, the game cards. As drawn for 390 × 844 while that leaves at least `comp.gap` under the hero's foot
   * (and no plate: the cards come up to its place). Else the gaps give way first (the room over the wheel, the gap
   * between the plate and the cards, the peek of the section below the cards), then the wheel gets smaller, down to
   * comp.minK of the size the window's width gives it and on down to comp.floorK of it; at the floor the plate and the
   * cards stay under the hero with the usual gaps, partly or wholly below the fold (the page scrolls). The floor gives way
   * only as far as the hero itself would leave the window. Nothing overlaps: the plate (the cards, with no plate) always
   * starts `comp.gap` under the hero's foot. */
  private stack(top: number, bottom: number, gh: number, kw: number, plate: boolean): { k: number; compTop: number; oy: number; gy: number } {
    const C = H.comp, T = C.tight;
    // the cards bob up this much
    const bob = 2 * H.games.bob;
    // as drawn for 390 × 844: the cards at the bottom, the plate over them, the hero in the rest
    const gy0 = bottom - gh, oy0 = gy0 - C.cardGap - H.offerBar.h;
    const hh = Math.max(C.heroMin, oy0 - C.gap - top);
    const k0 = Math.min(kw, hh / C.refH);
    // the crown stands `heroGap` under the ticker (owner 2026-12-15: an empty strip was left there); the height that frees
    // goes to the gaps under the hero, which come out equal
    const ct0 = top + Math.min(C.heroGap, hh - C.refH * k0);
    // the stack under a hero of scale k at compTop, with the gaps t of the way to their least (0: as drawn)
    const place = (k: number, ct: number, t: number) => {
      // pushed down, the plate stands on whole pixels (it is drawn rounded anyway); as drawn, everything stays put
      const foot = ct + this.foot(k), free = foot + C.gap;
      // as drawn with a plate and room to spare: the gaps hero → plate and plate → cards are the same
      const even = Math.round(foot + (gy0 - foot - H.offerBar.h) / 2);
      if (plate && t === 0 && even >= free && gy0 - even - H.offerBar.h >= C.cardGap) {
        return { k, compTop: ct, oy: even, gy: gy0, fits: true };
      }
      const oy = free > oy0 ? Math.ceil(free) : oy0;
      const gy = plate ? gy0 + (oy - oy0) + lerp(C.cardGap, Math.max(T.cardGap, grid.step), t) - C.cardGap : Math.max(oy0, free + bob);
      return { k, compTop: ct, oy, gy, fits: gy + gh <= bottom + t * C.bottomExtra };
    };
    // the hero in the window: the wheel's width size, smaller only while its foot would stand under the window's bottom
    const hero = (k: number) => top + this.foot(k) <= bottom + C.bottomExtra;
    const kHero = hero(kw) ? kw : search(0, kw, hero, false);
    // the floor: not under floorK of the width's size, unless the hero itself would not fit
    const kFloor = Math.min(C.floorK * kw, kHero);
    // the window's room made the wheel smaller than the floor: the hero is whole, the rest follows under it
    if (k0 < kFloor) return place(kFloor, top, 0);
    const first = place(k0, ct0, 0);
    if (first.fits) return first;
    // the gaps give way, as little as needed
    const gaps = (t: number) => place(k0, lerp(ct0, top, t), t);
    if (gaps(1).fits) return gaps(search(0, 1, (t) => gaps(t).fits, true));
    // then the wheel: down to minK of its width's size, then on down to the floor
    const wheel = (k: number) => place(k, top, 1);
    const kMin = Math.max(kFloor, Math.min(k0, C.minK * kw));
    if (wheel(kMin).fits) return wheel(search(kMin, k0, (k) => wheel(k).fits, false));
    if (wheel(kFloor).fits) return wheel(search(kFloor, kMin, (k) => wheel(k).fits, false));
    // at the floor: the rest stays below the fold
    return place(kFloor, ct0, 0);
  }

  /** How far under the hero's top its lowest part reaches at hero scale k: the ticket (its notched corners and its tag, at
   * the hop's most tilted rest), the wheel's rim. */
  private foot(k: number): number {
    const C = H.comp;
    const ticket = (C.badgeY + C.badgeDy) * k + this.badgeK(k) * this.badgeLow(this.tagK(k));
    const rim = C.wheelY * k + RO * HOME_K * k;
    return Math.max(ticket, rim);
  }

  /** The ticket's body in its own units (the hop turns it): a rectangle with its corners cut off (the art's notches leave
   * them empty). */
  private bodyOutline(): { x: number; y: number }[] {
    const B = H.badge, I = B.ink, kx = B.bodyW / I.w, ky = B.bodyH / I.h;
    const [l, t, r, b] = I.box.map((v, i) => (i % 2 ? (v - I.h / 2) * ky : (v - I.w / 2) * kx));
    const cx = I.cut[0] * kx, cy = I.cut[1] * ky;
    return [[l + cx, t], [r - cx, t], [r, t + cy], [r, b - cy], [r - cx, b], [l + cx, b], [l, b - cy], [l, t + cy]].map(([x, y]) => ({ x, y }));
  }

  /** The ticket's lowest point in the badge's units over its whole hop (the hop turns, squashes and lifts it about its
   * pivot; the tag's capsule ends are half circles). */
  private badgeLow(tk: number): number {
    const B = H.badge;
    const { ends, r } = this.tagEnds(tk);
    const px = B.bodyW * (B.pivotX - 0.5), py = B.bodyH * (B.pivotY - 0.5);
    let low = -Infinity;
    for (let i = 0; i < 60; i++) {
      const h = hopAt(i / 60), sn = Math.sin(h.rot * D2R), cs = Math.cos(h.rot * D2R);
      // as the hop sets it: the inner turned and squashed about the pivot, standing at x = px and y = its jump; a round
      // end becomes an ellipse as tall as r·|(sx·sin, sy·cos)|
      const y = (p: { x: number; y: number }) => h.ty + (p.x - px) * h.sx * sn + (p.y - py) * h.sy * cs;
      low = Math.max(low, ...this.bodyOutline().map(y), ...ends.map((p) => y(p) + r * Math.hypot(h.sx * sn, h.sy * cs)));
    }
    return low;
  }

  /** The tag's capsule in the ticket's units: the middles of its round ends and their radius (drawn `inset` inside its
   * frame). */
  private tagEnds(tk: number): { ends: { x: number; y: number }[]; r: number } {
    const TG = H.badge.tag;
    const r = (uiLook.tag.h / 2 - TG.inset) * tk, e = Math.max(0, this.tagW / 2 - uiLook.tag.h / 2) * tk, tc = Math.cos(TG.turn * D2R), ts = Math.sin(TG.turn * D2R);
    return { ends: [-1, 1].map((sx) => ({ x: TG.x + sx * e * tc, y: TG.y + sx * e * ts })), r };
  }

  // ------------------------------------------------------------------ the gifts of «ДНИ ПОДРЯД»
  /** Where each lands: a try and stars in their counters, a key on the room's tab, a coupon on the discount's plate (it takes its
   *  place unseen while the gift flies, and shows when it is there). In the wheel's game the tab and the plate are not on the screen:
   *  the way home is, and they wait there. */
  private giftMark(kind: string): Container {
    const away = this.mode !== "home", row = away ? this.gameWallet : this.wallet;
    if (kind === "try") return row.tries.mark;
    if (kind === "stars") return row.stars.mark;
    if (away) return this.gameBack;
    return kind === "key" ? this.edgeTab.mark : this.offer.mark;
  }
  private readonly gifts = {
    at: (g: { kind: string; n: number }): Point => {
      if (g.kind === "coupon" && this.mode === "home") {
        streakCoupon();
        demoGift(g.kind, g.n);
        this.syncOffer();
        this.offer.alpha = 0;
      }
      return this.giftMark(g.kind).getGlobalPosition();
    },
    landed: (g: { kind: string; n: number }): void => {
      streakLanded();
      if (g.kind !== "coupon" || this.offer.alpha) demoGift(g.kind, g.n);
      this.offer.alpha = 1;
      const place = this.giftMark(g.kind), k = place.scale.x;
      gsap.fromTo(place.scale, { x: k * H.bump.from, y: k * H.bump.from }, { x: k, y: k, duration: time.xlong1, ease: ease.spring });
    },
  };
  /** The gift that came with the last play: its window, once all of the play is over. */
  private async showGift(): Promise<void> {
    const g = takeStreakGift();
    if (!g) return;
    this.busy = true;
    try {
      await openGift(g, this.gifts);
    } catch (e) {
      // its window could not open: the gift is the player's all the same
      console.error(e);
      streakLanded();
    } finally {
      this.busy = false;
    }
  }
  private giftCall: gsap.core.Tween | null = null;
  private giftMade = false;
  /** a gift of another game («Сапёр») is shown here, once the home is free */
  private askGift(tries = 0): void {
    this.giftCall?.kill();
    this.giftCall = gsap.delayedCall(withdrawLook.ask.retry, () => {
      if (activeScene() !== this || !streakGift()) return;
      // its window is made first, or for so many looks at most
      if (this.taken() || (!this.giftMade && tries < withdrawLook.ask.giftLooks)) return this.askGift(tries + 1);
      void this.showGift();
    });
  }
  /** something stands over the home or goes on in it: nothing opens by itself */
  private taken(): boolean {
    return top()?.id !== this.id || this.mode !== "home" || this.busy || !!this.win || this.chestOpen || this.resuming || !!this.intro;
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
    const nx = nextSpin();
    // nothing to spin with: the button says «КУПИТЬ» (a dimmed «×0» ticket looked broken), the tag keeps the count
    const none = !w.free && nx === "none";
    this.badgeText.text = none ? tr("win.buy") : tr("wheel.spin");
    // the owner's practice spins for nothing: «БЕСПЛАТНО»
    const tag = w.free || spinsForNothing() ? tr("home.free") : w.tries > 0 ? tr("home.triesTag", { n: w.tries }) : nx === "stars" ? tr("home.forPrice", { price: w.price }) : tr("home.triesTag", { n: 0 });
    if (this.badgeTagText.text !== tag) {
      this.badgeTagText.text = tag;
      this.layoutTag();
    }
  }

  // ------------------------------------------------------------------ frame
  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    const nt = this.night;
    if (this.bd.visible) this.bd.update(t);
    const S = this.wheel.S;
    // the camera's move in draws back first (k < 0 for a moment): the wheel's place follows it, everything else stays in 0..1
    const qm = this.q.k, q = Math.max(0, qm);
    // wheel placement: home ⇄ game camera
    const z = Math.max(0, S.z);
    const gs = this.stageFit.s;
    const camK = (K0 + (1 - K0) * S.z) * gs;
    const camY = this.stageFit.y + (H.camera.y0 + (H.camera.y1 - H.camera.y0) * S.z) * gs;
    const gx = this.stageFit.x + H.comp.stageMidX * gs;
    const hp = this.homePlace;
    const tense = 1 + H.camera.tense * S.tense + S.punch;
    const shX = S.shake * H.shake.ampX * Math.sin(H.shake.freqX * t) * gs, shY = S.shake * H.shake.ampY * Math.sin(H.shake.freqY * t + H.shake.phaseY) * gs;
    this.stepScroll(dt);
    this.page.y = -this.scroll.y;
    nt?.update(dt, t, qm);
    if (!nt) {
      const ui = 1 - smooth(0, slideLook.game.fade, qm);
      this.edgeLayer.alpha = ui;
      this.edgeLayer.visible = ui > slideLook.snap.eps;
      this.edgeTab.live(this.tabEnter.k * ui, t, !!this.intro);
      const can = this.mode === "home" && !this.busy && !this.intro && this.ui.visible && !this.win && !this.chestOpen && !this.resuming && !navBusy();
      this.edgeTab.eventMode = can && qm <= 0 && this.tabEnter.k >= 1 ? "static" : "none";
    }
    // the wheel lives in the scrolling page: home place in the page's own space, game place on the screen
    this.wheel.root.position.set(lerp(hp.x, gx, qm) + shX, lerp(hp.y, camY - this.page.y, qm) + shY);
    this.wheel.root.scale.set(lerp(hp.s, camK, qm) * tense);
    nt?.dayApply(this.wheel);
    // the backdrop's layers move against the wheel: they grow with the camera (the spin's lunge too) and follow the scroll
    // …with a lag: the far layers arrive a moment after the wheel, which gives the move its depth
    const CL = H.camera.lunge, want = CL.parallax.game * q + CL.parallax.spin * clamp01(z);
    const cam = Math.abs(want - this.bdCam) < CL.parallax.still ? want : approach(this.bdCam, want, CL.parallax.lag, dt);
    if (cam !== this.bdCam) this.bd.setCamera((this.bdCam = cam));
    if (this.scroll.y !== this.bdScroll) this.bd.setScroll((this.bdScroll = this.scroll.y));
    this.wheel.update(dt, t);
    // home life
    this.heroHalo.alpha = (1 - H.life2.haloDip * (0.5 - 0.5 * Math.cos((t / H.life2.haloPeriod) * Math.PI * 2))) * (nt?.dayShare ?? 1) * this.bd.aura;
    this.heroHalo.scale.set((this.heroHalo.texture.width ? this.heroHalo.width / this.heroHalo.texture.width : H.life.haloFallback) * 1);
    if (nt) {
      // the day's backdrop goes under the night's sky; only the day slide answers a tap on the hero
      this.bd.visible = nt.dayBackdrop;
      this.bd.sleeping = !nt.dayBackdrop;
      if (nt.atDay !== this.heroTapOn) {
        this.heroTapOn = nt.atDay;
        this.heroTap.eventMode = nt.atDay ? "static" : "none";
      }
    }
    if (this.ui.visible) for (const a of this.homeAnims) a.fn(t);
    if (this.ui.visible) this.more.update(t, -this.page.y, -this.page.y + this.L.height);
    if (this.ui.visible) for (const s of this.sheens) s.tick(t);
    // game life
    // under an open win window the dark cover hides these anyway: switching them off keeps the full-screen layers in budget
    this.burst.alpha = q * this.under.v;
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
    this.burst.y = this.stageFit.y + (H.comp.burstY + (1 - clamp01(z)) * H.comp.burstDrop) * gs;
    this.burstRays[0].rotation = (t / H.life2.rays1S) * Math.PI * 2;
    this.burstRays[1].rotation = H.life.ray2Phase - (t / H.life2.rays2S) * Math.PI * 2;
    this.vig.alpha = Math.min(1, S.tense * H.life2.vigTense + S.lunge * CL.vig);
    if (this.gameUI.visible) for (const f of this.gameAnims) f(t);
    this.turboTop.visible = this.gameUI.visible;
    this.turboTop.alpha = this.gameUI.alpha;
    this.backLayer.visible = this.gameUI.visible && !this.chestOpen;
    this.backLayer.alpha = this.win ? 1 : this.gameUI.alpha;
    // turbo lamps & arcs live only in game mode: running them while hidden on home toggled child visibility every frame
    // and forced a full RenderGroup/index-buffer rebuild at 30–60 Hz
    const turbo = this.turboMade; // none yet: it is still on its way
    if (turbo && (this.mode === "game" || qm > 0 || S.spinning || S.heat > 0 || this.turboTop.visible)) {
      turbo.place(this.wheel.root.x, this.wheel.root.y + this.page.y, RO * this.wheel.root.scale.x, this.L.width, this.L.height);
      turbo.update(S, t, dt, this.L.width, this.L.height);
    }
    this.gameBack.renderable = !this.turboMade?.plaqueUp;
    // no hint over an open chest, win window, sheet or scene change (owner 2026-12-15: a hand stayed over the chest's summary)
    const covered = this.chestOpen || !!this.win || overlayOpen(["wheelGame"]);
    const waiting = !covered && this.mode === "game" && this.gameUI.alpha > playLook.swipe.fadeIn && !this.busy && !S.spinning && !this.grab.held && z < playLook.swipe.zMax;
    if (covered) {
      this.swipeHint.hold(t);
      this.tapMade?.hold();
    }
    this.swipeHint.update(t, waiting);
    // the ruby, the spin button, swells softly while the wheel waits for the player
    this.wheel.hubPulse = waiting ? H.hub.pulse * (0.5 - 0.5 * Math.cos((t / H.hub.period) * Math.PI * 2)) : 0;
    if (!covered) this.tapMade?.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
    // once a second: the offer clock
    const sec = Math.floor(t);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      if (this.ui.visible && this.offer.has) {
        const o = getOffer();
        if (o) this.offer.setClock(hms(offerLeft(o)));
        else this.syncOffer();
      }
    }
  };

  /** Nothing decisive moves: only the home's ambient loops (sway, lamps, halos). core/loop.ts then draws it at 30 frames a
   *  second once no finger touched the screen for a while; a spin, a win, a chest, the camera, a drag or flying sparks keep 60. */
  private quiet = (): boolean => {
    const S = this.wheel.S;
    return !this.busy && !S.spinning && S.omega === 0 && S.lunge <= 0 && !this.win && !this.chestOpen && !this.dragging && !this.grab.held
      && this.scroll.v === 0 && !navBusy() && this.fx.count === 0 && this.front.count === 0 && !(this.night?.moving ?? false);
  };

  /** another scene stands over the home; its numbers wait */
  private covered = false;
  private stale = false;
  enter(params?: unknown): void {
    this.covered = false;
    if (this.stale) {
      this.stale = false;
      this.syncOffer();
      this.syncNumbers(false);
      this.syncMore();
      this.maybeNight();
    }
    this.bd.sleeping = false;
    this.stops.push(onFrame(this.frame), this.listenScroll());
    this.stops.push(setIdle(this.quiet));
    this.listenNight();
    // the win pictures come in the background while the player looks at the home
    void this.turboCame.then(() => {
      preload("win", 3);
      // the gifts of «ДНИ ПОДРЯД» with them, but not onto the GPU: that is for their window (screens/sheets/streak.ts)
      gsap.delayedCall(3, () => void fetchAhead("streak").catch(() => undefined)); // not-look: the wait of the line above
    });
    // the parts arrive one by one only when the game opens. Back from the profile or the room the home is already whole:
    // the scenes' own cross-fade shows it (played again, the entrance left it half empty under that fade, its plates
    // and cards still rising: owner 2026-12-16, «странная анимация перехода из профиля на главный экран»)
    if (!this.entered) this.entrance();
    this.entered = true;
    if ((params as Staged | undefined)?.staged) {
      // the day's wheel from the top, and nothing opens by itself
      this.introTried = this.visited = true;
      this.scroll.y = this.scroll.v = 0;
      this.night?.jump(0);
      return;
    }
    // the last day of the withdrawal window: after the tutorial, a deck or the three chests, never over a spin
    void this.maybeIntro().then(() => this.askWithdraw());
    const gift = streakGift();
    if (gift) {
      this.giftMade = false;
      void giftAhead(gift).then(() => (this.giftMade = true));
      this.askGift();
    }
    this.stops.push(() => this.askCall?.kill(), () => this.giftCall?.kill());
    if (DEMO) {
      const show = dev("show");
      if (show !== null) gsap.delayedCall(H.timing.showDelay, () => void this.enterGame().then(() => this.showWin(Number(show))));
      // demo ?streak=3 | 2:play | lost | start: «ДНИ ПОДРЯД» in that state
      const streak = dev("streak");
      if (streak !== null) gsap.delayedCall(H.timing.showDelay, () => void openStreak(streak, this.gifts).then((spin) => (spin ? this.enterGame() : undefined)));
      // demo ?auto: the wheel spins by itself (onto ?to=N), lands and opens the win from its cell; again once the window closes
      // (?auto=room: through the door into the secret room, which spins by itself the same way)
      const auto = dev("auto");
      const toRoom = (): void => void (this.busy || !this.night ? gsap.delayedCall(H.timing.showDelay, toRoom) : this.openRoom());
      if (auto === "room") gsap.delayedCall(H.timing.showDelay, () => void this.maybeNight().then(toRoom));
      else if (auto !== null) gsap.delayedCall(H.timing.showDelay, () => void this.enterGame().then(() => this.spin()));
    }
    // a deck the player left undecided (closed or reloaded the app in the middle of it) opens again
    const held = takeHeld();
    if (held) {
      this.resuming = true; // until it opens, the return check must not open it again
      gsap.delayedCall(H.timing.resumeDelay, () => {
        this.resuming = false;
        void this.resumeDeck(held.prize);
      });
    }
    // back from the background: the server's numbers are read again, and a deck left open elsewhere comes back
    const back = () => {
      if (document.hidden) return;
      void onReturn(() => this.busy || this.wheel.S.spinning || !!this.win || this.chestOpen || this.resuming).then((yes) => {
        const h = yes ? takeHeld() : null;
        if (streakGift()) this.askGift();
        if (h) void this.resumeDeck(h.prize);
        // the owner edited the wheel since this one was built: on the idle home the page starts over with the new one
        else if (wheelChanged() && this.mode === "home" && !this.busy && !this.chestOpen && !this.win && !this.resuming) reloadOnce();
        // (at the room's door too it waits: the new page stands at the day's wheel)
        else if (!this.taken() && this.quiet() && (!this.night || this.night.atDay)) takeBuild(cameBack);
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
    if (DEMO) probeHook("chestAgain", () => (this.lastDeck && !this.chestOpen ? void this.openDeck(this.lastDeck) : undefined));
    probeHook("homeRects", () => this.rects());
    probeHook("homeEntrance", () => ({ wheel: this.wheelHolder.scale.x, aura: this.bd.aura }));
    probeHook("spinShow", () => this.spinShow());
    // the checks: the slide's place; `homeSlideTo(1)` goes to the night, `({ hold: 0.5 })` stops half way, `({ hold: null })` lets go
    probeHook("homeSlide", () => this.night?.state() ?? { p: 0, slide: 0, locked: true });
    probeHook("homeKeys", (n: number) => demoKeys(n));
    probeHook("homeSlideTo", (a: unknown) => {
      const n = this.night;
      if (!n) return;
      if (typeof a === "number") void n.goTo(a ? 1 : 0);
      else n.hold((a as { hold: number | null }).hold);
    });
    this.stops.push(() => probeHook("chestAgain", null), () => probeHook("homeRects", null), () => probeHook("homeEntrance", null), () => probeHook("spinShow", null), () => probeHook("homeSlide", null), () => probeHook("homeKeys", null), () => probeHook("homeSlideTo", null));
    // back on the home from the profile or the room; the first time the numbers have only just come with the start
    if (this.visited) {
      back();
      // back from the room: the door stands on its slide and greets the player (never on return from the profile)
      if (this.fromRoom) {
        this.fromRoom = false;
        this.night?.afterRoom();
      }
    }
    this.visited = true;
  }

  /** the swipe's listener on the canvas (it is made when the night is built, or at once if it is already) */
  private listenNight(): void {
    this.nightStop?.();
    this.nightStop = this.night ? this.night.listen(app.canvas as HTMLCanvasElement) : null;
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
    const n = this.night ? this.night.rects() : null;
    const rim = RO * this.wheel.root.scale.x;
    const tag = this.tagEnds(this.badgeTag.scale.x), wt = this.badgeInner.worldTransform;
    // the round ends: circles under the ticket's turn and squash (half extents r·|(a, c)| and r·|(b, d)|)
    const ends = tag.ends.map((p) => this.badgeInner.toGlobal(p));
    const rx = tag.r * Math.hypot(wt.a, wt.c), ry = tag.r * Math.hypot(wt.b, wt.d);
    return {
      plate: this.offer.visible ? { x: this.offer.x, y: this.offer.y + this.page.y, w: this.offer.w, h: H.offerBar.h } : null,
      ticket: box(this.bodyOutline().map((p) => this.badgeInner.toGlobal(p))),
      tag: box(ends.flatMap((p) => [{ x: p.x - rx, y: p.y - ry }, { x: p.x + rx, y: p.y + ry }])),
      keyTag: n && r(n.keyTag),
      tab: this.edgeTab.visible ? r(this.edgeTab.body()) : null,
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

  /** The checks (tests/e2e/spin-show.spec.ts): the camera of the spin, the turbo's bar, the hints, the
   *  spins asked of the server, the wheel's centre. */
  private spinShow(): Record<string, unknown> {
    const st = this.turboMade?.state, sh = this.swipeHint, th = this.tapMade;
    return {
      camSettled: camera.settled, z: this.wheel.S.z, meterVisible: !!st?.visible, meterAlive: !st?.spent, asked: this.asked,
      hands: [sh, th].some((h) => !!h?.visible && h.alpha > playLook.swipe.shown),
      wheel: { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y },
      // the owner's practice: a point on the sector under the pointer, the picked sector, the one under the pointer
      pickAt: this.wheel.root.toGlobal({ x: 0, y: -RS * wheelLook.view.pick.probeR }), pick: this.wheel.pick, under: this.wheel.indexAt(),
    };
  }

  private chestOpen = false;
  private againNext = false;
  /** the home has been on the screen before */
  private visited = false;
  /** The undecided deck: into the game, the chest straight away, then back to the wheel. */
  private resuming = false;
  private async resumeDeck(p: Prize): Promise<void> {
    // one deck at a time: the start check and the return check may both find it
    if (this.resuming || this.chestOpen || this.win) return;
    this.resuming = true;
    try {
      await this.resumeDeckNow(p);
    } finally {
      this.resuming = false;
    }
  }
  private async resumeDeckNow(p: Prize): Promise<void> {
    await this.enterGame();
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: H.timing.fade });
    this.gameUI.alpha = 0;
    await this.openDeck(p).catch((e) => this.deckFailed(e));
    gsap.to(this.wheel.root, { alpha: 1, duration: H.timing.fade, overwrite: true });
    gsap.to(this.gameUI, { alpha: 1, duration: H.timing.fadeShort });
  }

  private lastDeck: Prize | null = null;
  /** The chest with the won videos (games/chest/open.ts) over the home. */
  private async openDeck(p: Prize, covered?: () => void): Promise<void> {
    this.chestOpen = true;
    this.lastDeck = p;
    let entered = false;
    try {
      entered = await (await import("../games/chest/open")).openDeck(this.root, this.L, p, covered);
      this.deckRetried = false;
    } finally {
      this.chestOpen = false;
      if (!entered) setTeleScene(this.mode === "game" ? "wheel" : "home");
    }
  }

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
      const p = this.homePlace;
      hold.scale.set(pop.k);
      hold.position.set(p.x * (1 - pop.k), p.y * (1 - pop.k));
    };
    grow();
    tl.to(pop, { k: 1, duration: time.xlong2, ease: ease.pop, onUpdate: grow }, E.wheel.at);
    this.bd.aura = 0;
    tl.to(this.bd, { aura: 1, duration: time.long2, ease: ease.out }, E.aura.at);
    tl.from(this.badge.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.badge.at);
    if (dev("slide") !== "night") {
      this.tabEnter.k = 0;
      tl.to(this.tabEnter, { k: 1, duration: time.long2, ease: ease.pop }, E.wheel.at);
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
    if (this.mode !== "home" || this.busy || this.intro) return;
    if (await openPrize(kind)) await this.enterGame();
  }
  /** the cards count the stars spent in the games; their windows say how many are left, so they are made again while the home rests */
  private syncMore(): void {
    if (this.more.sync()) this.layoutAll(layout());
    prizesAtRest();
  }

  // ------------------------------------------------------------------ the page's scroll (touch drag, wheel, glide)
  private stepScroll(dt: number): void {
    const S = this.scroll;
    if (this.dragging) return;
    if (Math.abs(S.v) < SC.stopV) {
      S.v = 0;
      return;
    }
    const sec = Math.min(dt / 1000, SC.maxDt);
    S.y = Math.max(0, Math.min(S.max, S.y + S.v * sec));
    S.v *= Math.exp(-SC.friction * sec);
    if (S.y <= 0 || S.y >= S.max) S.v = 0;
  }
  private dragging = false;

  /** a finger or the mouse drags the page; the wheel scrolls it. Only on the home itself, only on the canvas (sheets are DOM above it). */
  private listenScroll(): () => void {
    const cv = app.canvas as HTMLCanvasElement;
    const S = this.scroll;
    let down: { id: number; y0: number; at0: number; moved: boolean } | null = null;
    const samples: { y: number; t: number }[] = [];
    const can = () => this.mode === "home" && !this.busy && !this.intro && this.ui.visible && S.max > 0;
    const onDown = (e: PointerEvent) => {
      if (!can()) return;
      down = { id: e.pointerId, y0: e.clientY, at0: S.y, moved: false };
      samples.length = 0;
      S.v = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      // a horizontal swipe on the hero is the slide's: this finger does not scroll
      if (this.night?.claimed) {
        down = null;
        return;
      }
      if (!down.moved && Math.abs(e.clientY - down.y0) > SC.slop) {
        down.moved = true;
        this.dragging = true;
        // a drag is not a tap: the buttons under the finger stop listening until it lifts
        this.page.interactiveChildren = false;
      }
      if (!down.moved) return;
      S.y = Math.max(0, Math.min(S.max, down.at0 + down.y0 - e.clientY));
      const now = performance.now();
      samples.push({ y: e.clientY, t: now });
      while (samples.length > 1 && now - samples[0].t > SC.window * 1000) samples.shift();
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const was = down.moved;
      down = null;
      this.dragging = false;
      if (was && samples.length > 1) {
        const a = samples[0], b = samples[samples.length - 1];
        S.v = b.t > a.t ? ((a.y - b.y) / (b.t - a.t)) * 1000 : 0;
      }
      setTimeout(() => (this.page.interactiveChildren = true), 0);
    };
    const onWheel = (e: WheelEvent) => {
      if (!can() || e.target !== cv) return;
      S.v = 0;
      S.y = Math.max(0, Math.min(S.max, S.y + e.deltaY * (e.deltaMode === 1 ? 16 : 1)));
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("wheel", onWheel, { passive: true });
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onUp);
    return () => {
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("wheel", onWheel);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
    };
  }

  // ------------------------------------------------------------------ home → game → home
  async enterGame(): Promise<void> {
    if (this.mode === "game" || this.busy) return;
    // the game starts from the day's wheel (a deck resumed, the lure's «играть»: the slide goes back first)
    if (this.night && !this.night.atDay) await this.night.goTo(0);
    if ((this.mode as Mode) === "game" || this.busy) return;
    // the camera never waits for the turbo: while it is not in, the first press makes it (`turboReady`)
    if (turboPiece()) this.readyGame();
    this.busy = true;
    this.mode = "game";
    this.scroll.v = 0;
    setTeleScene("wheel");
    sceneViewed("wheel");
    pushOverlay("modal", "wheelGame", () => this.backFromGame());
    const tl = gsap.timeline();
    const S = this.wheel.S;
    const G = H.toGame;
    // the tap presses the wheel in; the camera draws back with it, then flies in on a spring: one clear overshoot, a swing
    // back and rest (homeLook.toGame.cam). The wheel pops out of the press on its own, livelier spring.
    const C = G.cam, M = C.spring, end = sprungRest(M), peak = G.camIn.at + sprungPeak(M), cam = { t: 0 };
    tl.to(cam, { t: end, duration: end, ease: ease.linear, onUpdate: () => void (this.q.k = sprung(M, cam.t)), onComplete: () => void (this.q.k = 1) }, G.camIn.at);
    tl.to(S, { punch: G.press.to, duration: G.press.duration, ease: G.press.ease }, 0);
    tl.to(S, { punch: 0, ...G.pop }, G.camIn.at + M.backT);
    tl.to(S, { lunge: C.accent.to, duration: C.accent.in, ease: ease.out }, peak - C.accent.in);
    tl.to(S, { lunge: 0, duration: C.accent.out, ease: ease.out }, peak);
    tl.to(S, { theta: S.theta + Math.PI * 2, duration: time.loop1, ease: ease.outStrong }, G.spin.at);
    if (this.wheel.stand) tl.to(this.wheel.stand.ped, { v: 1, ...P_ST.rise }, P_ST.riseAt);
    tl.to(this.badge, { alpha: 0, duration: time.long1, ease: ease.windup }, 0);
    tl.to(this.badge, { rotation: G.badgeTurn, duration: time.long1, ease: ease.windup }, 0);
    tl.to(this.heroHalo, { alpha: 0, duration: time.long1 }, 0);
    tl.to(this.top, { y: this.top.y - G.topLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.topAt);
    tl.to(this.tick, { y: this.tick.y - G.tickLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.tickAt);
    tl.to(this.offer, { y: this.offer.y + G.offerDrop, alpha: 0, duration: time.long1, ease: ease.windup }, G.offerAt);
    // the section under the fold leaves with the offer: a tall screen shows its top edge under the wheel (owner 2026-12-16)
    tl.to(this.more, { y: this.more.y + G.offerDrop, alpha: 0, duration: time.long1, ease: ease.windup }, G.offerAt);
    this.games.children.forEach((c, i) => {
      tl.to(c, { y: c.y + G.cards.drop, rotation: i ? G.cards.turn : -G.cards.turn, alpha: 0, duration: time.long1, ease: ease.windup }, G.cards.at + i * G.cards.step);
    });
    tl.call(() => {
      const p = { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y };
      for (let i = 0; i < G.sparks.count; i++) sparks(this.fx, p.x + Math.cos(i * G.sparks.step) * G.sparks.reach, p.y + Math.sin(i * G.sparks.step) * G.sparks.reach, 2, 1);
    }, [], peak);
    this.gameUI.visible = true;
    // the game's UI comes right after the overshoot: the wallet drops in from above on a soft bounce, the arrow pops
    tl.to(this.gameUI, { alpha: 1, duration: time.medium3 }, peak + G.uiLag);
    tl.fromTo(this.hud.pivot, { y: G.hudDrop }, { y: 0, ...G.hudIn }, peak + G.uiLag);
    const arrow = { k: 0 };
    tl.to(arrow, { k: 1, ...G.hudIn, onUpdate: () => void this.gameBack.scale.set(arrow.k) }, peak + G.uiLag);
    await tl;
    this.ui.visible = false;
    this.busy = false;
    // a tap on the ruby while the camera came in
    if (this.spinQueued) {
      this.spinQueued = false;
      void this.spin();
    }
  }

  /** Back in the game: it leaves unless the wheel is still turning (then the step stays in the history) */
  private backFromGame(): void {
    if (this.mode !== "home" && (this.busy || this.wheel.S.spinning || this.win)) {
      pushOverlay("modal", "wheelGame", () => this.backFromGame());
      return;
    }
    void this.leaveGame();
  }

  async leaveGame(): Promise<void> {
    if (this.mode === "home" || this.busy || this.wheel.S.spinning || this.win) return;
    this.busy = true;
    this.mode = "home";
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
    const L = this.L;
    tl.call(() => this.layoutAll(L), [], 0);
    for (const c of [this.top, this.tick, this.offer, this.more, ...this.games.children] as Container[]) {
      const y = c.y;
      c.y = y;
      tl.to(c, { alpha: 1, rotation: 0, duration: time.long2, ease: ease.pop }, B.backAt);
    }
    await tl;
    this.gameUI.visible = false;
    this.busy = false;
  }

  private openTopup(): void {
    if (telegramOnly()) void openTelegramOnly("wallet");
    else void openTopup();
  }

  private openShop(): void {
    if (telegramOnly()) void openTelegramOnly("spin");
    else void openShop();
  }

  // ------------------------------------------------------------------ spin
  /** `flick`: the speed of a throw when the finger started the spin */
  /** (x, y) of the screen is on the ruby in the hub of the game's wheel (at least a `hub.tapMin` px target) */
  private onHub(x: number, y: number): boolean {
    const r = Math.max(H.hub.tapMin, H.hub.tap * this.stageFit.s);
    return this.mode === "game" && !this.wheel.S.spinning && !this.win && !this.chestOpen && this.wheel.S.z < playLook.swipe.zMax
      && Math.hypot(x - this.wheel.root.x, y - this.wheel.root.y - this.page.y) <= r;
  }

  /** a tap on the ruby spins; while the camera is still coming in it waits for it */
  /** The owner's practice: a tap on a sector of the waiting wheel picks it (another tap on it: chance again). */
  private pickAt(at: { x: number; y: number }): void {
    if (this.mode !== "game" || this.busy || this.wheel.S.spinning || this.win || this.chestOpen) return;
    const i = this.wheel.sectorAt(at);
    if (i === null) return;
    this.wheel.pick = pickSector("wheel", i) ?? -1;
    haptic("tick");
  }

  private hubTap(): void {
    if (this.busy && !this.wheel.S.spinning && !this.win && this.mode === "game" && !this.spinCtl) this.spinQueued = true;
    else void this.spin();
  }

  async spin(flick = 0): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    if (telegramOnly()) {
      if (this.grab.release()) this.grab.settle();
      void openTelegramOnly("spin");
      return;
    }
    this.busy = true;
    try {
      await this.turboReady();
      // the result first (server or demo); nothing moves before it is decided
      this.asked++;
      const r = await askSpin();
      if (r.play) gameStarted("wheel", r.paid);
      void import("../games/wheel/win").then((m) => m.winDuring(this.winInfo(r.prize), this.stageFit.s, "wheelGame")).catch(() => undefined);
      const gift = streakGift();
      if (gift) void giftAhead(gift);
      // whoever has spun does not need the tutorial
      markIntroDone();
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.grab.release() || flick;
      setTeleScene("spin");
      // the wallet and the arrow step aside while the wheel turns and over the win window (owner 2026-12-16: «убери когда
      // идёт прокрутка»); the window has its own cross, and Telegram's Back still closes it
      gsap.to([this.hud, this.gameBack], { alpha: 0, ...playLook.hud });
      this.gameBack.eventMode = "none";
      const gs = this.stageFit.s;
      this.root.eventMode = "static";
      this.root.hitArea = new Rectangle(0, 0, this.L.width, this.L.height);
      const sp = startSpin(this.wheel, this.turbo, this.tapHint, this.fx, this.front, {
        hub: () => ({ x: this.wheel.root.x, y: this.wheel.root.y + this.page.y }),
        burst: () => ({ x: this.stageFit.x + H.comp.stageMidX * gs, y: this.stageFit.y + H.comp.turboBurstY * gs }),
        width: () => this.L.width,
        ui: this.gameUI,
      }, r.index, flick);
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      this.root.eventMode = "passive";
      this.root.hitArea = null;
      await this.landed(r.index, r);
    } catch (e) {
      gameLeft("wheel"); // a play the server took that did not reach its prize
      if (this.grab.release()) this.grab.settle();
      this.turboMade?.show(false);
      if (e instanceof ApiError && (e.code === "no_tries" || e.code === "no_stars")) {
        haptic("error");
        // no try left and the stars do not cover a spin → «almost enough» with what is missing (old wheel/wallet.js);
        // the server out of step with the wallet (it says no tries, the wallet still shows one) → the pack shop
        if (e.code === "no_stars" || nextSpin() === "none") void openAlmost(getWallet().price);
        else this.openShop();
      } else if (!(e instanceof ApiError && e.code === "busy")) {
        if (!(e instanceof ApiError)) console.error(e);
        noticeError(e);
      }
      // the server may have spun and only the answer was lost: the numbers are read again, and a deck it holds opens
      if (e instanceof ApiError && e.code !== "busy") void this.afterFail();
    } finally {
      gsap.to([this.hud, this.gameBack], { alpha: 1, ...playLook.hud });
      this.gameBack.eventMode = "static";
      this.busy = false;
      this.spinCtl = null;
      this.root.eventMode = "passive";
      this.root.hitArea = null;
    }
    // the gift for days in a row comes after all of the play, before the next spin
    await this.showGift();
    if (this.shopLink !== null) {
      toChat(this.shopLink);
      this.shopLink = null;
    }
    if (this.againNext) {
      this.againNext = false;
      void this.spin();
    }
  }

  /** the coupon's «КУПИТЬ»: the bot opens on the payment of so many videos (its /start videos_<count>; "": just the chat) once the play is
   *  over, the day's gift too; the owner's practice and the demo have none */
  private shopLink: string | null = null;

  /** After a failed spin or chest: the wallet and the last play are read again; a deck still waiting opens. */
  private async afterFail(): Promise<void> {
    const deck = await resync();
    if (streakGift()) this.askGift();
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

  private async landed(index: number, r: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    await land(this.wheel, index, r.prize, this.fx, this.prizeScreen(index));
    gameEnded("wheel", r.prize.kind);
    await this.showWin(index, r);
  }

  private prizeScreen(i: number): { x: number; y: number } {
    const p = this.wheel.prizePoint(i);
    const root = this.wheel.root;
    return { x: root.x + p.x * root.scale.x, y: root.y + this.page.y + p.y * root.scale.y };
  }

  /** what the window says, by the wallet as it is now (`more`: tries it does not have yet) */
  private winInfo(p: Prize, more = 0): WinInfo {
    const w = getWallet();
    return { prize: p, total: p.kind === "ticket" ? w.tries + more : w.stars, againPrice: spinForStars() ? w.price : undefined };
  }
  private async showWin(index: number, r?: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    const p = r?.prize ?? getSectors()[index].prize;
    // the hero starts exactly as the cell draws the prize (its origin, size and turn): the hand-over does not jump
    const s = this.stageFit, at = this.wheel.prizeAt(index), wr = this.wheel.root;
    const from = { x: (wr.x + at.x * wr.scale.x - s.x) / s.s, y: (wr.y + this.page.y + at.y * wr.scale.y - s.y) / s.s, s: (at.k * wr.scale.x) / s.s, rot: at.rot, rig: true };
    // the window's code (a piece of its own, fetched once the home is up) and its pictures, together
    const [{ WinWindow }] = await Promise.all([import("../games/wheel/win"), acquire("win", "wheelGame")]);
    take(this.wheel);
    // the window opens: the «УДАЧИ!» lamp goes; the numbers the win adds are counted first, so the window says the
    // tries after the credit and offers the next spin by what the player has now (a newbie read «+3 ПОПЫТКИ» over
    // «Всего попыток: 0»)
    this.turboMade?.show(false);
    if (r) applyWin(r);
    const win = new WinWindow(this.winInfo(p, r ? 0 : p.n), this.L.width, this.L.height, from, s.s);
    this.win = win;
    // Back closes the window (as its cross does)
    pushOverlay("modal", "win", () => win.close("close"));
    setTeleScene("win");
    this.winLayer.addChild(win.dark, win.root);
    const P = H.prize;
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: P.wheelDim.duration, ease: ease.wave, delay: P.wheelDim.delay });
    this.gameUI.alpha = 0;
    gsap.to(this.under, { v: 0, duration: P.underOut.duration, delay: P.underOut.delay, overwrite: true });
    const act = await win.result, count = win.count;
    popOverlay("win");
    this.win = null;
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
    gsap.to(this.gameUI, { alpha: 1, duration: H.timing.fadeShort });
    // «ЕЩЁ»: the next spin starts once this one has fully ended (it still holds `busy` here)
    if (act === "again" || (DEMO && dev("auto") !== null && dev("auto") !== "room")) {
      if (this.busy) this.againNext = true;
      else void this.spin();
    }
  }

  /** The owner's list of screens: the wheel stands on the prize (or on its first sector, when it has no such prize) and its window opens. */
  private async stagedWin(prize: Prize): Promise<void> {
    await this.enterGame();
    if (this.busy || this.mode !== "game") return;
    this.busy = true;
    // the wallet and the arrow are away, as after a spin
    gsap.to([this.hud, this.gameBack], { alpha: 0, ...playLook.hud });
    this.gameBack.eventMode = "none";
    try {
      const index = Math.max(0, getSectors().findIndex((s) => samePrize(s.prize, prize)));
      this.wheel.S.theta = index * this.wheel.g.step;
      await this.showWin(index, { index, prize, play: null, paid: false, wallet: getWallet() });
    } finally {
      gsap.to([this.hud, this.gameBack], { alpha: 1, ...playLook.hud });
      this.gameBack.eventMode = "static";
      this.busy = false;
    }
    if (!this.againNext) return;
    this.againNext = false;
    void this.spin();
  }

  // ------------------------------------------------------------------ the secret room: the second slide
  /** Tap on the right-edge tab: slides straight to the door, or loads NightSlide immediately if tapped before it finished. */
  private async tapEdgeTab(): Promise<void> {
    if (this.night) {
      void this.night.goTo(1);
      return;
    }
    if (this.tabPending) return;
    this.tabPending = true;
    try {
      const n = await this.maybeNight(true);
      if (n && activeScene() === this && this.mode === "home" && !this.busy && !this.intro) void n.goTo(1);
    } finally {
      this.tabPending = false;
    }
  }

  /** The night slide (the secret room's door, a swipe from the day wheel; owner 2026-12-19) is there from the start, locked for
   *  a newbie (owner 2026-12-15: two newbies took a room that came only with the first key for a fault). The «room found» mark
   *  is written as before: once there is a key. Its promise is the slide's arrival (the tutorial's last step lights it). */
  private maybeNight(urgent = false): Promise<NightSlide | null> {
    this.nightDue = true;
    if (urgent) {
      this.nightUrgent = true;
      this.nightBuildWake?.();
    }
    if (this.night) {
      this.night.syncKeys();
      markFound();
      return Promise.resolve(this.night);
    }
    if (this.nightLoading) return this.nightLoad ?? Promise.resolve(null);
    this.nightLoading = true;
    this.nightLoad = Promise.all([acquire("room", "home", undefined, true), acquire("night", "home"), acquire("portal", "home")]).then(async () => {
      markFound();
      // built a moment after the home, not on its first frames: the wheel's pictures are baked then (skipped on an explicit tap); and never
      // under another scene: a player quick to enter «Сапёр» had it built under its «КАК ИГРАТЬ» (CI 2026-12-23)
      if (!this.nightUrgent) {
        await new Promise<void>((r) => {
          const call = gsap.delayedCall(slideLook.swipe.build, () => {
            if (activeScene() === this && !navBusy()) this.nightBuildWake?.();
            else call.restart(true);
          });
          this.nightBuildWake = () => {
            call.kill();
            this.nightBuildWake = null;
            r();
          };
        });
      }
      const n = new NightSlide({
        day: { wheel: this.wheel, ticket: this.badgeBox, lamps: this.tickLampsOn },
        fx: this.fx,
        pageY: () => this.page.y,
        scrolled: () => this.dragging,
        can: () => this.mode === "home" && !this.busy && !this.intro && this.ui.visible && !this.win && !this.chestOpen && !this.resuming && !navBusy(),
        lit: () => !!this.intro,
        hold: (on) => (this.page.interactiveChildren = !on),
        enter: () => void this.openRoom(),
        noKey: () => this.noKey(),
      }, this.edgeTab);
      this.night = n;
      this.edgeLayer.visible = false;
      this.root.addChildAt(n.sky, this.root.getChildIndex(this.bd) + 1);
      this.page.addChildAt(n.below, this.page.getChildIndex(this.wheelHolder) + 1);
      this.page.addChildAt(n.above, this.page.getChildIndex(this.badge) + 1);
      if (this.slideFrame) n.layout(this.slideFrame);
      if (dev("slide") === "night") n.jump(1);
      if (this.entered && !this.covered) this.listenNight();
      return n;
    });
    return this.nightLoad;
  }

  // ------------------------------------------------------------------ the last day of the withdrawal window
  private askCall: gsap.core.Tween | null = null;
  /** The window's days are over and its sheet was not shown yet: «21 ДЕНЬ ПРОШЁЛ» opens once the home is free (no tutorial,
   *  spin, win, deck, chests or other sheet); the server remembers it was shown, once a window. The bot's «Вывести»
   *  (?open=withdraw) opens the sheet the same way, in the state the window is in. */
  private askWithdraw(): void {
    this.askCall?.kill();
    this.askCall = gsap.delayedCall(withdrawLook.ask.retry, () => {
      // the last day's sheet (once a window), or the sheet the bot's «Вывести» asked for
      const w = getWithdraw(), ask = w.ask && w.state === "ready";
      if (activeScene() !== this || (!ask && !wantsWithdraw() && !wantsFreeVideo())) return;
      if (this.taken() || streakGift()) return this.askWithdraw();
      // the bot's «🎞 Пробники»: «ВИДЕО БЕСПЛАТНО», whose «КРУТИТЬ» goes to the wheel
      if (!ask && !wantsWithdraw()) {
        freeVideoOpened();
        void openFreeVideo().then(async (spin) => {
          if (spin) await this.enterGame();
        });
        return;
      }
      withdrawOpened();
      if (ask) withdrawSeen();
      void import("../screens/sheets/withdraw").then((m) => m.openWithdraw({ festive: ask }));
    });
  }

  // ------------------------------------------------------------------ the first-visit tutorial
  /** Opens the tutorial for a newcomer who has not seen it, once the home's entrance has played. */
  private async maybeIntro(): Promise<void> {
    if (this.introTried) return;
    this.introTried = true;
    if (!(await introWanted().catch(() => false))) return;
    // the tutorial's code is a piece of its own: only a newcomer downloads it, while the home's entrance plays
    // (its look and its shapes come with it: nothing of it is in the first download)
    const asked = performance.now();
    const { Intro, introLook, lit } = await import("../ui/intro/intro");
    await new Promise<void>((r) => gsap.delayedCall(Math.max(0, introLook.openDelay - (performance.now() - asked) / 1000), r));
    // a deck waiting, a game under way or another screen: the tutorial stays out of the way (the flag is not set)
    if (activeScene() !== this || this.mode !== "home" || this.busy || this.win || this.chestOpen || this.resuming || this.intro) return;
    const W = introLook.window;
    this.intro = new Intro({
      parent: this.root,
      wheel: () => this.wheelSpot(lit, W.padWheel, W.pad),
      night: async () => (void this.maybeNight(), true),
      nightSpot: () => {
        const spots = this.night ? this.night.spots() : this.tabSpots();
        return spots.length ? spots.map((r) => lit.box(r, W.padTab)) : null;
      },
      toDoor: async () => {
        const n = await this.maybeNight(true);
        if (!n || activeScene() !== this) return false;
        await n.goTo(1);
        return true;
      },
      doorSpot: () => (this.night ? [lit.arch(this.night.doorSpot(), W.padDoor)] : null),
      closed: () => {
        this.intro = null;
        // the player starts at the wheel
        if (this.night && !this.night.atDay) void this.night.goTo(0);
      },
    });
    this.intro.open();
  }

  /** the visible part of the edge tab on screen before NightSlide takes it over */
  private tabSpots(): { x: number; y: number; w: number; h: number }[] {
    const f = this.slideFrame, t = this.edgeTab;
    if (!f || !t.visible) return [];
    const b = t.body(), edge = t.edge;
    const x = Math.max(0, Math.min(b.x, edge)), r = Math.min(f.W, Math.max(b.right, edge));
    return [{ x, y: b.y, w: Math.max(0, r - x), h: b.height }];
  }

  /** the wheel's rim and its ticket on the screen now (the wheel springs, the ticket hops, the page may be scrolled) */
  private wheelSpot(lit: typeof import("../ui/intro/lit"), padRim: number, padTicket: number): Spot {
    const c = this.wheel.root.getGlobalPosition(), a = this.badgeBody.getBounds(), g = this.badgeTag.getBounds();
    const x = Math.min(a.x, g.x), y = Math.min(a.y, g.y), b = { x, y, width: Math.max(a.x + a.width, g.x + g.width) - x, height: Math.max(a.y + a.height, g.y + g.height) - y };
    return [lit.ring(c.x, c.y, RO * this.wheel.root.worldTransform.a, padRim), lit.box({ x: b.x, y: b.y, w: b.width, h: b.height }, padTicket)];
  }

  /** The way into the room, the tap on the door with a key: the
   *  key flies to its lock, the lock opens, the leaves open, the blue tunnel carries the player in (fx/portal.ts). */
  private async openRoom(): Promise<void> {
    const n = this.night;
    if (!n || this.busy || this.mode !== "home") return;
    this.busy = true;
    let way: Way | null = null;
    try {
      void ready("room", { portal: true });
      const spot = n.openDoor();
      try {
        way = await (await import("../fx/portal")).enterRoom(spot, this.L);
      } catch (e) {
        // the way's pictures did not come: the door stands again
        n.closeDoor();
        throw e;
      }
      this.fromRoom = true;
      await go("room", { portal: true }, way);
    } finally {
      // the room failed to build, or the navigation refused: the door stands again, nothing is left hanging
      if (activeScene() === this) this.fromRoom = false;
      way?.cancel();
      this.busy = false;
    }
  }

  /** The tap on the locked door (it has knocked): «НУЖЕН КЛЮЧ» says how a key is got (a video sold in the chest);
   *  once the room is known, it shows what it gives, and the way there leads through the game's wheel. */
  private async noKey(): Promise<void> {
    if (this.busy || this.mode !== "home") return;
    if (!roomKnown()) return openNoKey();
    if (await openRoomLure()) await this.enterGame();
  }

  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.nightStop?.();
    this.nightStop = null;
    this.bd.sleeping = true; // the game over the home does not pay for its lights
    this.covered = true;
    if (streakGift()) giftAway();
  }

  dispose(): void {
    this.leave();
    this.layoutStop?.();
    this.stopPractice?.();
    this.loops.forEach((l) => l.kill());
    gsap.killTweensOf(this.tabEnter);
    this.nightBuildWake?.();
    this.night?.dispose();
    this.intro?.dispose();
    this.swipeHint.dispose();
    this.tapMade?.dispose();
    this.turboMade?.dispose();
    this.wheel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}
