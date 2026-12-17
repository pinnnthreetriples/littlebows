// THE HOME and THE WHEEL GAME are one scene with two modes: the wheel on the home screen is the same wheel that flies
// in and spins, so entering the game is a camera move, never a page or a scene load (old shell/game.js openWheel).
//   home: top bar, winners ticker, the hero (halo, wheel, ticket), the discount bar, the two game cards.
//   game: burst glow and rays behind the wheel, the wheel at its game place (the ruby in its hub spins), the wallet capsules.
import gsap from "gsap";
import { Container, Graphics, RenderLayer, Sprite, Texture } from "pixi.js";
import type { Scene } from "../core/nav";
import { activeScene, back, pushOverlay, popOverlay } from "../core/nav";
import { app } from "../core/app";
import { onFrame } from "../core/loop";
import { scrolls } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic, on as tgOn, user } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { acquire, fetchAhead, preload, release, tex, upload } from "../core/assets";
import { enterBlue, enterRoom } from "../fx/portal";
import { ease, grid, hex, palette, rgba, time } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { uiLook } from "../design/parts/ui";
import { pedestalLook } from "../design/parts/pedestal";
import { iconOf, prizeOf } from "../design/catalog";
import { edgeFade, halo as haloTex, rays as raysTex, glow as glowTex, sheen as sheenTex, vignette } from "../fx/textures";
import { approach, clamp01, keyed, lerp, smooth, sprung, sprungPeak, sprungRest, D2R } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { Backdrop } from "../ui/pixi/backdrop";
import { capsule, jelly, panel, Sheen } from "../ui/pixi/frames";
import { label, legibleScale, pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { blit } from "../ui/pixi/painter";
import { ValueChip, rowRight } from "../ui/pixi/chip";
import { isRtlText, Sticker } from "../ui/pixi/sticker";
import { num, t as tr, time as hms } from "../services/i18n";
import { applyWin, chestsOf, getOffer, getSectors, getWallet, last, nextSpin, offerLeft, onReturn, onWallet, resync, spin as askSpin, takeHeld, wheelChanged, winsFeed, type Offer } from "../services/game";
import type { ServerWin } from "../services/api";
import type { ArtName } from "../design/art";
import type { Prize } from "../design/catalog";
import { ApiError, dev, wording } from "../services/api";
import { reloadOnce } from "../services/reload";
import { WheelView } from "../games/wheel/view";
import { K0, RO } from "../games/wheel/geometry";
import { Grab, overlayOpen, SwipeHint, TapHint } from "../games/wheel/play";
import { backArrow } from "../ui/pixi/back";
import { firstKey } from "../games/chest/firstKey";
import { playLook } from "../design/parts/play";
import { wheelLook } from "../design/parts/wheel";
import { camera, settleBack, type Spin } from "../games/wheel/spin";
import { land, startSpin, giveBack, take, tickFast, wireTurbo } from "../games/wheel/round";
import { TurboFx } from "../games/wheel/turbo";
import { openAlmost, openNoKey, openRoomLure, openShop, openTopup } from "../screens/sheets";
import { go, ready } from "../core/nav";
import { Rectangle } from "pixi.js";
import { WinWindow } from "../games/wheel/win";
import { probeHook } from "../core/probe";
import { onCancel } from "../core/pointer";
import { openChest, type ChestEnd } from "../games/chest/scene";
import { openTrio } from "../games/chest/trio";
import { doorFoot, HomeDoor } from "./homeDoor";
import { MoreCards } from "./homeMore";
import { OfferPlate } from "./offerPlate";
import { toast } from "../ui/dom/toast";
import { Intro } from "../ui/intro/intro";
import { box, ring, type Spot } from "../ui/intro/lit";
import { introLook } from "../design/parts/intro";
import { introWanted, markIntroDone } from "../services/intro";

type Mode = "home" | "game";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked once per size
// (instead of a mask and a translucent band on top every frame).
const cardCache = new Map<string, ReturnType<typeof atlasPiece>>();
/** The picture of a feed line's prize (videos: by how many, as in the lists). */
const FEED_ART: Record<ServerWin["kind"], ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", stars: "rb_star", keys: "nt_key" };
const feedArt = (w: ServerWin): ArtName => (w.kind === "videos" ? iconOf(prizeOf({ videos: w.n })) : FEED_ART[w.kind]);

function cardArt(art: "dice_sq" | "mines_sq", w: number, h: number): ReturnType<typeof atlasPiece> {
  const key = `${art}:${Math.round(w)}x${Math.round(h)}`;
  let t = cardCache.get(key);
  if (t) return t;
  t = atlasPiece(w, h, (c) => {
    c.beginPath();
    c.roundRect(0, 0, w, h, H.card.radius);
    c.clip();
    const src = tex(art);
    const s = Math.max((w + 16) / src.width, (h + 16) / src.height);
    const pw = src.width * s, phh = src.height * s;
    blit(c, art, w / 2 - pw / 2, (h + 16) * H.card.focusY - H.card.shiftY - phh * H.card.focusY, pw, phh);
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
/** The ticket's hop at `k` (its 0..1 place in the cycle): turn (degrees), squash and jump. */
function hopAt(k: number): { rot: number; sx: number; sy: number; ty: number } {
  let rot = -H.hop.rotA, ty = 0, sx = 1, sy = 1;
  if (k < H.hop.t1) rot = lerp(-H.hop.rotA, -H.hop.rotB, k / H.hop.len1);
  else if (k < H.hop.t2) rot = lerp(-H.hop.rotB, -H.hop.rotA, (k - H.hop.t1) / H.hop.len2);
  else if (k < H.hop.t3) [sx, sy, ty] = [lerp(1, H.hop.sqX, (k - H.hop.t2) / H.hop.len3), lerp(1, H.hop.sqY, (k - H.hop.t2) / H.hop.len3), lerp(0, 2, (k - H.hop.t2) / H.hop.len3)];
  else if (k < H.hop.t4) [sx, sy, ty, rot] = [lerp(H.hop.sqX, H.hop.stX, (k - H.hop.t3) / H.hop.len4), lerp(H.hop.sqY, H.hop.stY, (k - H.hop.t3) / H.hop.len4), lerp(2, -H.hop.jumpY, (k - H.hop.t3) / H.hop.len4), lerp(-H.hop.rotA, -H.hop.rotC, (k - H.hop.t3) / H.hop.len4)];
  else if (k < H.hop.t5) [sx, sy, ty, rot] = [lerp(H.hop.stX, H.hop.bounceX, (k - H.hop.t4) / H.hop.len5), lerp(H.hop.stY, H.hop.bounceY, (k - H.hop.t4) / H.hop.len5), lerp(-H.hop.jumpY, 0, (k - H.hop.t4) / H.hop.len5), lerp(-H.hop.rotC, -H.hop.rotA, (k - H.hop.t4) / H.hop.len5)];
  else if (k < H.hop.t6) [sx, sy] = [lerp(H.hop.bounceX, 1, (k - H.hop.t5) / H.hop.len6), lerp(H.hop.bounceY, 1, (k - H.hop.t5) / H.hop.len6)];
  return { rot, sx, sy, ty };
}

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
const SC = H.more.scroll;

export function homeScene(): Scene {
  return new Home();
}

/** the player has found the secret room (he had a key): the first-key scene then does not play again, the deck's key is
 *  no surprise any more, the door's tap without a key shows what the room gives */
function roomKnown(): boolean {
  try {
    return dev("secret") !== null || localStorage.getItem("lbRoom.found") === "1";
  } catch {
    return dev("secret") !== null;
  }
}
/** the room is found with the first key (written as it always was: once the wallet has one, or the room is known) */
function markFound(): void {
  if (getWallet().keys <= 0 && !roomKnown()) return;
  try {
    localStorage.setItem("lbRoom.found", "1");
  } catch {
    /* fine */
  }
}

class Home implements Scene {
  id = "home";
  budget = "lobby" as const;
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
  private spinQueued = false;
  private hud = new Container({ label: "hud" });
  private hudTries!: ValueChip;
  private hudStars!: ValueChip;
  private fx = new Emitter(true);
  private front = new Emitter(false);
  private turbo = new TurboFx();
  /** the turbo button over all of the turbo's light and particles: its word reads in every frame (owner 2026-12-15) */
  private turboTop = new Container({ label: "turboTop" });
  /** the finger on the wheel (old input.js / hints.js): throw to spin, the swipe hint, the tap hint, the back arrow */
  private grab!: Grab;
  private swipeHint = new SwipeHint();
  private tapHint = new TapHint();
  private grabPad = new Container({ label: "grabPad" });
  private gameBack = backArrow(() => back());
  private spinCtl: Spin | null = null;
  private stage = new Container({ label: "stage390" });
  private winLayer = new Container({ label: "winLayer" });
  private backLayer = new Container({ label: "backLayer" });
  private win: WinWindow | null = null;
  // numbers
  /** the top bar's wallet chips: they grow with their numbers, the row keeps its right end */
  private starsNum!: ValueChip;
  private triesNum!: ValueChip;
  private topW = 0;
  private mode: Mode = "home";
  private q = { k: 0 }; // 0 home … 1 game placement
  private stops: (() => void)[] = [];
  private loops: gsap.core.Animation[] = [];
  private homeAnims: { el: Container; fn: (t: number) => void }[] = [];
  private gameAnims: ((t: number) => void)[] = [];
  private sheens: Sheen[] = [];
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
  /** the secret room's door: on the home from the start (locked until the first key) */
  private door: HomeDoor | null = null;
  private doorAt = { x: 0, y: 0, k: 1 };
  private layoutStop: (() => void) | null = null;
  /** the first-visit tutorial while it is open (the page does not scroll, and nothing else answers a tap) */
  private intro: Intro | null = null;
  private introTried = false;

  async prepare(): Promise<void> {
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.more = new MoreCards();
    const sectors = getSectors();
    this.wheel = new WheelView(sectors.map((s) => s.prize), { pedestal: 0, onTick: (sp) => tickFast(sp) && haptic("tick") });
    this.wheelHolder.addChild(this.wheel.root);
    // turbo's hot light rides on the glass, under the rim
    this.wheel.root.addChildAt(this.turbo.streaks, 2); // over the stand (0) and the turning disc (1)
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
    this.buildTop();
    this.buildTicker();
    this.buildHero();
    this.buildOffer();
    this.buildGames();
    this.buildGame();
    this.ui.addChild(this.more, this.tick, this.offer, this.games, this.top);
    this.more.setStars(getWallet().stars);
    this.uiGlow.attach(...this.sheens, ...this.tickLampsOn);
    this.page.addChild(this.hero, this.wheelHolder, this.heroTap, this.badge, this.ui, this.uiGlow);
    // the back arrow's own layer, above everything of the game (it is hidden for the spin and the win window)
    this.root.addChild(this.bd, this.burst, this.page, this.vig, this.gameUI, this.turbo.screen, this.fx, this.front, this.turboTop, this.winLayer, this.backLayer);
    this.turboTop.addChild(this.turbo.meter);
    this.turboTop.eventMode = "none";
    // the turbo's salute: its sun of rays and fireworks behind the wheel; the wheel springs at its hit and when it cools
    this.root.addChildAt(this.turbo.back, this.root.getChildIndex(this.burst) + 1);
    this.root.addChildAt(this.turbo.edges, this.root.getChildIndex(this.gameUI));
    wireTurbo(this.turbo, this.wheel);
    this.wheel.root.addChild(this.swipeHint);
    // the pad under the game UI takes a finger on the wheel (the wallet sits above it; the ruby in the hub is taken here too)
    this.grabPad.eventMode = "static";
    this.gameUI.addChildAt(this.grabPad, 0);
    this.gameUI.addChild(this.tapHint);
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
        onCancel(e.pointerId, () => this.grab.cancel());
      } else if (this.grab.over(e.global.x, e.global.y)) this.wheel.press(wheelLook.view.press.light);
    });
    this.grabPad.on("globalpointermove", (e) => this.grab.move(e.global.x, e.global.y));
    this.grabPad.on("pointerup", (e) => {
      const d = this.hubDown;
      this.hubDown = null;
      if (d && Math.hypot(e.global.x - d.x, e.global.y - d.y) <= H.hub.slop && this.onHub(e.global.x, e.global.y)) this.hubTap();
      this.grab.up();
    });
    this.grabPad.on("pointerupoutside", () => {
      this.hubDown = null;
      this.grab.up();
    });
    // during cruise a tap anywhere drives the wheel (the result is already decided; taps only change the show)
    this.root.on("pointerdown", (e) => {
      const sp = this.spinCtl;
      if (!sp || !sp.tap()) return;
      this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
    });
    this.layoutStop = onLayout((l) => this.layoutAll(l));
    this.layoutAll(layout());
    onWallet(() => {
      this.syncOffer();
      this.syncNumbers(true);
      this.more.setStars(getWallet().stars);
      this.maybeDoor();
    });
    this.maybeDoor();
    this.syncNumbers(false);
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
    av.label = "avatar";
    // stars chip
    const stars = new Container({ label: "starsChip" });
    this.starsNum = new ValueChip({ h: H.starsChip.h, minW: H.starsChip.w, numL: H.top.stars.numL, role: "num" });
    const sCap = this.starsNum.cap;
    const sStar = pic("rb_star", H.starsChip.starSize);
    stars.addChild(this.starsNum, sStar);
    sStar.position.set(H.top.stars.star.x, H.top.stars.star.y);
    this.homeAnims.push({ el: stars, fn: (t) => {
      const u = Math.sin((t / H.starsChip.starS) * Math.PI * 2);
      sStar.rotation = (u * H.starsChip.starDeg * Math.PI) / 180;
      sStar.scale.set((H.starsChip.starSize / sStar.texture.width) * (H.starsChip.scaleBase + H.starsChip.scaleAmp * u));
    } });
    // the star balance tops the stars up (the profile's «ПОПОЛНИТЬ»); the tickets and their plus buy tries (owner
    // 2026-12-15: the stars chip opened a sheet of tries, as the tickets did, and nothing led to the stars)
    pressable(stars, () => void openTopup(), { hit: { ...H.top.stars.hit } });
    // tries chip
    const tries = new Container({ label: "triesChip" });
    const plusR = H.triesChip.w - H.top.tries.plus.x;
    this.triesNum = new ValueChip({ h: H.starsChip.h, minW: H.triesChip.w, numL: H.top.tries.numL, trail: H.top.tries.trail, role: "num" });
    const tCap = this.triesNum.cap;
    const ticket = new Container();
    const tk = pic("tk_body", H.triesChip.ticketSize);
    const tkStar = pic("fx_star", H.triesChip.starSize);
    tkStar.position.set(H.top.tries.tkStar.x, H.top.tries.tkStar.y);
    ticket.addChild(tk, tkStar);
    ticket.position.set(H.top.tries.ticket.x, H.top.tries.ticket.y);
    const plus = new Container({ label: "plus" });
    const pg = pic("rd_green", H.triesChip.plusSize);
    const px = pic("tk_cross", H.triesChip.crossSize);
    plus.addChild(pg, px);
    plus.position.set(H.top.tries.plus.x, H.top.tries.plus.y);
    tries.addChild(this.triesNum, ticket, plus);
    this.homeAnims.push({ el: tries, fn: (t) => {
      const u = Math.sin((t / H.triesChip.period) * Math.PI * 2);
      ticket.y = H.top.tries.ticketY + u;
      ticket.rotation = ((-3 - 3 * u) * Math.PI) / 180;
      const s2 = H.triesChip.starBase + H.triesChip.starAmp * (0.5 + 0.5 * Math.sin((t / H.triesChip.period) * Math.PI * 2));
      tkStar.scale.set((H.triesChip.starSize / tkStar.texture.width) * s2);
      tkStar.rotation = Math.sin((t / H.triesChip.period) * Math.PI * 2) * H.triesChip.starSwing;
      pg.scale.set((H.triesChip.plusSize / pg.texture.width) * (H.triesChip.plusBase + H.triesChip.plusAmp * Math.sin((t / H.triesChip.plusPeriod) * Math.PI * 2)));
      const k = (t % H.triesChip.crossPeriod) / H.triesChip.crossPeriod;
      px.rotation = Math.PI / 4 + (k < H.triesChip.crossRest ? 0 : (Math.PI / 2) * gsap.parseEase("back.inOut(1.4)")((k - H.triesChip.crossRest) / H.triesChip.crossTurn));
    } });
    pressable(tries, () => this.openShop(), { hit: { ...H.top.tries.hit } });
    // a longer number widens its chip: the plus keeps to the right end, the whole chip stays pressable, the row
    // keeps its right end
    const grow = (c: Container, chip: ValueChip, sh: () => Sheen | undefined) => () => {
      c.hitArea = new Rectangle(0, 0, chip.w, H.starsChip.h);
      sh()?.resize(chip.w, H.starsChip.h);
      if (chip === this.triesNum) plus.x = chip.w - plusR;
      this.placeChips();
    };
    this.top.addChild(av, stars, tries);
    const chipSheens: Sheen[] = [];
    for (const c of [sCap, tCap]) {
      const sh = new Sheen(c.width, H.starsChip.h, H.sheens.chipPeriod, H.sheens.chipDelay, H.sheens.chipAlpha);
      c.addChild(sh);
      this.sheens.push(sh);
      chipSheens.push(sh);
    }
    this.starsNum.onResize = grow(stars, this.starsNum, () => chipSheens[0]);
    this.triesNum.onResize = grow(tries, this.triesNum, () => chipSheens[1]);
  }

  /** the top bar's chips from the right end of the column: tries, then stars */
  private placeChips(): void {
    const [, stars, tries] = this.top.children as Container[];
    tries.x = this.topW - this.triesNum.w;
    stars.x = tries.x - H.comp.chipGap - this.starsNum.w;
  }

  // ------------------------------------------------------------------ winners ticker
  /** The ticker shows the server's feed of the latest wins (`winsFeed`): fewer than `minItems` lines, or none, and there is no
   *  ticker at all (the layout gives its place to the hero); nothing in it is made up outside the demo. */
  private buildTicker(): void {
    const T = H.tickerBar;
    const feed = winsFeed().filter((w) => w.n > 0 && w.kind in FEED_ART).slice(0, T.maxItems);
    if (feed.length < T.minItems) return;
    this.tickOn = true;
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
    for (let k = 1; k <= Math.ceil(H.comp.colMax / this.tickW); k++) cycle(k * this.tickW, this.tickRun);
    const lamps: Sprite[] = [];
    for (const side of [0, 1]) {
      const off = pic("bulb_off", H.tickerBar.lampSize);
      const on = pic("bulb_on", H.tickerBar.lampSize);
      on.blendMode = "add";
      off.label = on.label = side ? "lampR" : "lampL";
      lamps.push(off, on);
    }
    this.tick.addChild(cap, this.tickRun, ...lamps, this.tickMask);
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
    const sh = new Sheen(H.tickerBar.w, H.tickerBar.h, H.sheens.tickerPeriod, H.sheens.tickerDelay, H.sheens.tickerAlpha);
    cap.addChild(sh);
    this.sheens.push(sh);
  }

  // ------------------------------------------------------------------ hero: halo, ticket badge
  private buildHero(): void {
    this.heroHalo.texture = haloTex();
    this.heroHalo.anchor.set(0.5);
    this.heroHalo.blendMode = "add";
    this.hero.addChild(this.heroHalo);
    // the free-try ticket stuck on the rim
    const body = pic("tk_body", H.badge.bodyW);
    this.badgeBody = body;
    const bandS = new Sprite(sheenTex());
    bandS.anchor.set(0.5);
    bandS.blendMode = "add";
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
      const u = ((t % H.badge.hopPeriod) / H.badge.hopPeriod);
      bandS.visible = u > H.badge.bandFrom && u < H.badge.bandTo;
      bandS.x = lerp(-H.badge.bandX, H.badge.bandX, (u - H.badge.bandFrom) / H.badge.bandLen);
      bandS.width = H.hero.band.w;
      bandS.height = H.hero.band.h;
      bandS.alpha = H.hero.band.alpha;
    } });
    const inner = new Container();
    inner.addChild(body, bandS, this.badgeText, star, this.badgeTag);
    inner.pivot.set(H.badge.bodyW * (H.badge.pivotX - 0.5), H.badge.bodyH * (H.badge.pivotY - 0.5));
    inner.position.copyFrom(inner.pivot);
    this.badgeInner = inner;
    this.badge.addChild(inner);
    pressable(this.heroTap, () => this.enterGame());
    this.heroTap.on("pointerdown", () => this.wheel.press());
  }
  private badgeInner = new Container();
  /** the ticket's picture (the tutorial lights it, not the sheen band around it) */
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
    // a wider tag reaches lower on the tilted ticket: the home keeps the plate clear of it
    if (grew && this.mode === "home" && !this.busy) this.layoutAll(this.L);
  }
  private tagW = 0;

  // ------------------------------------------------------------------ offer bar
  private buildOffer(): void {
    this.offer = new OfferPlate(this.uiGlow);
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
  /** «Кости» and «Сапёр» are coming to the new game: their tiles are dimmed with a «СКОРО» tag in the corner (a newbie
   *  took them for games to play), and a tap says so in a toast off the tile. */
  private buildGames(): void {
    const GC = H.gameCard, SN = GC.soon;
    const mk = (art: "dice_sq" | "mines_sq", name: string, k: number) => {
      const c = new Container({ label: art });
      const fr = panel(GC.w, GC.h, GC.r);
      fr.label = "frame";
      const pic0 = new Sprite();
      pic0.label = art;
      pic0.tint = palette[SN.tint];
      const shade = new Graphics();
      const nm = new Sticker({ text: name, role: "head", letters: true, hot: true, layer: this.uiGlow });
      nm.alpha = SN.nameAlpha;
      const soon = new Container({ label: "soon" });
      const st = new Sticker({ text: tr("home.soonTag"), role: "btnS" });
      const sw = Math.max(SN.minW, Math.ceil(st.textWidth) + uiLook.tag.pad * 2);
      st.position.set(sw / 2, uiLook.tag.h / 2);
      soon.addChild(capsule(sw, uiLook.tag.h), st);
      c.addChild(fr, pic0, shade, nm, soon);
      (c as Container & { p?: unknown }).p = { fr, pic0, shade, nm, soon };
      pressable(c, () => toast(tr("home.soon"), c.getBounds()), { scale: GC.pressScale });
      this.homeAnims.push({ el: c, fn: (t) => {
        c.pivot.y = H.games.bob - H.games.bob * Math.cos(((t + k * GC.bobPhase) / 4) * Math.PI * 2);
      } });
      return c;
    };
    this.games.addChild(mk("dice_sq", tr("home.dice"), 0), mk("mines_sq", tr("home.mines"), 1));
  }

  // ------------------------------------------------------------------ game mode parts
  private buildGame(): void {
    // wallet capsules (top right)
    const mkCap = (art: "tk_body" | "rb_star", w: number) => {
      const n = new ValueChip({ h: H.walletCap.h, minW: H.walletCap.w, numL: H.walletRow.numL, role: "numS" });
      const ic = pic(art, w);
      ic.position.set(H.walletRow.icon.x, H.walletRow.icon.y);
      n.addChild(ic);
      return { c: n, n, ic };
    };
    const a = mkCap("tk_body", H.walletCap.ticketIcon), b = mkCap("rb_star", H.walletCap.starIcon);
    this.hudTries = a.n;
    this.hudStars = b.n;
    // the two chips end where the stars chip of its design width ends: a longer number grows them to the left
    // stars, then tries: the order of the home's top row
    const row = () => rowRight([b.c, a.c], H.walletRow.gap, H.walletCap.w);
    a.n.onResize = b.n.onResize = row;
    row();
    this.hud.addChild(a.c, b.c);
    this.gameAnims.push((t) => {
      const u = Math.sin((t / H.walletCap.period) * Math.PI * 2);
      a.ic.rotation = ((u * H.walletCap.swingDeg - 0.5) * Math.PI) / 180;
      b.ic.scale.set((H.walletCap.starIcon / b.ic.texture.width) * (H.walletCap.starBase + H.walletCap.starAmp * Math.sin((t / H.walletCap.starPeriod) * Math.PI * 2)));
    });
    // back to home: Telegram's BackButton, plus a small arrow on screen outside Telegram
    this.gameUI.addChild(this.hud);
    this.gameUI.alpha = 0;
    this.gameUI.visible = false;
  }

  // ------------------------------------------------------------------ layout
  private layoutAll(l: Layout): void {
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
    const [av, stars, tries] = this.top.children as Container[];
    this.top.position.set(Math.round(x0), Math.round(top));
    const avS = W < H.comp.narrowW ? H.comp.avNarrow / H.layout.avW : 1;
    av.scale.set(avS);
    av.position.set(H.layout.avX * avS, H.layout.barMidY);
    this.topW = colW;
    tries.y = stars.y = 0;
    this.placeChips();
    // ticker
    let y = top + H.starsChip.h + H.comp.gap;
    this.tick.visible = this.tickOn && !compact && !land;
    if (this.tick.visible) {
      this.tick.position.set(Math.round(x0), Math.round(y));
      const cap = this.tick.children[0] as ReturnType<typeof capsule>;
      cap.resize(colW, H.tickerBar.h);
      this.tickBand = colW;
      this.tickX = Math.round(x0);
      this.tickRun.y = H.layout.ticker.midY;
      const F = H.tickerBar.fade;
      this.tickMask.texture = edgeFade(Math.round(colW), H.tickerBar.h, F.inset, F.len);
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
    const hw = land ? colW - sideW - 16 : colW;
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
      const card = c as Container & { p: { fr: ReturnType<typeof panel>; pic0: Sprite; shade: Graphics; nm: Sticker; soon: Container } };
      card.position.set(sideX + i * (gw + H.comp.gap), gy);
      const p = card.p;
      p.fr.resize(gw, gh);
      p.pic0.texture = cardArt(p.pic0.label as "dice_sq" | "mines_sq", gw - H.card.inset * 2, gh - H.card.inset * 2);
      p.pic0.position.set(H.card.inset, H.card.inset);
      p.shade.clear();
      p.nm.setFit(gw - H.comp.nameInset - H.card.inset * 2);
      const inset = H.card.inset + (gh < H.comp.lowH ? H.comp.soonLow : H.gameCard.soon.inset);
      p.nm.position.set(gw / 2, gh - H.comp.nameLift + (gh < H.comp.lowH ? H.comp.nameLow : 0));
      p.soon.position.set(gw - p.soon.width - inset, inset);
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
    const dp = comp(H.comp.doorX, H.comp.doorY);
    this.doorAt = { x: dp.x, y: dp.y, k: legibleScale(k, H.comp.doorSize) };
    this.placeDoor();
    const bp = comp(H.comp.badgeX + H.comp.badgeDx, H.comp.badgeY + H.comp.badgeDy);
    this.badge.position.set(bp.x, bp.y);
    this.badge.scale.set(this.badgeK(k));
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
    this.hudAt = { x: W - l.margin - H.comp.hudInset, y: l.safe.top + 10 };
    this.grabPad.hitArea = new Rectangle(0, 0, W, Hh);
    const BK = playLook.back;
    this.backAt = { x: l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, y: l.safe.top + BK.top + BK.edge };
    this.placeSpread();
    this.gameBack.arrow.scale.x = l.rtl ? -1 : 1;
    this.tapHint.position.set(this.stageFit.x + playLook.tap.x * s, this.stageFit.y + playLook.tap.y * s);
    this.tapHint.scale.set(s);
    // the turbo meter: where the old #spin bar stood (stage 195, 620)
    this.turbo.meter.position.set(this.stageFit.x + H.comp.stageMidX * this.stageFit.s, this.stageFit.y + H.comp.meterY * this.stageFit.s);
    this.turbo.meter.scale.set(this.stageFit.s);
    this.winLayer.position.set(this.stageFit.x, this.stageFit.y);
    this.winLayer.scale.set(s);
  }

  /** The ticket's scale at hero scale k: its smallest words are the tag's, at their narrowest in the ticket's hop. */
  private badgeK(k: number): number {
    return legibleScale(k, this.badgeTagText.style.size * H.hop.stX);
  }

  /** The first screen under the ticker (portrait): the hero (wheel, the ticket and the door at its foot), the
   * discount plate, the game cards. As drawn for 390 × 844 while that leaves at least a grid step under the hero's foot
   * (and no plate: the cards come up to its place). Else the gaps give way first (the room over the wheel, the gap
   * between the plate and the cards, the peek of the section below the cards), then the wheel gets smaller, down to
   * comp.minK of the size the window's width gives it, and under that only as far as the cards would leave the window.
   * Nothing overlaps: the plate always starts a grid step under the hero's foot. */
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
      const foot = ct + this.foot(k), free = foot + grid.step;
      // as drawn with a plate and room to spare: the gaps hero → plate and plate → cards are the same
      const even = Math.round(foot + (gy0 - foot - H.offerBar.h) / 2);
      if (plate && t === 0 && even >= free && gy0 - even - H.offerBar.h >= C.cardGap) {
        return { k, compTop: ct, oy: even, gy: gy0, fits: true };
      }
      const oy = free > oy0 ? Math.ceil(free) : oy0;
      const gy = plate ? gy0 + (oy - oy0) + lerp(C.cardGap, Math.max(T.cardGap, grid.step), t) - C.cardGap : Math.max(oy0, free + bob);
      return { k, compTop: ct, oy, gy, fits: gy + gh <= bottom + t * C.bottomExtra };
    };
    const first = place(k0, ct0, 0);
    if (first.fits) return first;
    // the gaps give way, as little as needed
    const gaps = (t: number) => place(k0, lerp(ct0, top, t), t);
    if (gaps(1).fits) return gaps(search(0, 1, (t) => gaps(t).fits, true));
    // then the wheel: down to minK of its width's size, under that only to keep the cards on the screen
    const wheel = (k: number) => place(k, top, 1);
    const kMin = Math.min(k0, C.minK * kw);
    if (wheel(kMin).fits) return wheel(search(kMin, k0, (k) => wheel(k).fits, false));
    const low = search(0, kMin, (k) => wheel(k).fits, false);
    return wheel(wheel(low).fits ? low : kMin);
  }

  /** How far under the hero's top its lowest part reaches at hero scale k: the ticket (its notched corners and its tag, at
   * the hop's most tilted rest), the door with its key plate (shown or not yet), the wheel's rim. */
  private foot(k: number): number {
    const C = H.comp;
    const ticket = (C.badgeY + C.badgeDy) * k + this.badgeK(k) * this.badgeLow();
    const door = C.doorY * k + legibleScale(k, C.doorSize) * doorFoot();
    const rim = C.wheelY * k + RO * HOME_K * k;
    return Math.max(ticket, door, rim);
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
  private badgeLow(): number {
    const B = H.badge;
    const { ends, r } = this.tagEnds();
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
  private tagEnds(): { ends: { x: number; y: number }[]; r: number } {
    const TG = H.badge.tag;
    const r = uiLook.tag.h / 2 - TG.inset, e = Math.max(0, this.tagW / 2 - uiLook.tag.h / 2), tc = Math.cos(TG.turn * D2R), ts = Math.sin(TG.turn * D2R);
    return { ends: [-1, 1].map((sx) => ({ x: TG.x + sx * e * tc, y: TG.y + sx * e * ts })), r };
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
    setN(this.starsNum, num(w.stars));
    setN(this.triesNum, num(w.tries));
    setN(this.hudStars, num(w.stars));
    setN(this.hudTries, num(w.tries));
    const nx = nextSpin();
    // nothing to spin with: the button says «КУПИТЬ» (a dimmed «×0» ticket looked broken), the tag keeps the count
    const none = !w.free && nx === "none";
    this.badgeText.text = none ? tr("win.buy") : tr("wheel.spin");
    const tag = w.free ? tr("home.free") : w.tries > 0 ? tr("home.triesTag", { n: w.tries }) : nx === "stars" ? tr("home.forPrice", { price: w.price }) : tr("home.triesTag", { n: 0 });
    if (this.badgeTagText.text !== tag) {
      this.badgeTagText.text = tag;
      this.layoutTag();
    }
  }

  // ------------------------------------------------------------------ frame
  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    this.bd.update(t);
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
    // the wheel lives in the scrolling page: home place in the page's own space, game place on the screen
    this.wheel.root.position.set(lerp(hp.x, gx, qm) + shX, lerp(hp.y, camY - this.page.y, qm) + shY);
    this.wheel.root.scale.set(lerp(hp.s, camK, qm) * tense);
    // the backdrop's layers move against the wheel: they grow with the camera (the spin's lunge too) and follow the scroll
    // …with a lag: the far layers arrive a moment after the wheel, which gives the move its depth
    const CL = H.camera.lunge, want = CL.parallax.game * q + CL.parallax.spin * clamp01(z);
    const cam = Math.abs(want - this.bdCam) < CL.parallax.still ? want : approach(this.bdCam, want, CL.parallax.lag, dt);
    if (cam !== this.bdCam) this.bd.setCamera((this.bdCam = cam));
    if (this.scroll.y !== this.bdScroll) this.bd.setScroll((this.bdScroll = this.scroll.y));
    this.wheel.update(dt, t);
    // home life
    this.heroHalo.alpha = 1 - H.life2.haloDip * (0.5 - 0.5 * Math.cos((t / H.life2.haloPeriod) * Math.PI * 2));
    this.heroHalo.scale.set((this.heroHalo.texture.width ? this.heroHalo.width / this.heroHalo.texture.width : H.life.haloFallback) * 1);
    if (this.door) {
      this.door.alpha = 1 - q;
      this.door.visible = q < H.life2.doorVisible && !this.door.away;
      if (this.door.visible) this.door.update(t);
    }
    if (this.ui.visible) for (const a of this.homeAnims) a.fn(t);
    if (this.ui.visible) this.more.update(t, -this.page.y, -this.page.y + this.L.height);
    if (this.ui.visible) for (const s of this.sheens) s.tick(now);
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
    this.turbo.place(this.wheel.root.x, this.wheel.root.y + this.page.y, RO * this.wheel.root.scale.x, this.L.width, this.L.height);
    this.turbo.update(S, t, dt, this.L.width, this.L.height);
    this.gameBack.renderable = !this.turbo.plaqueUp;
    // no hint over an open chest, win window, sheet or scene change (owner 2026-12-15: a hand stayed over the chest's summary)
    const covered = this.chestOpen || !!this.win || overlayOpen(["wheelGame"]);
    const waiting = !covered && this.mode === "game" && this.gameUI.alpha > playLook.swipe.fadeIn && !this.busy && !S.spinning && !this.grab.held && z < playLook.swipe.zMax;
    if (covered) {
      this.swipeHint.hold(t);
      this.tapHint.hold();
    }
    this.swipeHint.update(t, waiting);
    // the ruby, the spin button, swells softly while the wheel waits for the player
    this.wheel.hubPulse = waiting ? H.hub.pulse * (0.5 - 0.5 * Math.cos((t / H.hub.period) * Math.PI * 2)) : 0;
    if (!covered) this.tapHint.update(t, S.z);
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

  enter(): void {
    this.stops.push(onFrame(this.frame), this.listenScroll());
    // the win pictures come in the background while the player looks at the home
    preload("win", 3, ["rays_common"]);
    void upload;
    // the parts arrive one by one only when the game opens. Back from the profile or the room the home is already whole:
    // the scenes' own cross-fade shows it (played again, the entrance left it half empty under that fade, its plates
    // and cards still rising: owner 2026-12-16, «странная анимация перехода из профиля на главный экран»)
    if (!this.entered) this.entrance();
    this.entered = true;
    void this.maybeIntro();
    const show = dev("show");
    if (show !== null) gsap.delayedCall(H.timing.showDelay, () => void this.enterGame().then(() => this.showWin(Number(show))));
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
        if (h) void this.resumeDeck(h.prize);
        // the owner edited the wheel since this one was built: on the idle home the page starts over with the new one
        else if (wheelChanged() && this.mode === "home" && !this.busy && !this.chestOpen && !this.win && !this.resuming) reloadOnce();
      });
    };
    document.addEventListener("visibilitychange", back);
    const idle = setInterval(back, 45_000);
    this.stops.push(() => document.removeEventListener("visibilitychange", back), tgOn("activated", back), () => clearInterval(idle));
    // the checks open the last video prize's chest again (memory over several chests in a row)
    probeHook("chestAgain", () => (this.lastDeck && !this.chestOpen ? void this.openDeck(this.lastDeck) : undefined));
    probeHook("homeRects", () => this.rects());
    probeHook("spinShow", () => this.spinShow());
    this.stops.push(() => probeHook("chestAgain", null), () => probeHook("homeRects", null), () => probeHook("spinShow", null));
    back(); // back on the home from the profile or the room
  }

  /** The checks (tests/e2e/discount.spec.ts): where the home's parts are on the screen, as rectangles round what is drawn
   * — the discount plate (null without a discount), the ticket (its notched outline) and its tag (a capsule), the door's
   * frame and its key plate (null before the room is found), the wheel's rim (the square round it), the game cards' frames
   * and the demo's badges on them — and the hero's scale `k`. */
  private rects(): Record<string, { x: number; y: number; w: number; h: number } | Record<string, unknown> | number | null> {
    type P = { x: number; y: number };
    const box = (ps: P[], pad = 0) => {
      const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
      const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
      return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
    };
    const r = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x, y: b.y, w: b.width, h: b.height });
    const d = this.door?.visible ? this.door.bodies() : null;
    const rim = RO * this.wheel.root.scale.x;
    const tag = this.tagEnds(), wt = this.badgeInner.worldTransform;
    // the round ends: circles under the ticket's turn and squash (half extents r·|(a, c)| and r·|(b, d)|)
    const ends = tag.ends.map((p) => this.badgeInner.toGlobal(p));
    const rx = tag.r * Math.hypot(wt.a, wt.c), ry = tag.r * Math.hypot(wt.b, wt.d);
    return {
      plate: this.offer.visible ? { x: this.offer.x, y: this.offer.y + this.page.y, w: this.offer.w, h: H.offerBar.h } : null,
      ticket: box(this.bodyOutline().map((p) => this.badgeInner.toGlobal(p))),
      tag: box(ends.flatMap((p) => [{ x: p.x - rx, y: p.y - ry }, { x: p.x + rx, y: p.y + ry }])),
      door: d && r(d.door),
      keys: d && r(d.keys),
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
    const st = this.turbo.state, sh = this.swipeHint, th = this.tapHint;
    return {
      camSettled: camera.settled, z: this.wheel.S.z, meterVisible: st.visible, meterAlive: !st.spent, asked: this.asked,
      hands: [sh, th].some((h) => h.visible && h.alpha > playLook.swipe.shown),
      wheel: { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y },
    };
  }

  private chestOpen = false;
  private againNext = false;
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
    gsap.to(this.wheel.root, { alpha: 1, duration: H.timing.fade });
    gsap.to(this.gameUI, { alpha: 1, duration: H.timing.fadeShort });
  }

  /** The chest and its deck on the screen itself (not the 390 stage), between the notch and the home bar; a night
   * shade fills the strips outside that band. */
  private lastDeck: Prize | null = null;
  private async openDeck(p: Prize): Promise<void> {
    this.chestOpen = true;
    this.lastDeck = p;
    const known = roomKnown();
    let entered = false;
    let end: ChestEnd | null = null;
    let stopFit: (() => void) | null = null;
    setTeleScene("chest");
    const L = this.L;
    const shade = new Sprite(Texture.WHITE);
    shade.tint = palette.night5;
    shade.width = L.width;
    shade.height = L.height;
    const host = new Container({ label: "chestHost" });
    host.y = L.safe.top;
    this.root.addChild(shade, host);
    gsap.from(shade, { alpha: 0, duration: H.timing.deckShade });
    try {
      // the chest draws with the win pictures too (after a reload they are not loaded yet)
      await Promise.all([acquire("win", "chest", undefined, true), acquire("chest", "chest", undefined, true)]);
      // Back closes the chest (the deck waits on the server and in the stored choices, and opens again later)
      let leave!: () => void;
      const left = new Promise<void>((r) => (leave = r));
      pushOverlay("modal", "deck", () => leave());
      // a newbie's scenario video comes as three closed chests (games/chest/trio.ts; it takes itself down), else the deck's chest
      const size = { w: L.width, h: L.height - L.safe.top - L.safe.bottom }, trio = chestsOf(last(), p);
      // the chest is laid out once, for the window it opened in: a window that changes size later (Telegram's window
      // dragged on a computer, a phone turned) gets it scaled to fit and centred, the shade over all of it
      stopFit = onLayout((l) => {
        shade.width = l.width;
        shade.height = l.height;
        const h = l.height - l.safe.top - l.safe.bottom, k = Math.min(l.width / size.w, h / size.h);
        host.scale.set(k);
        host.position.set((l.width - size.w * k) / 2, l.safe.top + (h - size.h * k) / 2);
      });
      end = trio ? { result: await openTrio(host, trio, size, left), dispose: () => undefined } : await openChest(host, p, size, left, known);
      const r = end.result;
      this.deckRetried = false;
      // «В КОМНАТУ» on the summary: the first time, the first-key scene plays over the chest and carries the player in
      // (old deck-end.js → room/reveal.js); later the blue of the way through the door is born at the key nest and covers
      // the chest, with no door (owner 2026-12-15). Either way the room is taken by the same blue, under it.
      if (r?.room) {
        await acquire("room", "home", undefined, true);
        void ready("room", { portal: true });
        // the first key's scene takes the chest down first; the blue lets the summary stand under it, and takes it down once it covers the screen
        const way = !known && r.from ? await (end.dispose(), firstKey(L.width, L.height, r.from)) : await enterBlue(L, r.from ?? { x: L.width / 2, y: L.height / 2 }, () => end?.dispose());
        try {
          await go("room", { portal: true }, way);
          entered = true;
        } finally {
          way.cancel();
        }
      }
    } finally {
      stopFit?.();
      popOverlay("deck");
      end?.dispose();
      host.destroy({ children: true, context: true });
      shade.destroy();
      release("chest", "chest");
      release("win", "chest");
      this.chestOpen = false;
      if (!entered) setTeleScene(this.mode === "game" ? "wheel" : "home");
    }
  }

  private entered = false;
  private entrance(): void {
    const tl = gsap.timeline();
    const [av, stars, tries] = this.top.children as Container[];
    const E = H.enter;
    tl.from(av.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(av, { rotation: -Math.PI / 2, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(stars, { x: stars.x + E.stars.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.stars.at);
    tl.from(tries, { x: tries.x + E.tries.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.tries.at);
    tl.from(this.tick, { alpha: 0, duration: time.long2, ease: ease.pop }, E.ticker.at);
    tl.from(this.wheelHolder, { alpha: 0, duration: time.xlong2, ease: ease.pop }, E.wheel.at);
    tl.from(this.badge.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.badge.at);
    tl.from(this.offer, { y: this.offer.y + E.offer.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.offer.at);
    this.games.children.forEach((c, i) => tl.from(c, { y: c.y + E.cards.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.cards.at + i * E.cards.step));
    this.more.cards.forEach((c, i) => tl.from(c, { y: c.y + H.more.enter.rise, alpha: 0, duration: time.long2, ease: ease.pop }, H.more.enter.at + i * H.more.enter.step));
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
    this.busy = true;
    this.mode = "game";
    this.scroll.v = 0;
    this.budget = "spin" as never;
    setTeleScene("wheel");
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
    this.budget = "lobby" as never;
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

  private openShop(): void {
    void openShop();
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
  private hubTap(): void {
    if (this.busy && !this.wheel.S.spinning && !this.win && this.mode === "game" && !this.spinCtl) this.spinQueued = true;
    else void this.spin();
  }

  async spin(flick = 0): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    this.busy = true;
    try {
      // the result first (server or demo); nothing moves before it is decided
      this.asked++;
      const r = await askSpin();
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
      if (this.grab.release()) this.grab.settle();
      this.turbo.show(false);
      if (e instanceof ApiError && (e.code === "no_tries" || e.code === "no_stars")) {
        haptic("error");
        // no try left and the stars do not cover a spin → «almost enough» with what is missing (old wheel/wallet.js);
        // the server out of step with the wallet (it says no tries, the wallet still shows one) → the pack shop
        if (e.code === "no_stars" || nextSpin() === "none") void openAlmost(getWallet().price);
        else this.openShop();
      } else if (!(e instanceof ApiError && e.code === "busy")) {
        if (!(e instanceof ApiError)) console.error(e);
        toast(wording(e));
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
    if (this.againNext) {
      this.againNext = false;
      void this.spin();
    }
  }

  /** After a failed spin or chest: the wallet and the last play are read again; a deck still waiting opens. */
  private async afterFail(): Promise<void> {
    if (!(await resync())) return;
    const h = takeHeld();
    if (h) gsap.delayedCall(H.timing.resumeDelay, () => void this.resumeDeck(h.prize));
  }
  /** The chest could not open (its pictures, the deck): the deck still waits on the server and comes back once by
   * itself; after that the return check (back to the page, every 45 s) brings it. */
  private deckRetried = false;
  private deckFailed(e: unknown): void {
    console.error(e);
    toast(wording(e));
    if (this.deckRetried) return;
    this.deckRetried = true;
    void this.afterFail();
  }

  private async landed(index: number, r: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    await land(this.wheel, index, r.prize, this.fx, this.prizeScreen(index));
    await this.showWin(index, r);
  }

  private prizeScreen(i: number): { x: number; y: number } {
    const p = this.wheel.prizePoint(i);
    const root = this.wheel.root;
    return { x: root.x + p.x * root.scale.x, y: root.y + this.page.y + p.y * root.scale.y };
  }

  private async showWin(index: number, r?: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    const prize = r?.prize ?? this.wheel["prizes" as never as keyof WheelView] as never;
    const p = r?.prize ?? getSectors()[index].prize;
    void prize;
    const pp = this.prizeScreen(index);
    const s = this.stageFit;
    const from = { x: (pp.x - s.x) / s.s, y: (pp.y - s.y) / s.s, s: (this.wheel.root.scale.x * this.wheel.g.iconK) / s.s };
    await acquire("win", "wheelGame");
    take(this.wheel, p);
    // the window opens: the «УДАЧИ!» lamp goes; the numbers the win adds are counted first, so the window says the
    // tries after the credit and offers the next spin by what the player has now (a newbie read «+3 ПОПЫТКИ» over
    // «Всего попыток: 0»)
    this.turbo.show(false);
    if (r) applyWin(r);
    const w = getWallet();
    const win = new WinWindow({ prize: p, total: p.kind === "ticket" ? w.tries + (r ? 0 : p.n) : w.stars, againPrice: nextSpin() === "stars" ? w.price : undefined, againCost: nextSpin() === "stars" ? { stars: w.price, balance: w.stars } : undefined }, this.L.width, this.L.height, from, s.s);
    this.win = win;
    // Back closes the window (as its cross does)
    pushOverlay("modal", "win", () => win.close("close"));
    setTeleScene("win");
    this.winLayer.addChild(win.dark, win.root);
    const P = H.prize;
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: P.wheelDim.duration, ease: ease.wave, delay: P.wheelDim.delay });
    this.gameUI.alpha = 0;
    gsap.to(this.under, { v: 0, duration: P.underOut.duration, delay: P.underOut.delay, overwrite: true });
    const act = await win.result;
    popOverlay("win");
    win.dispose();
    this.win = null;
    setTeleScene("wheel");
    giveBack(this.wheel);
    // a video prize opens the chest: the cards are dealt and the player keeps or sells each (sold → keys)
    if (act === "open" && p.kind === "video") await this.openDeck(p).catch((e) => this.deckFailed(e));
    gsap.to(this.wheel.root, { alpha: 1, duration: P.back });
    gsap.to(this.under, { v: 1, duration: P.back, overwrite: true });
    await settleBack(this.wheel.S, this.wheel.g.n);
    gsap.to(this.gameUI, { alpha: 1, duration: H.timing.fadeShort });
    // «ЕЩЁ»: the next spin starts once this one has fully ended (it still holds `busy` here)
    if (act === "again") {
      if (this.busy) this.againNext = true;
      else void this.spin();
    }
  }

  // ------------------------------------------------------------------ the secret room's door
  /** The door stands on the home from the start, locked for a newbie (owner 2026-12-15: two newbies took a door that
   *  came only with the first key for a fault). The «room found» mark is written as before: once there is a key. The
   *  promise is the door's arrival (the tutorial's last step lights it). */
  private maybeDoor(): Promise<void> {
    const w = getWallet();
    if (this.door) {
      this.door.keys = w.keys;
      markFound();
      return Promise.resolve();
    }
    if (this.doorLoading) return this.doorLoad ?? Promise.resolve();
    this.doorLoading = true;
    this.doorLoad = acquire("room", "home", undefined, true).then(() => {
      markFound();
      const d = new HomeDoor(() => void this.openDoor());
      this.door = d;
      // the way in is fetched behind the home's back; it goes to the GPU only at the tap
      fetchAhead("portal", H.timing.portalAhead);
      d.keys = getWallet().keys;
      this.page.addChildAt(d, this.page.getChildIndex(this.heroTap) + 1);
      this.placeDoor();
      gsap.from(d.scale, { x: 0, y: 0, ...H.timing.doorPop });
    });
    return this.doorLoad;
  }
  private doorLoading = false;
  private doorLoad: Promise<void> | null = null;

  // ------------------------------------------------------------------ the first-visit tutorial
  /** Opens the tutorial for a newcomer who has not seen it, once the home's entrance has played. */
  private async maybeIntro(): Promise<void> {
    if (this.introTried) return;
    this.introTried = true;
    if (!(await introWanted().catch(() => false))) return;
    await new Promise<void>((r) => gsap.delayedCall(introLook.openDelay, r));
    // a deck waiting, a game under way or another screen: the tutorial stays out of the way (the flag is not set)
    if (activeScene() !== this || this.mode !== "home" || this.busy || this.win || this.chestOpen || this.resuming || this.intro) return;
    const W = introLook.window;
    this.intro = new Intro({
      parent: this.root,
      wheel: () => this.wheelSpot(W.padWheel, W.pad),
      door: () => this.introDoor(),
      doorSpot: () => (this.door ? [box(this.door.spot(), W.padDoor)] : null),
      closed: () => {
        this.intro = null;
      },
    });
    this.intro.open();
  }

  /** the wheel's rim and its ticket on the screen now (the wheel springs, the ticket hops, the page may be scrolled) */
  private wheelSpot(padRim: number, padTicket: number): Spot {
    const c = this.wheel.root.getGlobalPosition(), a = this.badgeBody.getBounds(), g = this.badgeTag.getBounds();
    const x = Math.min(a.x, g.x), y = Math.min(a.y, g.y), b = { x, y, width: Math.max(a.x + a.width, g.x + g.width) - x, height: Math.max(a.y + a.height, g.y + g.height) - y };
    return [ring(c.x, c.y, RO * this.wheel.root.worldTransform.a, padRim), box({ x: b.x, y: b.y, w: b.width, h: b.height }, padTicket)];
  }

  /** The door the tutorial's last step lights (it stands on the home for everyone; it may still be on its way). It has to
   * be grown before it is lit. */
  private async introDoor(): Promise<boolean> {
    const had = !!this.door;
    await this.maybeDoor();
    if (!this.door) return false;
    if (!had) await new Promise<void>((r) => gsap.delayedCall(H.timing.doorPop.delay + H.timing.doorPop.duration, r));
    return true;
  }

  private placeDoor(): void {
    const d = this.door;
    if (!d) return;
    d.position.set(this.doorAt.x, this.doorAt.y);
    d.baseY = this.doorAt.y;
    d.scale.set(this.doorAt.k);
  }

  private async openDoor(): Promise<void> {
    const d = this.door;
    if (!d || this.busy || this.mode !== "home") return;
    if (getWallet().keys <= 0) {
      d.knock();
      // a newbie's locked door: «НУЖЕН КЛЮЧ» says how a key is got (a video sold in the chest); once the room is
      // known, it shows what it gives, and the way there leads through the game's wheel
      if (!roomKnown()) return void openNoKey();
      if (await openRoomLure()) await this.enterGame();
      return;
    }
    this.busy = true;
    try {
      void ready("room", { portal: true });
      const way = await enterRoom(d, this.L);
      try {
        await go("room", { portal: true }, way);
      } finally {
        // the room failed to build, or the navigation refused: the door goes back to its place, nothing is left hanging
        way.cancel();
      }
    } finally {
      this.busy = false;
    }
  }

  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
  }

  dispose(): void {
    this.leave();
    this.layoutStop?.();
    this.loops.forEach((l) => l.kill());
    this.intro?.dispose();
    this.swipeHint.dispose();
    this.tapHint.dispose();
    this.turbo.dispose();
    this.wheel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}
void app;
void glowTex;
