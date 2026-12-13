// THE HOME and THE WHEEL GAME are one scene with two modes: the wheel on the home screen is the same wheel that flies
// in and spins, so entering the game is a camera move, never a page or a scene load (old shell/game.js openWheel).
//   home: top bar, winners ticker, the hero (halo, wheel, ribbon, ticket), the discount bar, the two game cards.
//   game: burst glow and rays behind the wheel, the wheel at its game place, the КРУТИТЬ dome, the wallet capsules.
import gsap from "gsap";
import { Container, Graphics, RenderLayer, Sprite, Texture } from "pixi.js";
import type { Scene } from "../core/nav";
import { pushOverlay, popOverlay } from "../core/nav";
import { app } from "../core/app";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic, on as tgOn, user } from "../core/telegram";
import { setScene as setTeleScene } from "../core/telemetry";
import { acquire, preload, release, tex, upload } from "../core/assets";
import { ease, hex, palette, rgba, time } from "../design/tokens";
import { homeLook as H } from "../design/parts/home";
import { iconOf, prizeOf } from "../design/catalog";
import { halo as haloTex, rays as raysTex, glow as glowTex, sheen as sheenTex, vignette } from "../fx/textures";
import { clamp01, lerp, smooth } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { Backdrop } from "../ui/pixi/backdrop";
import { capsule, jelly, panel, Sheen } from "../ui/pixi/frames";
import { label, pic, pressable, type Label } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { blit } from "../ui/pixi/painter";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";
import { shine } from "../ui/pixi/letters";
import { num, t as tr, time as hms } from "../services/i18n";
import { applyWin, getSectors, getWallet, nextSpin, onReturn, onWallet, spin as askSpin, takeHeld } from "../services/game";
import type { Prize } from "../design/catalog";
import { ApiError, dev } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { K0 } from "../games/wheel/geometry";
import { runSpin, settleBack, type Spin } from "../games/wheel/spin";
import { TurboFx } from "../games/wheel/turbo";
import { openAlmost, openNoKey, openOffer, openShop, openTopup } from "../screens/sheets";
import { go } from "../core/nav";
import { Rectangle } from "pixi.js";
import { WinWindow } from "../games/wheel/win";
import { openChest } from "../games/chest/scene";
import { HomeDoor } from "./room";
import { toast } from "../ui/dom/toast";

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
    c.roundRect(0, 0, w, h, 12);
    c.clip();
    const src = tex(art);
    const s = Math.max((w + 16) / src.width, (h + 16) / src.height);
    const pw = src.width * s, phh = src.height * s;
    blit(c, art, w / 2 - pw / 2, (h + 16) * 0.3 - 8 - phh * 0.3, pw, phh);
    const g = c.createLinearGradient(0, h - 52, 0, h);
    g.addColorStop(0, rgba("ink5", 0));
    g.addColorStop(0.35, rgba("ink5", 0.6));
    g.addColorStop(1, rgba("ink5", 0.75));
    c.fillStyle = g;
    c.fillRect(0, h - 52, w, 52);
  });
  cardCache.set(key, t);
  return t;
}
const HOME_K = 0.39;

export function homeScene(): Scene {
  return new Home();
}

class Home implements Scene {
  id = "home";
  budget = "lobby" as const;
  root = new Container({ label: "home" });
  private bd = new Backdrop();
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
  private dome = new Container({ label: "dome" });
  private domeWord!: Sticker;
  private hud = new Container({ label: "hud" });
  private hudTries!: Sticker;
  private hudStars!: Sticker;
  private fx = new Emitter(true);
  private front = new Emitter(false);
  private turbo = new TurboFx();
  private spinCtl: Spin | null = null;
  private stage = new Container({ label: "stage390" });
  private winLayer = new Container({ label: "winLayer" });
  private win: WinWindow | null = null;
  // numbers
  private starsNum!: Sticker;
  private triesNum!: Sticker;
  private burnText!: Label;
  private offerTime!: Sticker;
  private mode: Mode = "home";
  private q = { k: 0 }; // 0 home … 1 game placement
  private stops: (() => void)[] = [];
  private loops: gsap.core.Animation[] = [];
  private homeAnims: { el: Container; fn: (t: number) => void }[] = [];
  private gameAnims: ((t: number) => void)[] = [];
  private sheens: Sheen[] = [];
  private tickRun = new Container({ label: "tickRun" });
  private tickW = 0;
  /** the ticker band's width (the capsule's own bounds include its glow) */
  private tickBand = 300;
  private built = false;
  private L!: Layout;
  private homePlace = { x: 0, y: 0, s: 1 };
  private stageFit = { x: 0, y: 0, s: 1 };
  private busy = false;
  private offerLeft = 86381;
  private burnLeft = 71 * 3600 + 59 * 60 + 53;
  private lastSec = 0;
  /** the secret room's door: only once the room is found (a key, or ?secret) */
  private door: HomeDoor | null = null;
  private doorAt = { x: 0, y: 0, k: 1 };
  private layoutStop: (() => void) | null = null;

