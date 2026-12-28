// THE SECRET ROOM: the night wheel (its own pictures, wheelLook.night; docs/ROOM-NIGHT.md) on its stand under the
// night sky with the podium and clouds drifting over the floor (no title ribbon: the wheel has its room; owner
// 2026-12-15). It is the game's wheel in the night's rim, hub, pointer and stand, and it plays exactly as the game does
// (games/wheel/round.ts): swipe along the cells (the same hand and white line as on the game's wheel show it) or tap the
// sapphire in its centre (owner 2026-12-16: «в секретной комнате тоже сделать такой же свайп, а кнопку крутить удалить и
// палец на сапфир убрать»); the lamp says «УДАЧИ!», then ЖМИ! → ЕЩЁ! →
// ДАВАЙ! while taps pump the turbo to its salute. One key = one spin; the prize is stars. It is reached through the door on the home (scenes/homeDoor.ts): the door flies to the centre, its leaves open
// and the blue tunnel (fx/portal.ts) carries the player in; the room waits under it.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import type { Scene, Show } from "../core/nav";
import { activeScene, back, navBusy, popOverlay, pushOverlay } from "../core/nav";
import { onFrame, setIdle } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import { stageIn, type Layout } from "../core/layout";
import { accent, endShow, sfx } from "../core/sound";
import { gameBar, type GameBar } from "./gameBar";
import { haptic } from "../core/telegram";
import { acquire, isLoaded, letGo, park, release, tex, warm } from "../core/assets";
import { clamp01 } from "../fx/curves";
import { roomLook } from "../design/parts/room";
import { playLook } from "../design/parts/play";
import { studio } from "../design/parts/studio";
import { soundLook } from "../design/parts/sound";
import { haloNight, ring, rays as raysTex, vignette } from "../fx/textures";
import { homeLook as HL } from "../design/parts/home";
import { backHome, roomSide } from "../fx/portal";
import { Emitter, sparks } from "../fx/particles";
import { ease, palette } from "../design/tokens";
import { probeHook } from "../core/probe";
import { ChipRow, IconChip, StarsChip } from "../ui/pixi/walletRow";
import { pic } from "../ui/pixi/kit";
import { num } from "../services/i18n";
import { enterRoom, getRoom, getWallet, getWithdraw, inPractice, spinsForNothing, keysShown, onWallet, pickOf, pickSector, roomSpin, roomSpinLost, telegramOnly, untilBack } from "../services/game";
import { stage } from "./stage";
import { WindowOpened } from "./roomWindow";
import { runAhead, type Step } from "../core/ahead";
import { withdrawLook } from "../design/parts/withdraw";
import { glow } from "../fx/textures";
import { ApiError, dev } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { plugStars } from "../games/wheel/rigs";
import { starRigs } from "../games/wheel/starRigs";
import { K0 } from "../games/wheel/geometry";
import { camera, settleBack, type Spin } from "../games/wheel/spin";
import { wholeShow, type Show as ShowBox } from "../games/wheel/fit";
import { land, startSpin, giveBack, take, tickFast } from "../games/wheel/round";
import { wheelLook } from "../design/parts/wheel";
import type { Prize } from "../design/catalog";
import { winDuring, WinWindow, type WinInfo } from "../games/wheel/win";
import { TurboFx, wireTurbo } from "../games/wheel/turbo";
import { Grab, overlayOpen, SwipeHint, TapHint } from "../games/wheel/play";
import { backArrow } from "../ui/pixi/back";
import { HELP, helpButton } from "../ui/pixi/help";
import { openNoKey, openTelegramOnly } from "../screens/sheets";
import { gameEnded, gameLeft, gameStarted } from "../services/events";
import { dropRoomRules, openRoomRules, roomRulesAhead, roomRulesSources } from "../screens/sheets/roomRules";
import { openPages } from "../ui/pixi/atlas";
import { markRoomIntroDone, roomIntroWanted } from "../services/intro";
import { noticeError } from "../ui/notice";
import { onCancel } from "../core/pointer";
import { skipWhenClear } from "../ui/pixi/clear";

export function roomScene(): Scene {
  return new Room();
}

const R = roomLook.scene;

