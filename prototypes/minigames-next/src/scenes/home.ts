// THE HOME and THE WHEEL GAME are one scene with two modes: the wheel on the home screen is the same wheel that flies
// in and spins, so entering the game is a camera move, never a page or a scene load (old shell/game.js openWheel).
//   home: top bar, winners ticker, the hero (halo, wheel, ribbon, ticket), the discount bar, the two game cards.
//   game: burst glow and rays behind the wheel, the wheel at its game place, the КРУТИТЬ dome, the wallet capsules.
import gsap from "gsap";
import { Container, Graphics, RenderLayer, Sprite, Texture } from "pixi.js";
import type { Scene } from "../core/nav";
import { activeScene, back, pushOverlay, popOverlay } from "../core/nav";
import { app, layers } from "../core/app";
import { handOver, Passage } from "../fx/passage";
import { onFrame } from "../core/loop";
import { scrolls } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic, on as tgOn, user } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { acquire, fetchAhead, preload, release, tex, upload } from "../core/assets";
import { enterRoom } from "../fx/portal";
import { ease, grid, hex, palette, rgba, time } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { pedestalLook } from "../design/parts/pedestal";
import { iconOf, prizeOf } from "../design/catalog";
import { edgeFade, halo as haloTex, rays as raysTex, glow as glowTex, sheen as sheenTex, vignette } from "../fx/textures";
import { clamp01, lerp, smooth, D2R } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { Backdrop } from "../ui/pixi/backdrop";
import { capsule, jelly, panel, Sheen } from "../ui/pixi/frames";
import { label, legibleScale, pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { blit } from "../ui/pixi/painter";
import { Ribbon } from "../ui/pixi/ribbon";
import { ValueChip, rowRight } from "../ui/pixi/chip";
import { measure, Sticker } from "../ui/pixi/sticker";
import { shine } from "../ui/pixi/letters";
import { num, t as tr, time as hms } from "../services/i18n";
import { applyWin, chestsOf, getOffer, getSectors, getWallet, last, nextSpin, offerLeft, onReturn, onWallet, resync, spin as askSpin, takeHeld, wheelChanged, type Offer } from "../services/game";
import type { Prize } from "../design/catalog";
import { ApiError, DEMO, dev, wording } from "../services/api";
import { reloadOnce } from "../services/reload";
import { WheelView } from "../games/wheel/view";
import { K0, RO } from "../games/wheel/geometry";
import { Grab, SwipeHint, TapHint } from "../games/wheel/play";
import { backArrow } from "../ui/pixi/back";
import { SpinDome } from "../games/wheel/dome";
import { firstKey } from "../games/chest/firstKey";
import { playLook } from "../design/parts/play";
import { wheelLook } from "../design/parts/wheel";
import { settleBack, type Spin } from "../games/wheel/spin";
import { land, startSpin, giveBack, take, tickFast, wireTurbo } from "../games/wheel/round";
import { TurboFx } from "../games/wheel/turbo";
import { openAlmost, openNoKey, openOffer, openRoomLure, openShop, openTopup } from "../screens/sheets";
import { go, ready } from "../core/nav";
import { Rectangle } from "pixi.js";
import { WinWindow } from "../games/wheel/win";
import { probeHook } from "../core/probe";
import { onCancel } from "../core/pointer";
import { openChest } from "../games/chest/scene";
import { openTrio } from "../games/chest/trio";
import { doorFoot, HomeDoor } from "./room";
import { MoreCards } from "./homeMore";
import { toast } from "../ui/dom/toast";
import { Intro } from "../ui/intro/intro";
import { box, ring, type Spot } from "../ui/intro/lit";
import { introLook } from "../design/parts/intro";
import { introWanted, markIntroDone } from "../services/intro";

type Mode = "home" | "game";

// A game card's picture: cover-cropped, rounded corners and the dark band under the name, baked once per size
// (instead of a mask and a translucent band on top every frame).
const cardCache = new Map<string, ReturnType<typeof atlasPiece>>();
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
  private offer = new Container({ label: "offer" });
  private games = new Container({ label: "games" });
  private hero = new Container({ label: "hero" });
  private heroHalo = new Sprite();
  private ribbon!: Ribbon;
  private badge = new Container({ label: "ticketBadge" });
  private badgeText!: Sticker;
  private heroTap = new Container({ label: "heroTap" });
  // wheel
  private wheel!: WheelView;
  private wheelHolder = new Container({ label: "wheelHolder" });
  // game parts
  private gameUI = new Container({ label: "gameUI" });
  private dome = new SpinDome(() => void this.spin());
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
  private offerTime!: Sticker;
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
  /** the ticker band's width (the capsule's own bounds include its glow) */
  private tickBand: number = H.tickerBar.bandFallback;
  /** the ticker band's distance from the screen's sides */
  private tickX = 0;
  private built = false;
  private L!: Layout;
  private homePlace = { x: 0, y: 0, s: 1 };
  private stageFit = { x: 0, y: 0, s: 1 };
  private busy = false;
  /** the discount the plate shows (null: no plate); its percent and what it is for as the plate was built for them */
  private shown: { pct: number; scope: string | null } | null = null;
  private offerShine: gsap.core.Animation | null = null;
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
    this.more.setStars(DEMO ? null : getWallet().stars);
    this.uiGlow.attach(...this.sheens, ...this.tickLampsOn);
    this.page.addChild(this.hero, this.wheelHolder, this.heroTap, this.badge, this.ui, this.uiGlow);
    // the back arrow stays over the win windows (old .bk over the window's dark): there Back closes the window
    this.root.addChild(this.bd, this.burst, this.page, this.vig, this.gameUI, this.turbo.screen, this.fx, this.front, this.turboTop, this.winLayer, this.backLayer);
    this.turboTop.addChild(this.turbo.meter);
    this.turboTop.eventMode = "none";
    // the turbo's salute: its sun of rays and fireworks behind the wheel; the wheel springs at its hit and when it cools
    this.root.addChildAt(this.turbo.back, this.root.getChildIndex(this.burst) + 1);
    this.root.addChildAt(this.turbo.edges, this.root.getChildIndex(this.gameUI));
    wireTurbo(this.turbo, this.wheel);
    this.wheel.root.addChild(this.swipeHint);
    // the pad under the game UI takes a finger on the wheel (the dome and the wallet sit above it)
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
      if (this.grab.down(e.global.x, e.global.y)) {
        this.wheel.press();
        onCancel(e.pointerId, () => this.grab.cancel());
      } else if (this.grab.over(e.global.x, e.global.y)) this.wheel.press(wheelLook.view.press.light);
    });
    this.grabPad.on("globalpointermove", (e) => this.grab.move(e.global.x, e.global.y));
    this.grabPad.on("pointerup", () => this.grab.up());
    this.grabPad.on("pointerupoutside", () => this.grab.up());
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
      this.more.setStars(DEMO ? null : getWallet().stars);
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
    const chipTone = { size: H.chipNum.size, sw: H.chipNum.sw, depth: 3 };
    this.starsNum = new ValueChip({ h: H.starsChip.h, minW: H.starsChip.w, numL: H.top.stars.numL, tone: chipTone });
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
    this.triesNum = new ValueChip({ h: H.starsChip.h, minW: H.triesChip.w, numL: H.top.tries.numL, trail: H.top.tries.trail, tone: chipTone });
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
  private buildTicker(): void {
    const cap = capsule(H.tickerBar.w, H.tickerBar.h);
    cap.label = "cap";
    const WINS: [string, Parameters<typeof prizeOf>[0]][] = [
      ["Дима", { videos: 3 }], ["Лера", { discount: H.tickerBar.demoDiscount }], ["Макс", { videos: 2 }], ["Аня", { tries: 3 }], ["Ира", { videos: 10 }], ["Олег", { videos: 1 }],
    ];
    let x = 0;
    for (let rep = 0; rep < 2; rep++)
      for (const [who, p] of WINS) {
        const pr = prizeOf(p);
        const e = new Container();
        const ic = pic(iconOf(pr), H.tickerBar.iconPic, 0, 0.5);
        ic.height = H.ticker.iconH;
        ic.scale.x = ic.scale.y;
        const a = label(`${who} —`, "small", "violet1", { shadow: "ink5" });
        const b = label(this.prizeWords(pr), "small", "gold6", { shadow: "ink5" });
        a.x = ic.width + H.tickerBar.nameGap;
        b.x = a.x + a.width + H.tickerBar.prizeGap;
        e.addChild(ic, a, b);
        e.x = x;
        x += b.x + b.width + H.tickerBar.itemGap;
        this.tickRun.addChild(e);
      }
    this.tickW = x / 2;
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
      run.x = H.ticker.runX - ((t / time.turn1) * this.tickW) % this.tickW;
      // the band's mask fades the run into its ends. A piece (icon, name, prize) reaching the screen's edge, past the
      // band and so under the mask's clear end, also fades itself out before it would be drawn off the screen.
      const lo = -this.tickX, hi = w + this.tickX, G = H.tickerBar.fade.guard;
      for (const e of run.children)
        for (const p of e.children) {
          // the piece's real left edge (texts are centred on their x); measured once, the texts never change
          const q = p as Container & { lx?: number };
          q.lx ??= q.getLocalBounds().x * q.scale.x;
          const l = run.x + e.x + p.x + q.lx, r = l + q.width;
          p.alpha = Math.min(smooth(lo, lo + G, l), smooth(hi, hi - G, r));
          p.visible = p.alpha > 0;
        }
      const ph = (tt: number) => 0.5 + 0.5 * Math.cos((tt / H.tickerBar.lampPeriod) * Math.PI * 2);
      lamps[1].alpha = ph(t);
      lamps[3].alpha = ph(t + H.tickerBar.lampPhase);
    } });
    const sh = new Sheen(H.tickerBar.w, H.tickerBar.h, H.sheens.tickerPeriod, H.sheens.tickerDelay, H.sheens.tickerAlpha);
    cap.addChild(sh);
    this.sheens.push(sh);
  }

  private prizeWords(p: ReturnType<typeof prizeOf>): string {
    switch (p.kind) {
      case "video": return tr("prize.videos", { n: p.n });
      case "ticket": return tr("prize.tries", { n: p.n });
      case "discount": return tr("prize.discount", { n: p.n });
      case "stars": return tr("prize.stars", { n: p.n });
      default: return tr("prize.empty");
    }
  }

  // ------------------------------------------------------------------ hero: halo, ribbon, ticket badge
  private buildHero(): void {
    this.heroHalo.texture = haloTex();
    this.heroHalo.anchor.set(0.5);
    this.heroHalo.blendMode = "add";
    this.hero.addChild(this.heroHalo);
    this.ribbon = new Ribbon(tr("home.wheel"), "legend");
    this.hero.addChild(this.ribbon);
    this.loops.push(shine(this.ribbon.title, { ...H.shine.ribbon }));
    // the free-try ticket stuck on the rim
    const body = pic("tk_body", H.badge.bodyW);
    this.badgeBody = body;
    const bandS = new Sprite(sheenTex());
    bandS.anchor.set(0.5);
    bandS.blendMode = "add";
    // the home's main button (owner 2026-12-15): «КРУТИТЬ» big on the ticket, what it costs on a small tag at its corner
    this.badgeText = new Sticker({ text: tr("wheel.spin"), style: "gold", tone: { ...H.badge.word }, fit: H.badge.textFit });
    this.badgeText.y = H.badge.wordY;
    const TG = H.badge.tag;
    this.badgeTagText = new Sticker({ text: tr("home.free"), style: "btnGreen", tone: { size: TG.size, sw: TG.sw, depth: TG.depth } });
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
    this.dome.on("pointerdown", () => this.wheel.press());
  }
  private badgeInner = new Container();
  /** the ticket's picture (the tutorial lights it, not the sheen band around it) */
  private badgeBody!: Sprite;
  private heroK = 1;
  private offerW = 0;
  private badgeTag = new Container({ label: "badgeTag" });
  private badgeTagBg = jelly(H.badge.tag.minW, H.badge.tag.h, "green");
  private badgeTagText!: Sticker;
  /** the tag is as wide as its words */
  private layoutTag(): void {
    const TG = H.badge.tag;
    const w = Math.max(TG.minW, Math.ceil(this.badgeTagText.textWidth) + TG.padX * 2);
    const grew = !!this.L && w !== this.tagW;
    this.tagW = w;
    this.badgeTagBg.resize(w, TG.h);
    this.badgeTagBg.position.set(-w / 2, -TG.h / 2);
    // a wider tag reaches lower on the tilted ticket: the home keeps the plate clear of it
    if (grew && this.mode === "home" && !this.busy) this.layoutAll(this.L);
  }
  private tagW = 0;

  // ------------------------------------------------------------------ offer bar
  private buildOffer(): void {
    const cap = capsule(H.offerBar.w, H.offerBar.h);
    cap.label = "cap";
    const tag = new Container({ label: "tag" });
    const tagBody = pic("pt_tag", H.offerBar.tagSize, 0.5, H.offerBar.tagAnchorY);
    const ringP = pic("pt_ring", H.offerBar.ringSize);
    ringP.position.set(0, -2);
    const pct = pic("pt_pct", H.offerBar.pctSize);
    pct.position.set(0, H.offerBar.pctY);
    tag.addChild(tagBody, ringP, pct);
    // the player's own discount (services/game.ts getOffer): the percent and the clock are set by syncOffer
    const l1 = new Sticker({ text: tr("home.offerTitle", { pct: 0 }), style: "gold", tone: { size: H.offerBar.titleSize, sw: 3, depth: 2 }, anchor: 0, letters: true, hot: true, layer: this.uiGlow });
    // split into letters as the title is, so both lines start at the same ink edge
    const l2 = new Sticker({ text: tr("home.offerSub").toUpperCase(), style: "name", tone: { ...H.offerBar.sub }, anchor: 0, letters: true });
    // the line of what it is for goes on in a second line when one would squeeze it (layoutAll splits it)
    const l2b = new Sticker({ text: " ", style: "name", tone: { ...H.offerBar.sub }, anchor: 0, letters: true });
    l2b.visible = false;
    const OP = H.offerPlate;
    const pill = new Graphics();
    const watch = new Container({ label: "watch" });
    const wc = pic("sw_case", OP.watch.size);
    const wb = pic("sw_btn", H.offerBar.btnSize);
    wb.position.set(0, -H.offer.btnY);
    const wh = pic("sw_hand", 4, 0.5, H.offerBar.handAnchorY);
    wh.position.set(0, 2);
    watch.addChild(wb, wc, wh);
    this.offerTime = new Sticker({ text: hms(0), style: "gold", tone: { ...OP.time } });
    const chev = new Container({ label: "chev" });
    chev.addChild(pic("bt_next", OP.chev.size));
    this.offer.addChild(cap, tag, l1, l2, l2b, pill, this.offerTime, watch, chev);
    this.homeAnims.push({ el: this.offer, fn: (t) => {
      tag.rotation = ((H.offerBar.tagDeg * Math.PI) / 180) * Math.sin((t / H.offerBar.tagPeriod) * Math.PI * 2);
      pct.scale.set((H.offerBar.pctSize / pct.texture.width) * (H.offerBar.pctBase + H.offerBar.pctAmp * Math.sin((t / H.offerBar.pctPeriod) * Math.PI * 2)));
      wh.rotation = (Math.floor((t % 1) * H.offerBar.handSteps) / H.offerBar.handSteps) * Math.PI * 2;
      wb.y = H.offer.btnY + ((t % 1) < H.offerBar.hopFrac ? H.offer.btnHop : 0);
      chev.pivot.x = -OP.chev.nudge * Math.sin((t / OP.chev.period) * Math.PI * 2);
    } });
    const sh = new Sheen(H.offerBar.w, H.offerBar.h, H.sheens.offerPeriod, H.sheens.offerDelay, H.sheens.offerAlpha);
    cap.addChild(sh);
    this.sheens.push(sh);
    pressable(this.offer, () => void openOffer(), { scale: H.offerBar.pressScale });
    (this.offer as Container & { parts?: unknown }).parts = { tag, l1, l2, l2b, watch, chev, pill };
    this.syncOffer();
  }

  /** The plate follows the player's discount (on every reading of the server's data, and when its time runs out): its
   * percent, its clock, the line of what it is for (only for the regular videos, the scope "video"); no discount, no
   * plate, and the home closes up the place it took. */
  private syncOffer(): void {
    const o: Offer | null = getOffer();
    const op = (this.offer as Container & { parts: { l1: Sticker } }).parts;
    const was = this.shown;
    this.shown = o && { pct: o.pct, scope: o.scope };
    this.offer.visible = !!o;
    if (o) {
      this.offerTime.text = hms(offerLeft(o));
      if (o.pct !== was?.pct) {
        op.l1.text = tr("home.offerTitle", { pct: o.pct });
        // the letters' glint runs over the new letters
        this.offerShine?.kill();
        this.offerShine = shine(op.l1, { ...H.shine.offer });
      }
    }
    // the plate came or went, or its words changed: the home lays itself out again (in the game it does so on the way back)
    if (this.L && (!!o !== !!was || o?.pct !== was?.pct || o?.scope !== was?.scope) && this.mode === "home" && !this.busy) this.layoutAll(this.L);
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
      const nm = new Sticker({ text: name, style: "name", tone: { size: GC.nameSize, sw: 2, depth: 2 }, letters: true, hot: true, layer: this.uiGlow });
      nm.alpha = SN.nameAlpha;
      const soon = new Container({ label: "soon" });
      const st = new Sticker({ text: tr("home.soonTag"), style: "gold", tone: { size: SN.size, sw: SN.sw, depth: SN.depth } });
      const sw = Math.max(SN.minW, Math.ceil(st.textWidth) + SN.padX * 2);
      st.position.set(sw / 2, SN.h / 2);
      soon.addChild(capsule(sw, SN.h), st);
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
    // the green dome in the wheel's centre (shared with the room)
    this.gameAnims.push((t) => this.dome.update(t));
    // wallet capsules (top right)
    const mkCap = (art: "tk_body" | "rb_star", w: number) => {
      const n = new ValueChip({ h: H.walletCap.h, minW: H.walletCap.w, numL: H.dome.cap.numL, tone: { size: H.walletCap.numSize, sw: 3, depth: 2 } });
      const ic = pic(art, w);
      ic.position.set(H.dome.cap.icon.x, H.dome.cap.icon.y);
      n.addChild(ic);
      return { c: n, n, ic };
    };
    const a = mkCap("tk_body", H.walletCap.ticketIcon), b = mkCap("rb_star", H.walletCap.starIcon);
    this.hudTries = a.n;
    this.hudStars = b.n;
    // the two chips end where the stars chip of its design width ends: a longer number grows them to the left
    // stars, then tries: the order of the home's top row
    const row = () => rowRight([b.c, a.c], H.dome.cap.gap, H.walletCap.w);
    a.n.onResize = b.n.onResize = row;
    row();
    this.hud.addChild(a.c, b.c);
    this.gameAnims.push((t) => {
      const u = Math.sin((t / H.walletCap.period) * Math.PI * 2);
      a.ic.rotation = ((u * H.walletCap.swingDeg - 0.5) * Math.PI) / 180;
      b.ic.scale.set((H.walletCap.starIcon / b.ic.texture.width) * (H.walletCap.starBase + H.walletCap.starAmp * Math.sin((t / H.walletCap.starPeriod) * Math.PI * 2)));
    });
    // back to home: Telegram's BackButton, plus a small arrow on screen outside Telegram
    this.gameUI.addChild(this.dome, this.hud);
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
    this.tick.visible = !compact && !land;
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
    const plate = !!this.shown;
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
      p.nm.position.set(gw / 2, gh - H.comp.nameLift);
      p.soon.position.set(gw - H.card.inset - p.soon.width - H.gameCard.soon.inset, H.card.inset + H.gameCard.soon.inset);
    });
    const ow = sideW;
    this.offerW = ow;
    // on whole pixels: words drawn half a pixel off are smeared over two (soft on screens of one pixel per point)
    this.offer.position.set(Math.round(sideX), Math.round(oy));
    const op = (this.offer as Container & { parts: { tag: Container; l1: Sticker; l2: Sticker; l2b: Sticker; watch: Container; chev: Container; pill: Graphics } }).parts;
    (this.offer.children[0] as ReturnType<typeof capsule>).resize(ow, H.offerBar.h);
    const OP = H.offerPlate, mid = H.comp.offerMidY, P = OP.pill;
    op.tag.position.set(H.layout.offer.tag.x, H.layout.offer.tag.y);
    // right to left: the arrow button, the clock's pill, the stopwatch over its left end, then the words get the rest
    op.chev.visible = ow >= H.comp.chevMinW;
    op.chev.position.set(ow - OP.chev.inset, mid);
    const pw = ow < H.comp.offerNarrowW ? P.wNarrow : P.w;
    const pr = op.chev.visible ? ow - OP.chev.inset - OP.chev.size / 2 - P.gap : ow - P.edge;
    op.watch.visible = ow >= H.comp.watchMinW;
    const padL = op.watch.visible ? P.padL : P.padBare;
    this.offerTime.setFit(pw - padL - P.padR);
    this.offerTime.x = Math.round(pr - pw + padL + (pw - padL - P.padR) / 2);
    op.watch.x = pr - pw + OP.watch.over;
    const textRoom = (op.watch.visible ? op.watch.x - OP.watch.size / 2 : pr - pw) - OP.textGap - OP.textX;
    op.l1.setFit(textRoom);
    // the line of what it is for, only for the regular videos (owner 2026-12-15: «НА ОДНУ ПОКУПКУ ОБЫЧНЫХ ВИДЕО»): one
    // line while it fits without squeezing under `sub2.squeeze`, else two. The first sits beside the clock, the second
    // below it and as wide as the plate's words go: the split nearest the middle where both fit unsqueezed (letters
    // never under legible.px), else the middle one. Without the line the title stands in the plate's middle.
    const sub = tr("home.offerSub").toUpperCase();
    const has = this.shown?.scope === "video";
    op.l2.text = sub;
    op.l2.setFit(textRoom);
    const cuts = [...sub].map((ch, i) => (ch === " " ? i : -1)).filter((i) => i > 0);
    const two = has && op.l2.squeeze < OP.sub2.squeeze && cuts.length > 0;
    if (two) {
      const S2 = H.offerBar.sub, wide = pr - OP.textGap - OP.textX;
      const fits = (at: number) => measure(sub.slice(0, at), S2.size, S2.track) <= textRoom && measure(sub.slice(at + 1), S2.size, S2.track) <= wide;
      const byMiddle = [...cuts].sort((a, b) => Math.abs(a - sub.length / 2) - Math.abs(b - sub.length / 2));
      const at = byMiddle.find(fits) ?? byMiddle[0];
      op.l2.text = sub.slice(0, at);
      op.l2b.text = sub.slice(at + 1);
      op.l2.setFit(textRoom);
      op.l2b.setFit(wide);
    }
    op.l2.visible = has;
    op.l2b.visible = two;
    // the clock goes up to the title's row when the second line runs under it
    const cy = two ? OP.sub2.clockY : mid;
    op.pill.clear().roundRect(pr - pw, cy - P.h / 2, pw, P.h, P.h / 2).fill({ color: palette[P.fill], alpha: P.alpha }).stroke({ color: palette[P.stroke], width: P.strokeW });
    this.offerTime.y = op.watch.y = cy;
    op.l1.position.set(OP.textX, !has ? mid : two ? OP.sub2.l1Y : OP.l1Y);
    op.l2.position.set(OP.textX, two ? OP.sub2.l2Y : OP.l2Y);
    op.l2b.position.set(OP.textX, OP.sub2.l3Y);
    // below the fold: the two scale cards start under the game cards (as drawn, where the first screen ends: the window
    // less 34 px)
    const appBottom = (land ? bottom : gy + gh) + H.comp.bottomInset;
    const moreW = Math.min(W - 2 * l.margin, H.more.layout.maxW);
    this.more.position.set((W - moreW) / 2, appBottom);
    const sectionH = this.more.layout(moreW);
    this.more.layoutGround(W, this.more.x, sectionH);
    this.scroll.max = Math.max(0, appBottom + sectionH + l.safe.bottom - Hh);
    this.scroll.y = Math.min(this.scroll.y, this.scroll.max);
    // hero between
    this.heroK = k;
    const comp = (px: number, py: number) => ({ x: cx + (px - H.comp.refMidX) * k, y: compTop + py * k });
    const wc = comp(H.comp.wheelX, H.comp.wheelY);
    // measured on the old home at 390×844: its rim spans 355 px (x 17..372) — 0.434 of the wheel units here
    this.homePlace = { x: wc.x, y: wc.y, s: HOME_K * k };
    const hc = comp(H.comp.haloX, H.comp.refH * H.comp.haloY);
    this.heroHalo.position.set(hc.x, hc.y);
    this.heroHalo.width = this.heroHalo.height = H.layout.haloRef * H.layout.haloK * k;
    // the ribbon's cloth starts 14 px below its own origin (room for the waves)
    // letters never under legible.px on the screen: on small heroes the ribbon and the ticket grow past their share
    const rk = legibleScale(H.comp.ribbonK * k, this.ribbon.title.style.size);
    this.ribbon.position.set(cx - (H.comp.ribbonW * rk) / 2, comp(0, -10).y - H.comp.ribbonDrop * rk);
    this.ribbon.scale.set(rk);
    const dp = comp(H.comp.doorX, H.comp.doorY);
    this.doorAt = { x: dp.x, y: dp.y, k: legibleScale(k, H.comp.doorSize) };
    this.placeDoor();
    const bp = comp(H.comp.badgeX + H.comp.badgeDx, H.comp.badgeY + H.comp.badgeDy);
    this.badge.position.set(bp.x, bp.y);
    this.badge.scale.set(this.badgeK(k));
    this.heroTap.hitArea = { contains: (x: number, yy: number) => x >= cx - hw / 2 && x <= cx + hw / 2 && yy >= heroTop && yy <= heroBot };
    // backdrop focused on the wheel
    this.bd.resize(W, Hh, cx, wc.y - H.comp.bdLift);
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
    this.hud.position.set(W - l.margin - H.comp.hudInset, l.safe.top + 10);
    this.grabPad.hitArea = new Rectangle(0, 0, W, Hh);
    const BK = playLook.back;
    this.gameBack.position.set(l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, l.safe.top + BK.top + BK.edge);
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

  /** The first screen under the ticker (portrait): the hero (ribbon, wheel, the ticket and the door at its foot), the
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
    const ct0 = top + (hh - C.refH * k0) * C.topShare;
    // the stack under a hero of scale k at compTop, with the gaps t of the way to their least (0: as drawn)
    const place = (k: number, ct: number, t: number) => {
      // pushed down, the plate stands on whole pixels (it is drawn rounded anyway); as drawn, everything stays put
      const free = ct + this.foot(k) + grid.step;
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
    const r = TG.h / 2 - TG.inset, e = Math.max(0, this.tagW / 2 - TG.h / 2), tc = Math.cos(TG.turn * D2R), ts = Math.sin(TG.turn * D2R);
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
    const tag = w.free ? tr("home.free") : w.tries > 0 ? tr("home.triesBadge", { n: w.tries }) : nx === "stars" ? tr("home.forPrice", { price: w.price }) : tr("home.triesBadge", { n: 0 });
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
    const q = this.q.k;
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
    this.wheel.root.position.set(lerp(hp.x, gx, q) + shX, lerp(hp.y, camY - this.page.y, q) + shY);
    this.wheel.root.scale.set(lerp(hp.s, camK, q) * tense);
    this.wheel.update(dt, t);
    // home life
    this.heroHalo.alpha = 1 - H.life2.haloDip * (0.5 - 0.5 * Math.cos((t / H.life2.haloPeriod) * Math.PI * 2));
    this.heroHalo.scale.set((this.heroHalo.texture.width ? this.heroHalo.width / this.heroHalo.texture.width : H.life.haloFallback) * 1);
    this.ribbon.update(t);
    if (this.door) {
      this.door.alpha = 1 - q;
      this.door.visible = q < H.life2.doorVisible && !this.door.away;
      if (this.door.visible) this.door.update(t);
    }
    this.ribbon.rotation = ((H.life2.ribbonDeg * Math.PI) / 180) * Math.sin((t / 4) * Math.PI * 2);
    if (this.ui.visible) for (const a of this.homeAnims) a.fn(t);
    if (this.ui.visible) this.more.update(t, -this.page.y, -this.page.y + this.L.height);
    if (this.ui.visible) for (const s of this.sheens) s.tick(now);
    // game life
    // under an open win window the dark cover hides these anyway: switching them off keeps the full-screen layers in budget
    this.burst.alpha = q * this.under.v;
    this.burst.visible = this.burst.alpha > H.life2.minAlpha;
    this.bd.rays.alpha = H.life.raysAlpha * this.under.v;
    this.bd.rays.visible = this.under.v > H.life2.minAlpha;
    this.burst.y = this.stageFit.y + (H.comp.burstY + (1 - clamp01(z)) * H.comp.burstDrop) * gs;
    this.burstRays[0].rotation = (t / H.life2.rays1S) * Math.PI * 2;
    this.burstRays[1].rotation = H.life.ray2Phase - (t / H.life2.rays2S) * Math.PI * 2;
    this.vig.alpha = S.tense * H.life2.vigTense;
    if (this.gameUI.visible) for (const f of this.gameAnims) f(t);
    this.turboTop.visible = this.gameUI.visible;
    this.turboTop.alpha = this.gameUI.alpha;
    this.backLayer.visible = this.gameUI.visible && !this.chestOpen;
    this.backLayer.alpha = this.win ? 1 : this.gameUI.alpha;
    this.dome.position.set(this.wheel.root.x, this.wheel.root.y + this.page.y);
    // its word never under legible.px: on a short window the dome grows past the stage's scale
    this.dome.scale.set(legibleScale(gs, this.dome.word.style.size) * (1 - smooth(0, H.life2.domeFade, z)) * this.wheel.hubSpring);
    this.dome.visible = z < H.life2.domeHideAt;
    this.turbo.place(this.wheel.root.x, this.wheel.root.y + this.page.y, RO * this.wheel.root.scale.x, this.L.width, this.L.height);
    this.turbo.update(S, t, dt, this.L.width, this.L.height);
    this.gameBack.renderable = !this.turbo.plaqueUp;
    const waiting = this.mode === "game" && this.gameUI.alpha > playLook.swipe.fadeIn && !this.busy && !S.spinning && !this.win && !this.chestOpen && !this.grab.held && z < playLook.swipe.zMax;
    this.swipeHint.update(t, waiting);
    this.tapHint.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
    // once a second: the offer clock
    const sec = Math.floor(t);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      if (this.ui.visible && this.shown) {
        const o = getOffer();
        if (o) this.offerTime.text = hms(offerLeft(o));
        else this.syncOffer();
      }
    }
  };

  enter(): void {
    this.stops.push(onFrame(this.frame), this.listenScroll());
    // the win pictures come in the background while the player looks at the home
    preload("win", 3, ["rays_common"]);
    void upload;
    this.entrance();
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
    this.stops.push(() => probeHook("chestAgain", null), () => probeHook("homeRects", null));
    back(); // back on the home from the profile or the room
  }

  /** The checks (tests/e2e/discount.spec.ts): where the home's parts are on the screen, as rectangles round what is drawn
   * — the discount plate (null without a discount), the ticket (its notched outline) and its tag (a capsule), the door's
   * frame and its key plate (null before the room is found), the wheel's rim (the square round it), the game cards' frames
   * and the demo's badges on them — and the hero's scale `k`. */
  private rects(): Record<string, { x: number; y: number; w: number; h: number } | number | null> {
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
      plate: this.offer.visible ? { x: this.offer.x, y: this.offer.y + this.page.y, w: this.offerW, h: H.offerBar.h } : null,
      ticket: box(this.bodyOutline().map((p) => this.badgeInner.toGlobal(p))),
      tag: box(ends.flatMap((p) => [{ x: p.x - rx, y: p.y - ry }, { x: p.x + rx, y: p.y + ry }])),
      door: d && r(d.door),
      keys: d && r(d.keys),
      wheel: { x: this.wheel.root.x - rim, y: this.wheel.root.y + this.page.y - rim, w: rim * 2, h: rim * 2 },
      cards: box(this.games.children.flatMap((c) => {
        const b = (c as Container & { p: { fr: Container } }).p.fr.getBounds();
        return [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }];
      })),
      k: this.heroK,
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
      // a newbie's scenario video comes as three closed chests (games/chest/trio.ts), else the deck's chest
      const size = { w: L.width, h: L.height - L.safe.top - L.safe.bottom }, trio = chestsOf(last(), p);
      const r = trio ? await openTrio(host, trio, size, left) : await openChest(host, p, size, left, known);
      this.deckRetried = false;
      // «В КОМНАТУ» on the summary: the first time, the first-key scene plays over the chest and carries the player in
      // (old deck-end.js → room/reveal.js); later the room opens once the chest is gone
      if (r?.room && !known && r.from) {
        await acquire("room", "home", undefined, true);
        // resolves when the passage of light covers the screen: the chest goes away under it, the room swaps in
        await firstKey(L.width, L.height, r.from);
      }
      // later times: the same passage of light grows over the chest until it is everything (as through the door), the
      // chest goes under it and the room takes it over (owner 2026-12-14: no flash of the wheel in between)
      else if (r?.room) {
        await acquire("room", "home", undefined, true);
        const passage = new Passage(L.width, L.height, false);
        layers.flight.addChild(passage);
        await passage.enter();
        handOver(passage, L.width, L.height);
      }
      if (r?.room) queueMicrotask(() => void go("room"));
    } finally {
      popOverlay("deck");
      host.destroy({ children: true, context: true });
      shade.destroy();
      release("chest", "chest");
      release("win", "chest");
      this.chestOpen = false;
      setTeleScene(this.mode === "game" ? "wheel" : "home");
    }
  }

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
    tl.from(this.ribbon, { alpha: 0, duration: time.long3, ease: ease.pop }, E.ribbon.at);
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
    tl.to(this.q, { k: 1, duration: time.xlong3, ease: ease.outStrong }, G.camIn.at);
    tl.to(S, { theta: S.theta + Math.PI * 2, duration: time.loop1, ease: ease.outStrong }, G.spin.at);
    if (this.wheel.stand) tl.to(this.wheel.stand.ped, { v: 1, ...P_ST.rise }, P_ST.riseAt);
    tl.to(this.badge, { alpha: 0, duration: time.long1, ease: ease.windup }, 0);
    tl.to(this.badge, { rotation: G.badgeTurn, duration: time.long1, ease: ease.windup }, 0);
    tl.to(this.ribbon, { y: this.ribbon.y - G.ribbonLift, alpha: 0, duration: time.long1, ease: ease.windup }, G.ribbonAt);
    tl.to(this.heroHalo, { alpha: 0, duration: time.long1 }, 0);
    tl.to(this.top, { y: this.top.y - G.topLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.topAt);
    tl.to(this.tick, { y: this.tick.y - G.tickLift, alpha: 0, duration: time.medium3, ease: ease.in }, G.tickAt);
    tl.to(this.offer, { y: this.offer.y + G.offerDrop, alpha: 0, duration: time.long1, ease: ease.windup }, G.offerAt);
    this.games.children.forEach((c, i) => {
      tl.to(c, { y: c.y + G.cards.drop, rotation: i ? G.cards.turn : -G.cards.turn, alpha: 0, duration: time.long1, ease: ease.windup }, G.cards.at + i * G.cards.step);
    });
    tl.call(() => {
      const p = { x: this.wheel.root.x, y: this.wheel.root.y + this.page.y };
      for (let i = 0; i < G.sparks.count; i++) sparks(this.fx, p.x + Math.cos(i * G.sparks.step) * G.sparks.reach, p.y + Math.sin(i * G.sparks.step) * G.sparks.reach, 2, 1);
    }, [], G.sparks.at);
    this.gameUI.visible = true;
    tl.to(this.gameUI, { alpha: 1, duration: time.long1 }, G.uiAt);
    tl.fromTo(this.dome.scale, { x: G.domeFrom, y: G.domeFrom }, { x: G.domeTo, y: G.domeTo, duration: time.xlong1, ease: ease.pop }, G.domeAt);
    await tl;
    this.ui.visible = false;
    this.busy = false;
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
    tl.to(this.q, { k: 0, duration: time.xlong3, ease: ease.outStrong }, B.camOutAt);
    if (this.wheel.stand) tl.to(this.wheel.stand.ped, { v: 0, ...P_ST.fall }, P_ST.fallAt);
    tl.to(this.badge, { alpha: 1, rotation: 0, duration: time.long2, ease: ease.pop }, B.badgeAt);
    tl.to(this.heroHalo, { alpha: 1, duration: time.long2 }, B.haloAt);
    const L = this.L;
    tl.call(() => this.layoutAll(L), [], 0);
    for (const c of [this.ribbon, this.top, this.tick, this.offer, ...this.games.children] as Container[]) {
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
  async spin(flick = 0): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    this.busy = true;
    try {
      // the result first (server or demo); nothing moves before it is decided
      const r = await askSpin();
      // whoever has spun does not need the tutorial
      markIntroDone();
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.grab.release() || flick;
      setTeleScene("spin");
      gsap.to(this.hud, { alpha: 0, ...playLook.hud });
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
      gsap.to(this.hud, { alpha: 1, ...playLook.hud });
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
      await go("room", { portal: true }, await enterRoom(d, this.L.width, this.L.height));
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
    this.offerShine?.kill();
    this.dome.dispose();
    this.swipeHint.dispose();
    this.tapHint.dispose();
    this.turbo.dispose();
    this.wheel.dispose();
    this.root.destroy({ children: true, context: true });
  }
}
void app;
void glowTex;