  async prepare(): Promise<void> {
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    const sectors = getSectors();
    this.wheel = new WheelView(sectors.map((s) => s.prize), { onTick: (sp) => sp > 0.15 && haptic("tick") });
    this.wheelHolder.addChild(this.wheel.root);
    // turbo's hot light rides on the glass, under the rim
    this.wheel.root.addChildAt(this.turbo.streaks, 1);
    // game background: glow + two ray fans, under the wheel
    this.burstGlow.texture = haloTex();
    this.burstGlow.anchor.set(0.5);
    this.burstGlow.blendMode = "add";
    for (const [k, a] of [["g1", 0.55], ["g2", 0.3]] as const) {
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
    this.ui.addChild(this.tick, this.offer, this.games, this.top);
    this.uiGlow.attach(...this.sheens, ...this.tickLampsOn);
    this.root.addChild(this.bd, this.burst, this.hero, this.wheelHolder, this.heroTap, this.badge, this.ui, this.uiGlow, this.vig, this.gameUI, this.turbo.screen, this.fx, this.front, this.winLayer);
    this.gameUI.addChild(this.turbo.meter);
    // during cruise a tap anywhere drives the wheel (the result is already decided; taps only change the show)
    this.root.on("pointerdown", (e) => {
      const sp = this.spinCtl;
      if (!sp || !sp.tap()) return;
      this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
    });
    this.layoutStop = onLayout((l) => this.layoutAll(l));
    this.layoutAll(layout());
    onWallet(() => {
      this.syncNumbers(true);
      this.maybeDoor();
    });
    this.maybeDoor();
    this.syncNumbers(false);
  }

  // ------------------------------------------------------------------ top bar
  private buildTop(): void {
    // avatar: turning gold ring, photo (or silhouette), star badge
    const av = new Container({ label: "avatar" });
    const ringG = new Graphics();
    const ringS = new Container();
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2;
      const c = [palette.gold1, palette.gold9, palette.gold5, palette.orange5][i % 4];
      ringG.moveTo(0, 0).arc(0, 0, 20, a0, a1 + 0.02).lineTo(0, 0).fill(c);
    }
    ringS.addChild(ringG);
    // the photo place: a silhouette baked once (a mask would cost three extra draw calls every frame)
    const ph = new Sprite(atlasPiece(34, 34, (c) => {
      c.beginPath();
      c.arc(17, 17, 17, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = hex("violet9");
      c.fillRect(0, 0, 34, 34);
      c.fillStyle = hex("violet2");
      c.beginPath();
      c.arc(17, 14, 6.5, 0, Math.PI * 2);
      c.ellipse(17, 28, 11, 7, 0, 0, Math.PI * 2);
      c.fill();
    }));
    ph.anchor.set(0.5);
    const star = pic("rb_star", 18);
    star.position.set(H.top.avStar.x, H.top.avStar.y);
    av.addChild(ringS, ph, star);
    this.homeAnims.push({ el: av, fn: (t) => {
      ringS.rotation = (t / 6) * Math.PI * 2;
      const u = Math.sin((t / 3.6) * Math.PI * 2);
      star.rotation = (u * 9 * Math.PI) / 180;
      star.scale.set((18 / star.texture.width) * (1.02 + 0.06 * u));
    } });
    const name = user()?.first_name;
    if (name) av.accessibleTitle = name;
    pressable(av, () => void go("profile"), { hit: { ...H.top.avHit } });
    av.label = "avatar";
    // title
    const title = new Sticker({ text: tr("home.title"), style: "gold", tone: { size: 24, sw: 4, depth: 3 }, letters: true, hot: true, layer: this.uiGlow, anchor: 0 });
    title.label = "title";
    this.loops.push(shine(title, { ...H.shine.title }));
    // stars chip
    const stars = new Container({ label: "starsChip" });
    const sCap = capsule(96, 48);
    const sStar = pic("rb_star", 34);
    this.starsNum = new Sticker({ text: "0", style: "gold", tone: { size: 19, sw: 3.5, depth: 3 } });
    const burn = new Container({ label: "burn" });
    this.burnText = label("00:00:00", "small", "gold3", { family: "display", size: 12 });
    const bw = this.burnText.width + 30;
    const bg = new Graphics().roundRect(-bw / 2, -10, bw, 20, 10).fill(palette.red8).stroke({ color: palette.gold6, width: H.top.burnStroke });
    const flame = pic("sw_flame", 11);
    flame.anchor.set(0.5, 1);
    flame.position.set(-bw / 2 + 11, 6);
    this.burnText.x = -bw / 2 + 20;
    burn.addChild(bg, flame, this.burnText);
    burn.pivot.set(0, -10);
    stars.addChild(sCap, sStar, this.starsNum, burn);
    sStar.position.set(H.top.stars.star.x, H.top.stars.star.y);
    this.starsNum.position.set(H.top.stars.num.x, H.top.stars.num.y);
    burn.position.set(H.top.stars.burn.x, 48 + H.top.stars.burn.dropY);
    this.homeAnims.push({ el: stars, fn: (t) => {
      const u = Math.sin((t / 2.6) * Math.PI * 2);
      sStar.rotation = (u * 7 * Math.PI) / 180;
      sStar.scale.set((34 / sStar.texture.width) * (1.05 + 0.05 * u));
      burn.rotation = ((3 * Math.PI) / 180) * Math.sin((t / 3.2) * Math.PI * 2);
      const f = Math.sin(t * Math.PI * 2);
      flame.scale.set((11 / flame.texture.width) * (0.99 + 0.07 * f), (11 / flame.texture.width) * (1 - 0.06 * f));
    } });
    pressable(stars, () => void openTopup(), { hit: { ...H.top.stars.hit } });
    // tries chip
    const tries = new Container({ label: "triesChip" });
    const tCap = capsule(124, 48);
    const ticket = new Container();
    const tk = pic("tk_body", 44);
    const tkStar = pic("fx_star", 15);
    tkStar.position.set(H.top.tries.tkStar.x, H.top.tries.tkStar.y);
    ticket.addChild(tk, tkStar);
    ticket.position.set(H.top.tries.ticket.x, H.top.tries.ticket.y);
    this.triesNum = new Sticker({ text: "0", style: "gold", tone: { size: 19, sw: 3.5, depth: 3 } });
    this.triesNum.position.set(H.top.tries.num.x, H.top.tries.num.y);
    const plus = new Container({ label: "plus" });
    const pg = pic("rd_green", 38);
    const px = pic("tk_cross", 20);
    plus.addChild(pg, px);
    plus.position.set(H.top.tries.plus.x, H.top.tries.plus.y);
    tries.addChild(tCap, ticket, this.triesNum, plus);
    this.homeAnims.push({ el: tries, fn: (t) => {
      const u = Math.sin((t / 2.8) * Math.PI * 2);
      ticket.y = H.top.tries.ticketY + u;
      ticket.rotation = ((-3 - 3 * u) * Math.PI) / 180;
      const s2 = 0.95 + 0.175 * (0.5 + 0.5 * Math.sin((t / 2.8) * Math.PI * 2));
      tkStar.scale.set((15 / tkStar.texture.width) * s2);
      tkStar.rotation = Math.sin((t / 2.8) * Math.PI * 2) * 0.17;
      pg.scale.set((38 / pg.texture.width) * (1.04 + 0.04 * Math.sin((t / 2.2) * Math.PI * 2)));
      const k = (t % 5) / 5;
      px.rotation = Math.PI / 4 + (k < 0.7 ? 0 : (Math.PI / 2) * gsap.parseEase("back.inOut(1.4)")((k - 0.7) / 0.3));
    } });
    pressable(tries, () => this.openShop(), { hit: { ...H.top.tries.hit } });
    this.top.addChild(av, title, stars, tries);
    for (const c of [sCap, tCap]) {
      const sh = new Sheen(c.width, 48, 6.4, 2.2, 0.35);
      c.addChild(sh);
      this.sheens.push(sh);
    }
  }

  // ------------------------------------------------------------------ winners ticker
  private buildTicker(): void {
    const cap = capsule(358, 36);
    cap.label = "cap";
    const WINS: [string, Parameters<typeof prizeOf>[0]][] = [
      ["Дима", { videos: 3 }], ["Лера", { discount: 50 }], ["Макс", { videos: 2 }], ["Аня", { tries: 3 }], ["Ира", { videos: 10 }], ["Олег", { videos: 1 }],
    ];
    let x = 0;
    for (let rep = 0; rep < 2; rep++)
      for (const [who, p] of WINS) {
        const pr = prizeOf(p);
        const e = new Container();
        const ic = pic(iconOf(pr), 26, 0, 0.5);
        ic.height = H.ticker.iconH;
        ic.scale.x = ic.scale.y;
        const a = label(`${who} —`, "small", "violet1", { shadow: "ink5" });
        const b = label(this.prizeWords(pr), "small", "gold6", { shadow: "ink5" });
        a.x = ic.width + 6;
        b.x = a.x + a.width + 5;
        e.addChild(ic, a, b);
        e.x = x;
        x += b.x + b.width + 26;
        this.tickRun.addChild(e);
      }
    this.tickW = x / 2;
    const lamps: Sprite[] = [];
    for (const side of [0, 1]) {
      const off = pic("bulb_off", 18);
      const on = pic("bulb_on", 18);
      on.blendMode = "add";
      off.label = on.label = side ? "lampR" : "lampL";
      lamps.push(off, on);
    }
    this.tick.addChild(cap, this.tickRun, ...lamps);
    this.tickLampsOn = [lamps[1], lamps[3]];
    this.homeAnims.push({ el: this.tick, fn: (t) => {
      const w = this.tickBand;
      const run = this.tickRun;
      run.x = H.ticker.runX - ((t / time.turn1) * this.tickW) % this.tickW;
      // no mask: each piece (icon, name, prize) fades out before it leaves the band between the end lamps
      for (const e of run.children)
        for (const p of e.children) {
          // the piece's real left edge (texts are centred on their x); measured once, the texts never change
          const q = p as Container & { lx?: number };
          q.lx ??= q.getLocalBounds().x * q.scale.x;
          const l = run.x + e.x + p.x + q.lx, r = l + q.width;
          const room = Math.min(l - 20, w - 20 - r);
          p.alpha = room <= -8 ? 0 : smooth(-8, 18, room);
          p.visible = p.alpha > 0.01;
        }
      const ph = (tt: number) => 0.5 + 0.5 * Math.cos((tt / 1.6) * Math.PI * 2);
      lamps[1].alpha = ph(t);
      lamps[3].alpha = ph(t + 0.7);
    } });
    const sh = new Sheen(358, 36, 7.8, 0.4, 0.3);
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
    const body = pic("tk_body", 136);
    const bandS = new Sprite(sheenTex());
    bandS.anchor.set(0.5);
    bandS.blendMode = "add";
    this.badgeText = new Sticker({ text: tr("home.free"), style: "gold", tone: { size: 13, sw: 3, depth: 2 }, fit: 84 });
    const star = pic("tk_star", 34);
    star.position.set(H.hero.badgeStar.x, H.hero.badgeStar.y);
    this.homeAnims.push({ el: this.badge, fn: (t) => {
      // hop once per 3.6 s
      const k = (t % 3.6) / 3.6;
      let rot = -9, ty = 0, sx = 1, sy = 1;
      if (k < 0.3) rot = lerp(-9, -7, k / 0.3);
      else if (k < 0.6) rot = lerp(-7, -9, (k - 0.3) / 0.3);
      else if (k < 0.66) [sx, sy, ty] = [lerp(1, 1.05, (k - 0.6) / 0.06), lerp(1, 0.93, (k - 0.6) / 0.06), lerp(0, 2, (k - 0.6) / 0.06)];
      else if (k < 0.75) [sx, sy, ty, rot] = [lerp(1.05, 0.98, (k - 0.66) / 0.09), lerp(0.93, 1.04, (k - 0.66) / 0.09), lerp(2, -8, (k - 0.66) / 0.09), lerp(-9, -6, (k - 0.66) / 0.09)];
      else if (k < 0.85) [sx, sy, ty, rot] = [lerp(0.98, 1.03, (k - 0.75) / 0.1), lerp(1.04, 0.97, (k - 0.75) / 0.1), lerp(-8, 0, (k - 0.75) / 0.1), lerp(-6, -9, (k - 0.75) / 0.1)];
      else if (k < 0.92) [sx, sy] = [lerp(1.03, 1, (k - 0.85) / 0.07), lerp(0.97, 1, (k - 0.85) / 0.07)];
      body.parent!.rotation = 0;
      body.rotation = this.badgeText.rotation = 0;
      this.badgeInner.rotation = (rot * Math.PI) / 180;
      this.badgeInner.scale.set(sx, sy);
      this.badgeInner.y = ty;
      const pr = k < 0.3 ? lerp(-8, 6, k / 0.3) : k < 0.6 ? lerp(6, -8, (k - 0.3) / 0.3) : k < 0.75 ? lerp(-8, 36, (k - 0.6) / 0.15) : k < 0.86 ? lerp(36, -12, (k - 0.75) / 0.11) : lerp(-12, -8, (k - 0.86) / 0.14);
      star.rotation = (pr * Math.PI) / 180;
      const u = ((t % 3.6) / 3.6);
      bandS.visible = u > 0.62 && u < 0.9;
      bandS.x = lerp(-90, 90, (u - 0.62) / 0.28);
      bandS.width = H.hero.band.w;
      bandS.height = H.hero.band.h;
      bandS.alpha = H.hero.band.alpha;
    } });
    const inner = new Container();
    inner.addChild(body, bandS, this.badgeText, star);
    inner.pivot.set(136 * (0.3 - 0.5), 83 * (0.6 - 0.5));
    inner.position.copyFrom(inner.pivot);
    this.badgeInner = inner;
    this.badge.addChild(inner);
    pressable(this.heroTap, () => this.enterGame());
  }
  private badgeInner = new Container();

  // ------------------------------------------------------------------ offer bar
  private buildOffer(): void {
    const cap = capsule(358, 60);
    cap.label = "cap";
    const tag = new Container({ label: "tag" });
    const tagBody = pic("pt_tag", 41, 0.5, 0.08);
    const ringP = pic("pt_ring", 19);
    ringP.position.set(0, -2);
    const pct = pic("pt_pct", 22);
    pct.position.set(0, 30);
    tag.addChild(tagBody, ringP, pct);
    const l1 = new Sticker({ text: tr("home.offerTitle", { pct: 50 }), style: "gold", tone: { size: 15, sw: 3, depth: 2 }, anchor: 0, letters: true, hot: true, layer: this.uiGlow });
    this.loops.push(shine(l1, { ...H.shine.offer }));
    const l2 = label(tr("home.offerSub"), "small", "gold3", { upper: true, track: 0.4, shadow: "violet16" });
    const watch = new Container({ label: "watch" });
    const wc = pic("sw_case", 30);
    const wb = pic("sw_btn", 12);
    wb.position.set(0, -17);
    const wh = pic("sw_hand", 4, 0.5, 0.86);
    wh.position.set(0, 2);
    watch.addChild(wb, wc, wh);
    this.offerTime = new Sticker({ text: hms(this.offerLeft), style: "gold", tone: { size: 13, sw: 2.5, depth: 2 }, anchor: 0 });
    const chev = new Container({ label: "chev" });
    const cb = pic("bt_on", 30);
    const arrow = new Graphics().moveTo(-4, -6).lineTo(3, 0).lineTo(-4, 6).stroke({ color: palette.orange8, width: H.offer.arrowStroke, cap: "round", join: "round" });
    chev.addChild(cb, arrow);
    this.offer.addChild(cap, tag, l1, l2, watch, this.offerTime, chev);
    this.homeAnims.push({ el: this.offer, fn: (t) => {
      tag.rotation = ((7 * Math.PI) / 180) * Math.sin((t / 2.6) * Math.PI * 2);
      pct.scale.set((22 / pct.texture.width) * (1.04 + 0.04 * Math.sin((t / 1.2) * Math.PI * 2)));
      wh.rotation = (Math.floor((t % 1) * 8) / 8) * Math.PI * 2;
      wb.y = H.offer.btnY + ((t % 1) < 0.12 ? H.offer.btnHop : 0);
      arrow.x = H.offer.arrowX + H.offer.arrowSwing * Math.sin((t / 1.6) * Math.PI * 2);
    } });
    const sh = new Sheen(358, 60, 3.8, 1.4, 0.3);
    cap.addChild(sh);
    this.sheens.push(sh);
    pressable(this.offer, () => void openOffer({ seconds: this.offerLeft }), { scale: 0.98 });
    (this.offer as Container & { parts?: unknown }).parts = { tag, l1, l2, watch, chev };
  }

  // ------------------------------------------------------------------ game cards
  private buildGames(): void {
    const mk = (art: "dice_sq" | "mines_sq", name: string, k: number) => {
      const c = new Container({ label: art });
      const fr = panel(173, 122, 20);
      fr.label = "frame";
      const pic0 = new Sprite();
      pic0.label = art;
      const shade = new Graphics();
      const nm = new Sticker({ text: name, style: "name", tone: { size: 15, sw: 2, depth: 2 }, letters: true, hot: true, layer: this.uiGlow });
      this.loops.push(shine(nm, { ...H.shine.name, delay: H.shine.name.delay + k * H.shine.name.delayStep }));
      const badge = new Container({ label: "badge" });
      if (k === 0) {
        const j = jelly(96, 28, "green");
        const bt = new Sticker({ text: tr("home.free"), style: "btnGreen", tone: { size: 10.5, sw: 2.5, depth: 1.5 } });
        bt.position.set(H.games.badge.free.x, H.games.badge.free.y);
        badge.addChild(j, bt);
      } else {
        const cp = capsule(98, 28);
        const clock = pic("ui_time", 20);
        clock.position.set(H.games.badge.clock.x, H.games.badge.clock.y);
        const tt = label("05:12:44", "small", "gold3", { shadow: "ink5" });
        tt.position.set(H.games.badge.time.x, H.games.badge.time.y);
        badge.addChild(cp, clock, tt);
      }
      badge.scale.set(H.games.badge.scale);
      c.addChild(fr, pic0, shade, nm, badge);
      (c as Container & { p?: unknown }).p = { fr, pic0, shade, nm, badge };
      pressable(c, () => toast(tr("home.soon")), { scale: 0.97 });
      this.homeAnims.push({ el: c, fn: (t) => {
        c.pivot.y = H.games.bob - H.games.bob * Math.cos(((t + k * 2.2) / 4) * Math.PI * 2);
        badge.rotation = k === 0 ? ((2 * Math.PI) / 180) * Math.sin((t / 3.2) * Math.PI * 2) : 0;
      } });
      return c;
    };
    this.games.addChild(mk("dice_sq", tr("home.dice"), 0), mk("mines_sq", tr("home.mines"), 1));
  }

  // ------------------------------------------------------------------ game mode parts
  private buildGame(): void {
    // the green dome in the wheel's centre
    const g = pic("rd_green", 88);
    const shine1 = new Sprite(sheenTex());
    shine1.anchor.set(0.5);
    shine1.blendMode = "add";
    shine1.alpha = 0;
    this.domeWord = new Sticker({ text: tr("wheel.spin"), style: "btnGreen", tone: { size: 12.5, sw: 2.6, depth: 1.6 }, fit: 66, letters: true, hot: true });
    this.dome.addChild(g, shine1, this.domeWord);
    this.loops.push(shine(this.domeWord, { ...H.shine.dome }));
    this.gameAnims.push((t) => {
      const u = 0.5 + 0.5 * Math.sin((t / 2.4) * Math.PI * 2);
      g.scale.set((88 / g.texture.width) * (1 + 0.05 * u));
      const k = (t % 3.6) / 3.6;
      shine1.visible = k > 0.55 && k < 0.85;
      shine1.x = lerp(-50, 50, (k - 0.55) / 0.3);
      shine1.width = H.dome.shine.w;
      shine1.height = H.dome.shine.h;
      shine1.alpha = H.dome.shine.alpha;
    });
    pressable(this.dome, () => void this.spin(), { hit: { ...H.dome.hit } });
    // wallet capsules (top right)
    const mkCap = (art: "tk_body" | "rb_star", w: number) => {
      const c = new Container();
      const cp = capsule(92, 36);
      const ic = pic(art, w);
      ic.position.set(H.dome.cap.icon.x, H.dome.cap.icon.y);
      const n = new Sticker({ text: "0", style: "gold", tone: { size: 15, sw: 3, depth: 2 } });
      n.position.set(H.dome.cap.num.x, H.dome.cap.num.y);
      c.addChild(cp, ic, n);
      return { c, n, ic };
    };
    const a = mkCap("tk_body", 36), b = mkCap("rb_star", 28);
    this.hudTries = a.n;
    this.hudStars = b.n;
    b.c.y = 0;
    a.c.x = H.dome.cap.trisX;
    this.hud.addChild(a.c, b.c);
    this.gameAnims.push((t) => {
      const u = Math.sin((t / 2.8) * Math.PI * 2);
      a.ic.rotation = ((u * 4.5 - 0.5) * Math.PI) / 180;
      b.ic.scale.set((28 / b.ic.texture.width) * (1.06 + 0.06 * Math.sin((t / 2.4) * Math.PI * 2)));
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
    const land = W > Hh * 1.15;
    const colW = land ? Math.min(W - 2 * l.margin, 860) : Math.min(W - 2 * l.margin, 398);
    const x0 = (W - colW) / 2;
    const sideW = land ? Math.min(380, colW * 0.46) : colW;
    const sideX = land ? x0 + colW - sideW : x0;
    const top = l.safe.top + 12;
    const bottom = Hh - l.safe.bottom - 14 - 34;
    const compact = l.mode === "compact" || l.mode === "landscape";
    // top bar
    const [av, title, stars, tries] = this.top.children as Container[];
    this.top.position.set(x0, top);
    const avS = W < 380 ? 34 / 40 : 1;
    av.scale.set(avS);
    av.position.set(H.layout.avX * avS, H.layout.barMidY);
    tries.position.set(colW - 124, 0);
    stars.position.set(colW - 124 - 6 - 96, 0);
    const tTitle = title as Sticker;
    // on the narrowest phones there is no room for the word between the avatar and the wallet: the avatar says it
    const titleRoom = colW - 40 * avS - 10 - 96 - 124 - 6 - 8;
    tTitle.visible = titleRoom >= 56;
    tTitle.setFit(Math.max(56, titleRoom));
    tTitle.position.set(H.layout.avW * avS + H.layout.titleGap, H.layout.barMidY);
    // ticker
    let y = top + 48 + 12;
    this.tick.visible = !compact && !land;
    if (this.tick.visible) {
      this.tick.position.set(x0, y);
      const cap = this.tick.children[0] as ReturnType<typeof capsule>;
      cap.resize(colW, 36);
      this.tickBand = colW;
      this.tickRun.y = H.layout.ticker.midY;
      const [, , lo, lon, ro, ron] = this.tick.children as Sprite[];
      lo.position.set(H.layout.ticker.lampX, H.layout.ticker.midY);
      lon.position.copyFrom(lo.position);
      ro.position.set(colW + 6 - 9, H.layout.ticker.midY);
      ron.position.copyFrom(ro.position);
      y += 36 + 12;
    }
    // bottom: games and offer (landscape: the right column, offer on top, cards filling the rest)
    const gw = (sideW - 12) / 2;
    const gh = land ? Math.max(84, Math.min(150, bottom - (y + 60 + 12))) : Math.max(Hh < 600 ? 76 : 96, Math.min(132, Hh * 0.145));
    const gy = land ? Math.min(bottom - gh, y + 60 + 12) : bottom - gh;
    this.games.children.forEach((c, i) => {
      const card = c as Container & { p: { fr: ReturnType<typeof panel>; pic0: Sprite; shade: Graphics; nm: Sticker; badge: Container } };
      card.position.set(sideX + i * (gw + 12), gy);
      const p = card.p;
      p.fr.resize(gw, gh);
      p.pic0.texture = cardArt(p.pic0.label as "dice_sq" | "mines_sq", gw, gh);
      p.shade.clear();
      p.nm.setFit(gw - 8);
      p.nm.position.set(gw / 2, gh - 14);
      p.badge.position.set(gw - (p.badge.width) + 6, -6);
    });
    const oy = gy - 12 - 60;
    const ow = sideW;
    this.offer.position.set(sideX, oy);
    const op = (this.offer as Container & { parts: { tag: Container; l1: Sticker; l2: Label; watch: Container; chev: Container } }).parts;
    (this.offer.children[0] as ReturnType<typeof capsule>).resize(ow, 60);
    op.tag.position.set(H.layout.offer.tag.x, H.layout.offer.tag.y);
    op.l1.setFit(ow - 200);
    op.l1.position.set(H.layout.offer.l1.x, H.layout.offer.l1.y);
    op.l2.position.set(H.layout.offer.l2.x, H.layout.offer.l2.y);
    // the clock keeps to the bar's right end: after the chevron, or at the edge when the bar is too narrow for it
    op.chev.visible = ow >= 346;
    op.chev.position.set(ow - 26, 30);
    this.offerTime.setFit(ow < 320 ? 74 : 96);
    const tRight = op.chev.visible ? ow - 46 : ow - 14;
    // the clock is drawn from its left edge: place it by its width so its right end stays put
    this.offerTime.position.set(tRight - (ow < 320 ? 74 : 92), 30);
    op.watch.position.set(this.offerTime.x - 16, 30);
    // hero between
    const heroTop = y, heroBot = land ? bottom + 34 : oy - 12;
    const hw = land ? colW - sideW - 16 : colW, hh = Math.max(land ? 160 : 200, heroBot - heroTop);
    const k = Math.min(hw / 386, hh / 468);
    const cx = land ? x0 + hw / 2 : W / 2, compTop = heroTop + (hh - 468 * k) / 2;
    const comp = (px: number, py: number) => ({ x: cx + (px - 195) * k, y: compTop + py * k });
    const wc = comp(195, 262);
    // measured on the old home: its wheel stood at 0.39 of its units (not the game's 0.43) inside the 0.927 composition
    this.homePlace = { x: wc.x, y: wc.y, s: HOME_K * k };
    const hc = comp(195, 468 * 0.44);
    this.heroHalo.position.set(hc.x, hc.y);
    this.heroHalo.width = this.heroHalo.height = H.layout.haloRef * H.layout.haloK * k;
    const rb = comp(14 + 181 * (1 - 0.74), -10);
    void rb;
    // the ribbon's cloth starts 14 px below its own origin (room for the waves)
    // letters never under MIN_PX on the screen: on small heroes the ribbon and the ticket grow past their share
    const MIN_PX = 9;
    const legible = (scale: number, size: number) => (size * scale < MIN_PX ? MIN_PX / size : scale);
    const rk = legible(0.74 * k, this.ribbon.title.style.size);
    this.ribbon.position.set(cx - (362 * rk) / 2, comp(0, -10).y - 14 * rk);
    this.ribbon.scale.set(rk);
    const dp = comp(43.5, 396);
    this.doorAt = { x: dp.x, y: dp.y, k: legible(k, 15) };
    this.placeDoor();
    const bp = comp(250 + 68, 404 + 41);
    this.badge.position.set(bp.x, bp.y);
    this.badge.scale.set(legible(k, this.badgeText.style.size));
    this.heroTap.hitArea = { contains: (x: number, yy: number) => x >= cx - hw / 2 && x <= cx + hw / 2 && yy >= heroTop && yy <= heroBot };
    // backdrop focused on the wheel
    this.bd.resize(W, Hh, cx, wc.y - 40);
    // game stage 390 × 700 fitted in the safe area
    const availH = Hh - l.safe.top - l.safe.bottom;
    const s = Math.min(W / 390, availH / 700);
    this.stageFit = { x: (W - 390 * s) / 2, y: l.safe.top + (availH - 700 * s) / 2, s };
    this.stage.position.set(this.stageFit.x, this.stageFit.y);
    this.stage.scale.set(s);
    this.burst.position.set(this.stageFit.x + 195 * s, this.stageFit.y + 278 * s);
    this.burstGlow.width = this.burstGlow.height = H.layout.burstSize * s;
    this.burstRays.forEach((r) => (r.width = r.height = H.layout.burstSize * s));
    this.vig.position.set(W / 2, Hh * 0.4);
    this.vig.width = W * 1.6;
    this.vig.height = Hh * 1.4;
    this.hud.position.set(W - l.margin - 92, l.safe.top + 10);
    // the turbo meter: where the old #spin bar stood (stage 195, 620)
    this.turbo.meter.position.set(this.stageFit.x + 195 * this.stageFit.s, this.stageFit.y + 620 * this.stageFit.s);
    this.turbo.meter.scale.set(this.stageFit.s);
    this.winLayer.position.set(this.stageFit.x, this.stageFit.y);
    this.winLayer.scale.set(s);
  }

  // ------------------------------------------------------------------ numbers
  private syncNumbers(bump: boolean): void {
    const w = getWallet();
    const setN = (s: Sticker, v: string) => {
      if (s.text === v) return;
      s.text = v;
      if (bump) gsap.fromTo(s.scale, { x: H.bump.from, y: H.bump.from }, { x: H.bump.to, y: H.bump.to, duration: time.xlong1, ease: ease.spring });
    };
    setN(this.starsNum, num(w.stars));
    setN(this.triesNum, num(w.tries));
    setN(this.hudStars, num(w.stars));
    setN(this.hudTries, num(w.tries));
    const nx = nextSpin();
    const badgeText = w.free ? tr("home.free") : w.tries > 0 ? tr("home.triesBadge", { n: w.tries }) : nx === "stars" ? tr("home.forPrice", { price: w.price }) : tr("home.triesBadge", { n: 0 });
    if (this.badgeText.text !== badgeText) {
      this.badgeText.text = badgeText;
      this.badgeText.setFit(84);
    }
    this.badge.alpha = nx === "none" ? 0.7 : 1;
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
    const camY = this.stageFit.y + (330 + (596 - 330) * S.z) * gs;
    const gx = this.stageFit.x + 195 * gs;
    const hp = this.homePlace;
    const tense = 1 + 0.055 * S.tense + S.punch;
    const shX = S.shake * 7 * Math.sin(83 * t) * gs, shY = S.shake * 5 * Math.sin(67 * t + 1.3) * gs;
    this.wheel.root.position.set(lerp(hp.x, gx, q) + shX, lerp(hp.y, camY, q) + shY);
    this.wheel.root.scale.set(lerp(hp.s, camK, q) * tense);
    this.wheel.update(dt, t);
    // home life
    this.heroHalo.alpha = 1 - 0.28 * (0.5 - 0.5 * Math.cos((t / 3.6) * Math.PI * 2));
    this.heroHalo.scale.set((this.heroHalo.texture.width ? this.heroHalo.width / this.heroHalo.texture.width : H.life.haloFallback) * 1);
    this.ribbon.update(t);
    if (this.door) {
      this.door.alpha = 1 - q;
      this.door.visible = q < 0.99;
      if (this.door.visible) this.door.update(t);
    }
    this.ribbon.rotation = ((1.4 * Math.PI) / 180) * Math.sin((t / 4) * Math.PI * 2);
    if (this.ui.visible) for (const a of this.homeAnims) a.fn(t);
    if (this.ui.visible) for (const s of this.sheens) s.tick(now);
    // game life
    // under an open win window the dark cover hides these anyway: switching them off keeps the full-screen layers in budget
    this.burst.alpha = q * this.under.v;
    this.burst.visible = this.burst.alpha > 0.01;
    this.bd.rays.alpha = H.life.raysAlpha * this.under.v;
    this.bd.rays.visible = this.under.v > 0.01;
    this.burst.y = this.stageFit.y + (278 + (1 - clamp01(z)) * 52) * gs;
    this.burstRays[0].rotation = (t / 40) * Math.PI * 2;
    this.burstRays[1].rotation = H.life.ray2Phase - (t / 64) * Math.PI * 2;
    this.vig.alpha = S.tense * 0.85;
    if (this.gameUI.visible) for (const f of this.gameAnims) f(t);
    this.dome.position.copyFrom(this.wheel.root.position);
    this.dome.scale.set(gs * (1 - smooth(0, 0.3, z)));
    this.dome.visible = z < 0.3;
    this.turbo.update(S, t, dt, this.L.width / 2, this.L.height / 2, gs);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
    // once a second: the burn and offer clocks
    const sec = Math.floor(t);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      this.burnLeft = Math.max(0, this.burnLeft - 1);
      this.offerLeft = Math.max(0, this.offerLeft - 1);
      if (this.ui.visible) {
        this.burnText.text = hms(this.burnLeft);
        this.offerTime.text = hms(this.offerLeft);
      }
    }
  };

  enter(): void {
    this.stops.push(onFrame(this.frame));
    // the win pictures come in the background while the player looks at the home
    preload("win", 3, ["rays_common"]);
    void upload;
    this.entrance();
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
      });
    };
    document.addEventListener("visibilitychange", back);
    const idle = setInterval(back, 45_000);
    this.stops.push(() => document.removeEventListener("visibilitychange", back), tgOn("activated", back), () => clearInterval(idle));
    back(); // back on the home from the profile or the room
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
    await this.openDeck(p).catch((e) => console.error(e));
    gsap.to(this.wheel.root, { alpha: 1, duration: H.timing.fade });
    gsap.to(this.gameUI, { alpha: 1, duration: H.timing.fadeShort });
  }

  /** The chest and its deck on the screen itself (not the 390 stage), between the notch and the home bar; a night
   * shade fills the strips outside that band. */
  private async openDeck(p: Prize): Promise<void> {
    this.chestOpen = true;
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
      await openChest(host, p, { w: L.width, h: L.height - L.safe.top - L.safe.bottom });
    } finally {
      host.destroy({ children: true });
      shade.destroy();
      release("chest", "chest");
      release("win", "chest");
      this.chestOpen = false;
      setTeleScene(this.mode === "game" ? "wheel" : "home");
    }
  }

  private entrance(): void {
    const tl = gsap.timeline();
    const [av, title, , tries] = this.top.children as Container[];
    const E = H.enter;
    tl.from(av.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(av, { rotation: -Math.PI / 2, duration: time.long2, ease: ease.popStrong }, E.avatar.at);
    tl.from(title, { x: title.x - E.title.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.title.at);
    tl.from(tries, { x: tries.x + E.tries.slide, alpha: 0, duration: time.long2, ease: ease.pop }, E.tries.at);
    tl.from(this.tick, { alpha: 0, duration: time.long2, ease: ease.pop }, E.ticker.at);
    tl.from(this.wheelHolder, { alpha: 0, duration: time.xlong2, ease: ease.pop }, E.wheel.at);
    tl.from(this.ribbon, { alpha: 0, duration: time.long3, ease: ease.pop }, E.ribbon.at);
    tl.from(this.badge.scale, { x: 0, y: 0, duration: time.long2, ease: ease.popStrong }, E.badge.at);
    tl.from(this.offer, { y: this.offer.y + E.offer.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.offer.at);
    this.games.children.forEach((c, i) => tl.from(c, { y: c.y + E.cards.rise, alpha: 0, duration: time.long2, ease: ease.pop }, E.cards.at + i * E.cards.step));
  }

  // ------------------------------------------------------------------ home → game → home
  async enterGame(): Promise<void> {
    if (this.mode === "game" || this.busy) return;
    this.busy = true;
    this.mode = "game";
    this.budget = "spin" as never;
    setTeleScene("wheel");
    pushOverlay("modal", "wheelGame", () => void this.leaveGame());
    const tl = gsap.timeline();
    const S = this.wheel.S;
    const G = H.toGame;
    tl.to(this.q, { k: 1, duration: time.xlong3, ease: ease.outStrong }, G.camIn.at);
    tl.to(S, { theta: S.theta + Math.PI * 2, duration: time.loop1, ease: ease.outStrong }, G.spin.at);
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
      const p = this.wheel.root.position;
      for (let i = 0; i < G.sparks.count; i++) sparks(this.fx, p.x + Math.cos(i * G.sparks.step) * G.sparks.reach, p.y + Math.sin(i * G.sparks.step) * G.sparks.reach, 2, 1);
    }, [], G.sparks.at);
    this.gameUI.visible = true;
    tl.to(this.gameUI, { alpha: 1, duration: time.long1 }, G.uiAt);
    tl.fromTo(this.dome.scale, { x: G.domeFrom, y: G.domeFrom }, { x: G.domeTo, y: G.domeTo, duration: time.xlong1, ease: ease.pop }, G.domeAt);
    await tl;
    this.ui.visible = false;
    this.busy = false;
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
  async spin(): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    this.busy = true;
    try {
      // the result first (server or demo); nothing moves before it is decided
      const r = await askSpin();
      setTeleScene("spin");
      const gs = this.stageFit.s;
      this.root.eventMode = "static";
      this.root.hitArea = new Rectangle(0, 0, this.L.width, this.L.height);
      let fired = false;
      const sp = runSpin(this.wheel.S, this.wheel.g.n, r.index, {
        onSecond: () => {
          const p = this.wheel.root.position;
          sparks(this.fx, p.x, p.y - 480 * this.wheel.root.scale.y, 8, 1);
        },
        onPhase: (ph) => {
          if (ph === "cruise") this.turbo.show(true);
          if (ph === "settle" && !fired) this.turbo.show(false);
        },
        onStage: (st) => {
          this.turbo.setStage(st);
          const b = this.turbo.meter.getBounds();
          sparks(this.fx, b.x + 20, b.y + b.height / 2, 8, 1.2);
          sparks(this.fx, b.x + b.width - 20, b.y + b.height / 2, 8, 1.2);
        },
        onTurbo: () => {
          fired = true;
          this.turbo.burst(this.fx, this.front, this.L.width, this.gameUI, this.stageFit.x + 195 * gs, this.stageFit.y + 588 * gs);
        },
      });
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      this.root.eventMode = "passive";
      this.root.hitArea = null;
      await this.landed(r.index, r);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "no_tries" || e.code === "no_stars")) {
        haptic("error");
        // out of tries → the pack shop; paying in stars and short of them → «almost enough» with what is missing
        if (e.code === "no_stars") void openAlmost(getWallet().price);
        else this.openShop();
      } else if (e instanceof ApiError && e.code !== "busy") toast(e.message === "network" ? tr("net.error") : e.message);
      else if (!(e instanceof ApiError)) {
        console.error(e);
        toast(tr("net.error"));
      }
    } finally {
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

  private async landed(index: number, r: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    const S = this.wheel.S;
    const now = performance.now() / 1000;
    S.win = index;
    S.winT = now;
    const miss = r.prize.kind === "empty";
    S.mode = miss ? "idle" : "win";
    S.lamps = miss ? "idle" : "win";
    const P = H.prize;
    gsap.to(S, { glow: P.glow.to, duration: P.glow.duration, ease: ease.out });
    gsap.to(S, { dim: P.dim.to, duration: P.dim.duration, ease: ease.wave });
    if (!miss) {
      gsap.fromTo(S, { pop: 0 }, { pop: P.pop.to, duration: P.pop.duration, ease: P.pop.ease });
      const pp = this.prizeScreen(index);
      sparks(this.fx, pp.x, pp.y, 14, 1.5);
    }
    await new Promise((res) => gsap.delayedCall(miss ? P.waitMiss : P.waitWin, res));
    await this.showWin(index, r);
  }

  private prizeScreen(i: number): { x: number; y: number } {
    const p = this.wheel.prizePoint(i);
    const root = this.wheel.root;
    return { x: root.x + p.x * root.scale.x, y: root.y + p.y * root.scale.y };
  }

  private async showWin(index: number, r?: Awaited<ReturnType<typeof askSpin>>): Promise<void> {
    const prize = r?.prize ?? this.wheel["prizes" as never as keyof WheelView] as never;
    const p = r?.prize ?? getSectors()[index].prize;
    void prize;
    const pp = this.prizeScreen(index);
    const s = this.stageFit;
    const from = { x: (pp.x - s.x) / s.s, y: (pp.y - s.y) / s.s, s: (this.wheel.root.scale.x * this.wheel.g.iconK) / s.s };
    const w = getWallet();
    await acquire("win", "wheelGame");
    this.wheel.S.taken = true;
    const win = new WinWindow({ prize: p, total: p.kind === "ticket" ? w.tries + (r?.play ? 0 : p.n) : w.stars, againPrice: nextSpin() === "stars" ? w.price : undefined, againCost: nextSpin() === "stars" ? { stars: w.price, balance: w.stars } : undefined }, this.L.width, this.L.height, from);
    this.win = win;
    setTeleScene("win");
    this.winLayer.addChild(win.dark, win.root);
    const P = H.prize;
    gsap.to(this.wheel.root, { alpha: H.timing.dimAlpha, duration: P.wheelDim.duration, ease: ease.wave, delay: P.wheelDim.delay });
    this.gameUI.alpha = 0;
    gsap.to(this.under, { v: 0, duration: P.underOut.duration, delay: P.underOut.delay, overwrite: true });
    if (r) applyWin(r);
    const act = await win.result;
    win.dispose();
    this.win = null;
    setTeleScene("wheel");
    // a video prize opens the chest: the cards are dealt and the player keeps or sells each (sold → keys)
    if (act === "open" && p.kind === "video") await this.openDeck(p).catch((e) => console.error(e));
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
  private maybeDoor(): void {
    const w = getWallet();
    if (this.door) {
      this.door.keys = w.keys;
      return;
    }
    let found = dev("secret") !== null || w.keys > 0;
    try {
      found ||= localStorage.getItem("lbRoom.found") === "1";
    } catch {
      /* storage off: only keys count */
    }
    if (!found || this.doorLoading) return;
    this.doorLoading = true;
    void acquire("room", "home", undefined, true).then(() => {
      try {
        localStorage.setItem("lbRoom.found", "1");
      } catch {
        /* fine */
      }
      const d = new HomeDoor(() => void this.openDoor());
      this.door = d;
      d.keys = getWallet().keys;
      this.root.addChildAt(d, this.root.getChildIndex(this.heroTap) + 1);
      this.placeDoor();
      gsap.from(d.scale, { x: 0, y: 0, ...H.timing.doorPop });
    });
  }
  private doorLoading = false;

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
      haptic("error");
      d.knock();
      void openNoKey();
      return;
    }
    this.busy = true;
    try {
      await d.flight(this.L.width, this.L.height);
      await go("room");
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
    this.wheel.dispose();
    this.root.destroy({ children: true });
  }
}
void app;
void glowTex;