/** what any screen may show the next moment stays on the graphics card: the windows' frames, a win, the way through the portal, a video's chest */
const SHARED = ["core", "win", "portal", "turbo", "chest", "shop"];

class Room implements Scene {
  id = "room";
  softMusic = true;
  root = new Container({ label: "room" });
  private sky = new Sprite();
  private clouds: Sprite[] = [];
  private wheel!: WheelView;
  private ui = new Container({ label: "roomUI" });
  /** the game's light behind the wheel (glow and two ray fans) and the shade that grows with the tension */
  private burst = new Container({ label: "burst" });
  private burstGlow = new Sprite();
  private burstRays: Sprite[] = [];
  /** how much of that light shows: none under the win window */
  private under = { v: 1 };
  private vig = new Sprite();
  private backBtn = backArrow(() => back(false, true));
  private hud = new Container({ label: "hud" });
  private wallet!: ChipRow<IconChip, StarsChip>;
  /** «?»: how the room works and how the stars are taken out (screens/sheets/roomRules.ts) */
  private help = helpButton(() => this.rules());
  private turbo = new TurboFx(true);
  /** the turbo button over all of the turbo's light and particles (as in the game) */
  private turboTop = new Container({ label: "turboTop" });
  private grab!: Grab;
  private grabPad = new Container({ label: "grabPad" });
  /** the swipe hint, as on the game's wheel: a hand drags a white line along an arc through the cells */
  private swipeHint!: SwipeHint;
  private tapHint = new TapHint();
  /** a finger that came down on the hub: where, to tell a tap from a drag */
  private hubDown: { x: number; y: number; heard: boolean } | null = null;
  /** where a finger came down on the glass: in practice a tap there picks the sector (services/game.ts) */
  private glassDown: { x: number; y: number } | null = null;
  private spinCtl: Spin | null = null;
  private fx = new Emitter(true);
  private front = new Emitter(true);
  private winLayer = new Container({ label: "winLayer" });
  private win: WinWindow | null = null;
  private stops: (() => void)[] = [];
  private built = false;
  private L!: Layout;
  private st = { x: 0, y: 0, s: 1 };
  private busy = false;
  /** the spins the server was asked for (the checks) */
  private asked = 0;
  /** the wallet's and the arrow's places (the camera's lunge moves them away from these) */
  private bar!: GameBar;
  private spread = 0;
  private lunging = false;
  private skyK = 1;
  /** «ОКНО ОТКРЫТО»: the window of the withdrawal has just started (asked of the server on the way in); it plays once
   *  the room is shown, and no spin or hint while it plays */
  private openNow = false;
  private spinAfter = false;
  /** the player has left the room (its own requests may still be on their way) */
  private gone = false;
  /** the player's first entry: «?» opens by itself once nothing else is on */
  private helpNow = false;
  private opening: WindowOpened | null = null;
  /** its making, a few steps a frame while the portal lets the player in (core/ahead.ts) */
  private openSteps: Step[] = [];
  private openReady: WindowOpened | null = null;
  /** «?» in small steps, made the same way; it opens by itself only when they have run */
  private rulesQ: Step[] = [];
  /** the graphics card is the room's alone: the home's big pictures are off it (core/assets.ts `park`) */
  private alone = false;

  async prepare(): Promise<void> {
    await acquire("room", "room");
    await acquire("night", "room");
    await acquire("win", "room");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.sky.texture = tex("nb_bg");
    this.sky.anchor.set(0.5, R.sky.anchorY);
    for (const w of R.clouds.widths) {
      const c = pic("nb_cloud", w);
      c.alpha = R.clouds.alpha;
      this.clouds.push(c);
    }
    // the star wheel, with turbo's hot light on its glass (over the stand and the turning disc) and the swipe hint on top
    plugStars(starRigs);
    this.wheel = new WheelView(getRoom(), { night: true, pedestal: 1, onTick: (sp) => tickFast(sp) && haptic("tick") });
    // its glass is painted: the page with nothing else goes (the hub and the lamps on the other one are wanted later: «?», the windows)
    letGo("night", (name) => name.startsWith("nw_sector_"));
    // isolate the wheel's per-frame rig/light visibility toggles from the room's render list (as at home)
    this.wheel.root.isRenderGroup = true;
    this.wheel.root.addChildAt(this.turbo.streaks, 2);
    this.swipeHint = new SwipeHint("nw_cuff");
    this.wheel.root.addChild(this.swipeHint);
    // the wallet: keys and stars
    // the same chips as the home's wallet (ui/pixi/walletRow.ts): the keys, then the stars
    this.wallet = new ChipRow(new IconChip("keysChip", "nt_key", R.hud.keyIcon), new StarsChip());
    this.hud.addChild(this.wallet, this.help);
    // a finger on the wheel: the pad under the UI takes it (the wallet and the arrow sit above)
    this.grabPad.eventMode = "static";
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => !this.opening && !this.openNow && !this.busy && !this.wheel.S.spinning && !this.win && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y, r: this.wheel.ro * this.wheel.root.scale.x, s: this.st.s }),
      onThrow: (v) => void this.spin(v),
      onTouch: () => undefined,
    });
    this.grabPad.on("pointerdown", (e) => {
      this.swipeHint.seen(performance.now() / 1000);
      // during the cruise a tap anywhere pumps the turbo (the prize is decided already); a press on the sapphire springs
      // the wheel and spins it when the finger lifts there; else a press on the wheel springs it (lighter when the
      // finger does not take it), as in the game
      if (this.spinCtl?.tap()) this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
      else if (this.onHub(e.global.x, e.global.y)) {
        this.wheel.press();
        this.hubDown = { x: e.global.x, y: e.global.y, heard: this.press() };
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
      if (d && Math.hypot(e.global.x - d.x, e.global.y - d.y) <= R.hub.slop && this.onHub(e.global.x, e.global.y)) void this.spin(0, d.heard);
      else if (g && inPractice() && Math.hypot(e.global.x - g.x, e.global.y - g.y) <= wheelLook.view.pick.slop) this.pickAt(e.global);
      this.grab.up();
    });
    this.grabPad.on("pointerupoutside", () => {
      this.hubDown = this.glassDown = null;
      this.grab.up();
    });
    this.ui.addChild(this.grabPad, this.tapHint, this.backBtn, this.hud);
    this.turboTop.addChild(this.turbo.meter);
    this.turboTop.eventMode = "none";
    // the turbo's salute as in the game: its sun of rays and fireworks behind the wheel, the screen's edges under the UI
    this.burstGlow.texture = haloNight();
    this.burstGlow.anchor.set(0.5);
    this.burstGlow.blendMode = "add";
    for (const [k, a] of [["n1", HL.life2.ray1Alpha], ["n2", HL.life2.ray2Alpha]] as const) {
      const ray = new Sprite(raysTex(k, R.burst.ray, 0.5));
      ray.anchor.set(0.5);
      ray.blendMode = "add";
      ray.alpha = a;
      this.burstRays.push(ray);
    }
    this.burst.addChild(this.burstGlow, ...this.burstRays);
    this.vig.texture = vignette();
    this.vig.anchor.set(0.5);
    this.vig.alpha = 0;
    skipWhenClear(this.vig);
    // the hints' ring and the swipe's line are first drawn a moment later, in the frames in which «?» may be opening
    this.rulesQ.push(() => warm([ring().source, this.swipeHint.lineSource]));
    roomRulesAhead(this.rulesQ);
    this.root.addChild(this.sky, this.clouds[0], this.burst, this.turbo.back, this.wheel.root, this.clouds[1], this.clouds[2], this.vig, this.turbo.edges, this.ui, this.turbo.screen, this.fx, this.front, this.turboTop, this.winLayer);
    wireTurbo(this.turbo, this.wheel);
    this.stops.push(onLayout((l) => this.place(l)));
    this.place(layout());
    onWallet(() => this.sync());
    this.sync();
    stage.room = { free: () => !this.busy && !this.win && !navBusy(), win: (i) => this.stagedWin(i) };
  }

  /** the part of the window the turbo's salute has */
  private show!: ShowBox;
  private place(l: Layout): void {
    this.L = l;
    const W = l.width, H = l.height, { s } = (this.st = stageIn(l.zone, R.stage.w, R.stage.h));
    const cover = Math.max(W / this.sky.texture.width, H / this.sky.texture.height) * R.sky.cover;
    this.skyK = cover;
    this.sky.scale.set(cover * (1 + R.sky.zoom * clamp01(this.wheel?.S.z ?? 0)));
    this.sky.position.set(W / 2, H * R.sky.y);
    this.burstGlow.width = this.burstGlow.height = HL.layout.burstSize * s;
    this.burstRays.forEach((ray) => (ray.width = ray.height = HL.layout.burstSize * s));
    this.vig.position.set(W / 2, H * HL.comp.vigY);
    this.vig.width = W * HL.comp.vigW;
    this.vig.height = H * HL.comp.vigH;
    const cy = l.zone.y + l.zone.h;
    this.clouds.forEach((c, i) => {
      const [fx, up] = R.clouds.at[i];
      c.position.set(W * fx, cy - up * s);
      c.scale.set((R.clouds.widths[i] / c.texture.width) * s);
    });
    this.placeWallet();
    this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    this.turbo.meter.position.set(this.st.x + (R.stage.w / 2) * s, this.st.y + R.meterY * s);
    this.turbo.meter.scale.set(s);
    this.tapHint.place({ x: this.st.x + playLook.tap.x * s, y: this.st.y + playLook.tap.y * s, k: s });
    this.winLayer.position.set(this.st.x, this.st.y);
    this.winLayer.scale.set(s);
    this.grabPad.hitArea = new Rectangle(0, 0, W, H);
    this.show = wholeShow(l);
    (this.opening ?? this.openReady)?.place(l);
  }

  private placeWallet(): void {
    const { rtl } = this.L, { wallet, help } = (this.bar = gameBar(this.L, this.wallet.start, HELP));
    this.wallet.fromStart = rtl;
    this.wallet.room = wallet.room;
    this.help.position.set(help.x - wallet.x, help.y - wallet.y);
    this.placeSpread();
  }

  /** «?»: the rules, when nothing else is going on */
  private rules(): void {
    if (this.canHelp()) void openRoomRules();
  }
  private canHelp(): boolean {
    return !(this.busy || this.win || this.opening || this.openNow || this.grab.held || this.ui.alpha < 1 || navBusy() || overlayOpen());
  }

  /** the wallet and the arrow step away from the centre with the camera's lunge */
  private placeSpread(): void {
    const CL = HL.camera.lunge, sp = this.spread, rtl = this.L.rtl ? -1 : 1;
    this.backBtn.position.set(this.bar.back.x + CL.spread.back[0] * sp * rtl, this.bar.back.y + CL.spread.back[1] * sp);
    this.hud.position.set(this.bar.wallet.x + CL.spread.hud[0] * sp * rtl, this.bar.wallet.y + CL.spread.hud[1] * sp);
  }

  private sync(): void {
    if (!this.built) return;
    const w = getWallet();
    this.wallet.first.text = num(keysShown(w.keys));
    this.wallet.second.text = num(w.stars);
    if (this.L) this.placeWallet();
  }

  /** the wheel's arrival through the portal: its scale on top of the camera's */
  private arrive = { k: 1 };

  /** nothing decisive moves (core/loop.ts setIdle: the room's ambient loops then run at 30 frames a second) */
  private quiet = (): boolean => {
    const S = this.wheel.S;
    return !this.busy && !S.spinning && S.omega === 0 && !this.win && (!this.opening || this.opening.resting) && !this.openNow && !this.grab.held && !navBusy()
      && this.fx.count === 0 && this.front.count === 0 && this.arrive.k >= 1;
  };

  enter(params?: unknown): void {
    this.alone = false;
    this.stops.push(onFrame(this.frame));
    this.stops.push(setIdle(this.quiet));
    // the checks: where the sapphire is (its tap radius)
    probeHook("roomHub", () => ({ x: this.wheel.root.x, y: this.wheel.root.y, r: Math.max(R.hub.tap * this.st.s, R.hub.tapMin) }));
    probeHook("roomSpinShow", () => ({
      made: !this.rulesQ.length && !this.openSteps.length, camSettled: camera.settled, z: this.wheel.S.z, meterVisible: this.turbo.state.visible, meterAlive: !this.turbo.state.spent, asked: this.asked,
      hands: [this.swipeHint, this.tapHint].some((h) => h.visible && h.alpha > playLook.swipe.shown),
      wheel: { x: this.wheel.root.x, y: this.wheel.root.y },
    }));
    this.stops.push(() => probeHook("roomHub", null), () => probeHook("roomSpinShow", null));
    this.wheel.S.z = 0;
    this.wheel.pick = pickOf("room") ?? -1;
    // the portal (fx/portal.ts) borrows the wheel and the UI while the room is shown; coming in through it, the room
    // waits under its tunnel, which lets it in
    const incoming = !!(params as { portal?: boolean } | undefined)?.portal;
    this.stops.push(roomSide({ ui: this.ui, wheel: this.wheel.root, arrive: this.arrive, fx: this.fx }, incoming));
    // the server is told the room was opened: the first time with a key it starts the window of the withdrawal
    this.gone = false;
    // «?» opens by itself on the player's first entry: after «ОКНО ОТКРЫТО», when there is one
    void Promise.all([enterRoom(), roomIntroWanted()]).then(([now, help]) => {
      if (this.gone) return;
      this.helpNow = help;
      if (!now) return;
      this.openNow = true;
      this.makeWindow();
    });
    this.stops.push(() => {
      this.gone = true;
      this.openNow = this.helpNow = this.spinAfter = false;
      this.opening?.dispose();
      this.openReady?.dispose();
      this.opening = this.openReady = null;
      this.openSteps.length = 0;
    });
    this.frame(0, performance.now());
    // demo ?auto=room: the room's wheel spins by itself once the portal has let the room in (and again after each window)
    const auto = (): void => void (this.ui.alpha < 1 || this.busy ? gsap.delayedCall(HL.timing.showDelay, auto) : this.spin());
    if (dev("auto") === "room") {
      gsap.delayedCall(HL.timing.showDelay, auto);
      this.stops.push(() => gsap.killTweensOf(auto));
    }
  }

  /** as on the wheel: a spin is seen to its end (left in the middle, its window came up in a room nobody was in) */
  holdsBack(): boolean {
    return this.busy;
  }

  /** the way home: back through the portal (once its pictures are in), else the shared transition */
  outro(to: Scene): Show | null {
    return to.id === "home" && isLoaded("portal") ? backHome(this.L.width, this.L.height) : null;
  }

  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    const W = this.L.width, s = this.st.s, mid = this.st.x + (R.stage.w / 2) * s;
    const S = this.wheel.S;
    const z = Math.max(0, S.z);
    // the wheel: idle in the middle, comes closer while spinning (the game's camera)
    const C = R.camera;
    // idle, the whole rim stays `edge` px inside the screen's sides (the night rim is wide); the camera comes in from there
    const out = Math.min(K0 * s * C.k, (this.L.zone.w - 2 * C.edge) / (2 * this.wheel.ro)), inK = s * C.k;
    // the main wheel's shake and punch
    const SH = HL.shake;
    const shX = S.shake * SH.ampX * Math.sin(SH.freqX * t) * s, shY = S.shake * SH.ampY * Math.sin(SH.freqY * t + SH.phaseY) * s;
    this.wheel.root.position.set(mid + shX, this.st.y + (C.y0 + (C.y1 - C.y0) * S.z) * s + shY);
    this.wheel.root.scale.set((out + (inK - out) * S.z) * (1 + C.tense * S.tense + S.punch) * this.arrive.k);
    // the light behind the wheel turns as the main wheel's; the shade grows with the tension
    this.burst.position.set(mid, this.wheel.root.y);
    this.burstRays[0].rotation = (t / HL.life2.rays1S) * Math.PI * 2;
    this.burstRays[1].rotation = HL.life.ray2Phase - (t / HL.life2.rays2S) * Math.PI * 2;
    // under an open win window the dark cover hides it anyway: switched off, as at home
    this.burst.alpha = this.arrive.k * this.under.v;
    this.burst.visible = this.burst.alpha > HL.life2.minAlpha;
    // the camera's lunge: the shade at the edges, the light behind the wheel swells, the sky grows, the UI steps away
    const CL = HL.camera.lunge, lg = S.lunge, sp = clamp01(z);
    this.vig.alpha = Math.min(1, S.tense * HL.life2.vigTense + lg * CL.vig);
    if (lg > 0 || this.lunging) {
      this.lunging = lg > 0;
      const size = HL.layout.burstSize * s * (1 + lg * CL.burst.scale);
      this.burstGlow.width = this.burstGlow.height = size;
      this.burstRays.forEach((ray, i) => (ray.width = ray.height = size, (ray.alpha = (i ? HL.life2.ray2Alpha : HL.life2.ray1Alpha) * (1 + lg * CL.burst.rays))));
    }
    if (sp !== this.spread) {
      this.spread = sp;
      this.placeSpread();
      this.sky.scale.set(this.skyK * (1 + R.sky.zoom * sp));
    }
    this.wheel.update(dt, t);
    // clouds drift
    this.clouds.forEach((c, i) => (c.pivot.x = R.clouds.swing * Math.sin((t / (R.clouds.period - i)) * Math.PI)));
    this.turboTop.visible = this.ui.visible;
    this.turboTop.alpha = this.ui.alpha;
    this.turbo.place(this.wheel.root.x, this.wheel.root.y, this.wheel.ro * this.wheel.root.scale.x, this.show);
    this.turbo.update(S, t, dt, W, this.L.height);
    this.backBtn.renderable = !this.turbo.plaqueUp;
    // «ОКНО ОТКРЫТО» once the room is shown (the portal's light gone, the UI in) and nothing covers it
    if (this.openSteps.length) runAhead(this.openSteps);
    else if (this.openNow && this.openReady && this.ui.alpha >= 1 && !this.win && !overlayOpen()) this.openWindow();
    else if (this.rulesQ.length) {
      // not under a spin or a window's own motion, nor while «ОКНО ОТКРЫТО» waits to come (its first frames had this work in them)
      if (!this.openNow && !this.busy && !S.spinning && !this.win && (!this.opening || this.opening.resting)) runAhead(this.rulesQ);
    } else if (this.helpNow && this.canHelp()) {
      this.helpNow = false;
      markRoomIntroDone();
      void openRoomRules();
    }
    // once all is made and the room rests: what it is going to show stays (its windows, the way home, a video's chest, two pages of small pictures)
    if (!this.alone && !this.rulesQ.length && this.quiet() && !this.opening) {
      this.alone = true;
      park(this.root, { bundles: [...SHARED, "room", "night"], sources: [...openPages(2), ...roomRulesSources()] }); // frame-ok: once, in the first quiet frame
    }
    this.opening?.update(t);
    const waiting = !this.opening && !this.openNow && !this.busy && !S.spinning && !this.win && !this.grab.held && z < playLook.swipe.zMax && this.ui.alpha > playLook.swipe.fadeIn;
    // no hint over a sheet, the win window or a scene change
    const covered = !!this.win || !!this.opening || overlayOpen();
    if (covered) {
      this.swipeHint.hold(t);
      this.tapHint.hold();
    }
    this.swipeHint.update(t, waiting && !covered);
    this.wallet.live(t);
    // the sapphire swells while the wheel waits for a tap
    this.wheel.hubPulse = waiting ? R.hub.pulse * (0.5 - 0.5 * Math.cos((t / R.hub.period) * Math.PI * 2)) : 0;
    if (!covered) this.tapHint.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
  };

  private makeWindow(): void {
    const chip = this.wallet.second, at = () => chip.toGlobal({ x: chip.w / 2, y: HL.starsChip.h / 2 });
    this.openReady = new WindowOpened({ days: getWithdraw().days, target: at, flash: () => this.flashStars(at()), fx: this.front });
    this.openReady.place(this.L);
    this.openSteps = this.openReady.steps();
  }

  private openWindow(): void {
    const o = (this.opening = this.openReady!);
    this.openNow = false;
    this.openReady = null;
    this.root.addChildAt(o, this.root.getChildIndex(this.front));
    void o.play().then(() => {
      if (this.opening !== o) return;
      this.opening = null;
      if (this.spinAfter && !this.gone) void this.spin(0, true);
      this.spinAfter = false;
    });
  }

  /** the stars chip flashes once: a gold light over it, a few sparks */
  private flashStars(p: { x: number; y: number }): void {
    const F = withdrawLook.open.flash, g = new Sprite(glow());
    g.anchor.set(0.5);
    g.blendMode = "add";
    g.tint = palette[F.tint];
    g.position.set(p.x, p.y);
    g.width = g.height = F.glow;
    const k = g.scale.x;
    this.root.addChild(g);
    gsap.fromTo(g, { alpha: 1 }, { alpha: 0, duration: F.duration, ease: ease.out, onComplete: () => g.destroy() });
    gsap.fromTo(g.scale, { x: k, y: k }, { x: k * F.bump, y: k * F.bump, duration: F.duration, ease: ease.out });
    sparks(this.front, p.x, p.y, F.sparks);
    accent("collect");
    haptic("tick");
  }

  /** (x, y) of the screen is on the sapphire in the hub (at least an 88 px target) */
  private onHub(x: number, y: number): boolean {
    const r = Math.max(R.hub.tapMin, R.hub.tap * this.st.s);
    return this.wheel.S.z < playLook.swipe.zMax && Math.hypot(x - this.wheel.root.x, y - this.wheel.root.y) <= r;
  }

  /** The owner's practice: a tap on a sector of the waiting wheel picks it (another tap on it: chance again). */
  private pickAt(at: { x: number; y: number }): void {
    if (this.busy || this.wheel.S.spinning || this.win || this.opening || this.openNow) return;
    const i = this.wheel.sectorAt(at);
    if (i === null) return;
    this.wheel.pick = pickSector("room", i) ?? -1;
    accent(this.wheel.pick < 0 ? "back" : "sparkle");
    if (this.wheel.pick >= 0) sfx("glow", 0, studio.room.gain, 1, studio.room.side);
    haptic("tick");
  }

  /** The finger is on the sapphire: heard at once, if its lift is going to spin. */
  private press(): boolean {
    if (this.busy || this.wheel.S.spinning || this.win || this.opening || this.openNow || telegramOnly() || this.noKey()) return false;
    sfx("press");
    return true;
  }
  private noKey(): boolean {
    return getWallet().keys <= 0 && !spinsForNothing() && !roomSpinLost();
  }

  /** a press on the button or a throw of the rim (`flick`: its speed; `pressed`: the press has been heard already) */
  private async spin(flick = 0, pressed = false): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win || this.opening || this.openNow) return;
    if (telegramOnly()) {
      if (this.grab.release()) this.grab.settle();
      void openTelegramOnly("room");
      return;
    }
    if (this.noKey()) {
      if (this.grab.release()) this.grab.settle();
      haptic("error");
      sfx("deny");
      void openNoKey();
      return;
    }
    this.busy = true;
    if (flick) sfx("swing", soundLook.wheel.thrown);
    else if (!pressed) sfx("press");
    let again = false, lost = false;
    const s = this.st.s, Sp = R.spin;
    try {
      this.asked++;
      const r = await roomSpin();
      if (r.res) gameStarted("room", false);
      void winDuring(this.winInfo(r.prize), s, "room").catch(() => undefined);
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.grab.release() || flick;
      // the wallet and the arrow step aside while the wheel turns; the lamp says «УДАЧИ!»
      gsap.to([this.backBtn, this.hud], { alpha: 0, ...Sp.ui });
      this.backBtn.eventMode = this.help.eventMode = "none";
      const sp = startSpin(this.wheel, this.turbo, this.tapHint, this.fx, this.front, {
        hub: () => ({ x: this.wheel.root.x, y: this.wheel.root.y }),
        ui: this.ui,
      }, r.index, flick);
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      const p = this.wheel.prizePoint(r.index), root = this.wheel.root;
      const sx = root.x + p.x * root.scale.x, sy = root.y + p.y * root.scale.y;
      await land(this.wheel, r.index, r.prize, this.fx, { x: sx, y: sy });
      gameEnded("room", r.prize.kind);
      again = await this.showWin(r.index, r.prize);
      // the entry's request was lost and this spin started the window of the withdrawal: its moment comes now
      if (r.opened && !this.gone) {
        this.openNow = true;
        this.makeWindow();
      }
    } catch (e) {
      gameLeft("room"); // a spin the server took that did not reach its prize
      endShow();
      if (this.grab.release()) this.grab.settle();
      this.turbo.show(false);
      if (e instanceof ApiError && e.code === "no_keys") {
        sfx("deny");
        void openNoKey();
      }
      else if (!(e instanceof ApiError && e.code === "busy")) {
        if (!(e instanceof ApiError)) console.error(e);
        noticeError(e);
        lost = true;
      }
    } finally {
      this.spinCtl = null;
      gsap.to([this.backBtn, this.hud], { alpha: 1, ...Sp.ui });
      this.backBtn.eventMode = this.help.eventMode = "static";
      this.sync();
      this.busy = false;
    }
    if (lost) void this.comeBack();
    // «КРУТИТЬ ЕЩЁ»: the next spin once this one has fully ended, and after the window of the withdrawal when it opens now
    if (again && this.openNow) this.spinAfter = true;
    else if (again || dev("auto") === "room") void this.spin(0, again);
  }

  /** The answer of a spin was lost: the keys and stars are read again as soon as the server is back, and a spin it made is played as any
   *  other (its key is gone and the stars are in: a player read «Нужен ключ» and never heard of the prize) */
  private async comeBack(): Promise<void> {
    if (!(await untilBack(() => this.gone || this.busy)) || roomSpinLost() !== "made") return;
    if (activeScene()?.id === this.id && !navBusy() && !overlayOpen()) void this.spin();
  }

  private winInfo = (prize: Prize): WinInfo => ({ prize, total: getWallet().stars, room: true });
  /** The window of the prize on the sector `index`; true: «КРУТИТЬ ЕЩЁ». */
  private async showWin(index: number, prize: Prize): Promise<boolean> {
    const st = this.st, root = this.wheel.root, Sp = R.spin;
    take(this.wheel);
    this.turbo.show(false);
    // the hero starts exactly as the cell draws the prize (its origin, size and turn): the hand-over does not jump
    const at = this.wheel.prizeAt(index);
    const from = { x: (root.x + at.x * root.scale.x - st.x) / st.s, y: (root.y + at.y * root.scale.y - st.y) / st.s, s: (at.k * root.scale.x) / st.s, rot: at.rot, rig: true };
    const win = new WinWindow(this.winInfo(prize), this.L.width, this.L.height, from, st.s);
    this.win = win;
    // Back closes the window (as its cross does), it does not leave the room
    pushOverlay("modal", "roomWin", () => win.close("close"));
    this.winLayer.addChild(win.dark, win.root);
    gsap.to(this.wheel.root, Sp.wheelDim);
    gsap.to(this.under, { v: 0, duration: HL.prize.underOut.duration, delay: HL.prize.underOut.delay, overwrite: true });
    const act = await win.result;
    popOverlay("roomWin");
    win.dispose();
    this.win = null;
    giveBack(this.wheel);
    // overwrite: a window closed at once must not let its dim (it starts late) come after this
    gsap.to(this.wheel.root, { ...Sp.wheelBack, overwrite: true });
    gsap.to(this.under, { v: 1, duration: HL.prize.back, overwrite: true });
    await settleBack(this.wheel.S, this.wheel.g.n);
    return act === "again";
  }
  /** The owner's list of screens: the wheel stands on the sector and its window opens. */
  private async stagedWin(index: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    let again = false;
    // the wallet and the arrow are away, as after a spin
    gsap.to([this.backBtn, this.hud], { alpha: 0, ...R.spin.ui });
    this.backBtn.eventMode = this.help.eventMode = "none";
    try {
      this.wheel.S.theta = index * this.wheel.g.step;
      again = await this.showWin(index, getRoom()[index]);
    } finally {
      gsap.to([this.backBtn, this.hud], { alpha: 1, ...R.spin.ui });
      this.backBtn.eventMode = this.help.eventMode = "static";
      this.busy = false;
    }
    if (again) void this.spin(0, true);
  }

  leave(): void {
    for (const s of this.stops.splice(1)) s();
    // the room stays built: its big pictures go off the graphics card till the next way in (core/nav.ts brings them back, `upload`)
    const over = activeScene()?.root;
    if (over && over !== this.root) park(over, { bundles: SHARED, sources: openPages(Infinity) }, this.root);
    release("win", "room");
  }

  dispose(): void {
    for (const s of this.stops) s();
    this.stops = [];
    gsap.killTweensOf(this.under);
    this.swipeHint.dispose();
    this.tapHint.dispose();
    this.turbo.dispose();
    this.wheel.dispose();
    release("night", "room");
    release("room", "room");
    this.rulesQ.length = 0;
    dropRoomRules();
    this.root.destroy({ children: true, context: true });
  }
}
