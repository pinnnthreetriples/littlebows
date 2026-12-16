// THE SECRET ROOM: the night wheel (its own pictures, wheelLook.night; docs/ROOM-NIGHT.md) on its stand under the
// night sky with the podium and clouds drifting over the floor (no title ribbon: the wheel has its room; owner
// 2026-12-15). It is the game's wheel in the night's rim, hub, pointer and stand, and it plays exactly as the game does
// (games/wheel/round.ts): tap the sapphire in its centre (a hand shows it), press «КРУТИТЬ» under it or grab the rim and
// throw it; the lamp says «УДАЧИ!», then ЖМИ! → ЕЩЁ! →
// ДАВАЙ! while taps pump the turbo to its salute. One key = one spin; the prize is stars. It is reached through the door on the home (scenes/homeDoor.ts): the door flies to the centre, its leaves open
// and the blue tunnel (fx/portal.ts) carries the player in; the room waits under it.
import gsap from "gsap";
import { Container, Rectangle, Sprite } from "pixi.js";
import type { Scene, Show } from "../core/nav";
import { back, popOverlay, pushOverlay } from "../core/nav";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic } from "../core/telegram";
import { acquire, isLoaded, release, tex } from "../core/assets";
import { clamp01 } from "../fx/curves";
import { roomLook } from "../design/parts/room";
import { playLook } from "../design/parts/play";
import { haloNight, rays as raysTex, vignette } from "../fx/textures";
import { homeLook as HL } from "../design/parts/home";
import { backHome, roomSide } from "../fx/portal";
import { Emitter } from "../fx/particles";
import { capsule } from "../ui/pixi/frames";
import { probeHook } from "../core/probe";
import { ValueChip, rowRight } from "../ui/pixi/chip";
import { legibleScale, pic } from "../ui/pixi/kit";
import { Sticker } from "../ui/pixi/sticker";
import { num, t as tr } from "../services/i18n";
import { getRoom, getWallet, onWallet, refresh, roomSpin } from "../services/game";
import { ApiError, wording } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { K0 } from "../games/wheel/geometry";
import { camera, settleBack, type Spin } from "../games/wheel/spin";
import { land, startSpin, giveBack, take, tickFast, wireTurbo } from "../games/wheel/round";
import { wheelLook } from "../design/parts/wheel";
import { WinWindow } from "../games/wheel/win";
import { TurboFx } from "../games/wheel/turbo";
import { Grab, HubHint, overlayOpen, TapHint } from "../games/wheel/play";
import { FingerTrail } from "../games/wheel/trailLine";
import { LampButton } from "../ui/pixi/lampButton";
import { backArrow } from "../ui/pixi/back";
import { openNoKey } from "../screens/sheets";
import { toast } from "../ui/dom/toast";
import { onCancel } from "../core/pointer";

export function roomScene(): Scene {
  return new Room();
}

const R = roomLook.scene;

class Room implements Scene {
  id = "room";
  budget = "spin" as const;
  root = new Container({ label: "room" });
  private sky = new Sprite();
  private clouds: Sprite[] = [];
  private wheel!: WheelView;
  private ui = new Container({ label: "roomUI" });
  /** the game's light behind the wheel (glow and two ray fans) and the shade that grows with the tension */
  private burst = new Container({ label: "burst" });
  private burstGlow = new Sprite();
  private burstRays: Sprite[] = [];
  private vig = new Sprite();
  private backBtn = backArrow(() => back());
  private hud = new Container({ label: "hud" });
  private keysN!: ValueChip;
  private starsN!: ValueChip;
  private turbo = new TurboFx(true);
  /** the turbo button over all of the turbo's light and particles (as in the game) */
  private turboTop = new Container({ label: "turboTop" });
  private grab!: Grab;
  private grabPad = new Container({ label: "grabPad" });
  /** the hand that pokes the sapphire (the stone in the hub is the button) */
  private hubHint!: HubHint;
  /** the white line behind the player's finger on the wheel (trailLine.ts) */
  private finger!: FingerTrail;
  private tapHint = new TapHint();
  /** «КРУТИТЬ» under the wheel, with its key badge (a newbie found the throw alone, without a button) */
  private spinBtn!: LampButton;
  /** a finger that came down on the hub: where, to tell a tap from a drag */
  private hubDown: { x: number; y: number } | null = null;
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
  private hudAt = { x: 0, y: 0 };
  private backAt = { x: 0, y: 0 };
  private spread = 0;
  private lunging = false;
  private skyK = 1;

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
    this.wheel = new WheelView(getRoom(), { night: true, pedestal: 1, onTick: (sp) => tickFast(sp) && haptic("tick") });
    this.wheel.root.addChildAt(this.turbo.streaks, 2);
    this.hubHint = new HubHint();
    this.finger = new FingerTrail(this.wheel.rb);
    this.wheel.root.addChild(this.hubHint, this.finger.view);
    // the wallet: keys and stars
    const Hd = R.hud;
    // two chips that grow with their numbers (ui/pixi/chip.ts), ending where the stars chip of its design width ends
    const mkCap = (art: "nt_key" | "nw_star_big", w: number) => {
      const n = new ValueChip({ h: Hd.h, minW: Hd.w, numL: Hd.numL, tone: { ...Hd.num } });
      const ic = pic(art, w);
      ic.position.set(Hd.iconX, Hd.cy);
      n.addChild(ic);
      return n;
    };
    this.keysN = mkCap("nt_key", Hd.keyIcon);
    this.starsN = mkCap("nw_star_big", Hd.starIcon);
    const row = () => rowRight([this.keysN, this.starsN], Hd.chipGap, Hd.w);
    this.keysN.onResize = this.starsN.onResize = row;
    row();
    this.hud.addChild(this.keysN, this.starsN);
    // a finger on the wheel: the pad under the UI takes it (the wallet and the arrow sit above)
    this.grabPad.eventMode = "static";
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => !this.busy && !this.wheel.S.spinning && !this.win && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y, r: this.wheel.ro * this.wheel.root.scale.x, s: this.st.s, u: this.wheel.root.scale.x }),
      onThrow: (v) => void this.spin(v),
      onTouch: () => undefined,
      trail: this.finger,
    });
    this.grabPad.on("pointerdown", (e) => {
      this.hubHint.seen(performance.now() / 1000);
      // during the cruise a tap anywhere pumps the turbo (the prize is decided already); a press on the sapphire springs
      // the wheel and spins it when the finger lifts there; else a press on the wheel springs it (lighter when the
      // finger does not take it), as in the game
      if (this.spinCtl?.tap()) this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
      else if (this.onHub(e.global.x, e.global.y)) {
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
      if (d && Math.hypot(e.global.x - d.x, e.global.y - d.y) <= R.hub.slop && this.onHub(e.global.x, e.global.y)) void this.spin();
      this.grab.up();
    });
    this.grabPad.on("pointerupoutside", () => {
      this.hubDown = null;
      this.grab.up();
    });
    // the wheel is spun by a tap on the sapphire in its centre, «КРУТИТЬ» under it or a throw of the rim
    const SB = R.spinBtn, BG = SB.badge;
    this.spinBtn = new LampButton(tr("wheel.spin"), SB.w, { violet: true, onTap: () => void this.spin() });
    this.spinBtn.label = "roomSpin";
    // one spin costs one key: a key and «×1» on the button's shoulder
    const badge = new Container({ label: "cost" });
    const plate = capsule(BG.w, BG.h);
    plate.position.set(-BG.w / 2, -BG.h / 2);
    const key = pic("nt_key", BG.key);
    key.position.set(BG.keyX - BG.w / 2, 0);
    const one = new Sticker({ text: "×1", style: "num", tone: { ...BG.num } });
    one.position.set(BG.numX - BG.w / 2, 0);
    badge.addChild(plate, key, one);
    badge.position.set(BG.x, BG.y);
    badge.eventMode = "none";
    this.spinBtn.addChild(badge);
    this.ui.addChild(this.grabPad, this.spinBtn, this.tapHint, this.backBtn, this.hud);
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
    this.root.addChild(this.sky, this.clouds[0], this.burst, this.turbo.back, this.wheel.root, this.clouds[1], this.clouds[2], this.vig, this.turbo.edges, this.ui, this.turbo.screen, this.fx, this.front, this.turboTop, this.winLayer);
    wireTurbo(this.turbo, this.wheel);
    this.stops.push(onLayout((l) => this.place(l)));
    this.place(layout());
    onWallet(() => this.sync());
    this.sync();
  }

  private place(l: Layout): void {
    this.L = l;
    const W = l.width, H = l.height;
    const availH = H - l.safe.top - l.safe.bottom;
    const s = Math.min(W / R.stage.w, availH / R.stage.h);
    this.st = { x: (W - R.stage.w * s) / 2, y: l.safe.top + (availH - R.stage.h * s) / 2, s };
    const cover = Math.max(W / this.sky.texture.width, H / this.sky.texture.height) * R.sky.cover;
    this.skyK = cover;
    this.sky.scale.set(cover * (1 + R.sky.zoom * clamp01(this.wheel?.S.z ?? 0)));
    this.sky.position.set(W / 2, H * R.sky.y);
    this.burstGlow.width = this.burstGlow.height = HL.layout.burstSize * s;
    this.burstRays.forEach((ray) => (ray.width = ray.height = HL.layout.burstSize * s));
    this.vig.position.set(W / 2, H * HL.comp.vigY);
    this.vig.width = W * HL.comp.vigW;
    this.vig.height = H * HL.comp.vigH;
    const cy = H - l.safe.bottom;
    this.clouds.forEach((c, i) => {
      const [fx, up] = R.clouds.at[i];
      c.position.set(W * fx, cy - up * s);
      c.scale.set((R.clouds.widths[i] / c.texture.width) * s);
    });
    // right-to-left: the arrow on the right, pointing right; the wallet on the left
    const top = l.safe.top + R.top, BK = playLook.back;
    this.backAt = { x: l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, y: top + BK.edge };
    this.hudAt = { x: l.rtl ? l.margin + R.hud.gap : W - l.margin - R.hud.right, y: top + R.hud.top };
    this.placeSpread();
    this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    this.turbo.meter.position.set(this.st.x + (R.stage.w / 2) * s, this.st.y + R.meterY * s);
    this.turbo.meter.scale.set(s);
    this.spinBtn.position.set(this.st.x + (R.stage.w / 2) * s, this.st.y + R.spinBtn.y * s);
    this.spinBtn.scale.set(legibleScale(s, this.spinBtn.word.style.size));
    this.tapHint.position.set(this.st.x + playLook.tap.x * s, this.st.y + playLook.tap.y * s);
    this.tapHint.scale.set(s);
    this.winLayer.position.set(this.st.x, this.st.y);
    this.winLayer.scale.set(s);
    this.grabPad.hitArea = new Rectangle(0, 0, W, H);
  }

  /** the wallet and the arrow step away from the centre with the camera's lunge */
  private placeSpread(): void {
    const CL = HL.camera.lunge, sp = this.spread, rtl = this.L.rtl ? -1 : 1;
    this.backBtn.position.set(this.backAt.x + CL.spread.back[0] * sp * rtl, this.backAt.y + CL.spread.back[1] * sp);
    this.hud.position.set(this.hudAt.x + CL.spread.hud[0] * sp * rtl, this.hudAt.y + CL.spread.hud[1] * sp);
  }

  private sync(): void {
    if (!this.built) return;
    const w = getWallet();
    this.keysN.text = num(w.keys);
    this.starsN.text = num(w.stars);
  }

  /** the wheel's arrival through the portal: its scale on top of the camera's */
  private arrive = { k: 1 };

  enter(params?: unknown): void {
    this.stops.push(onFrame(this.frame));
    // the checks: where the sapphire (its tap radius) and the button under the wheel are
    probeHook("roomHub", () => {
      const b = this.spinBtn.getBounds();
      return { x: this.wheel.root.x, y: this.wheel.root.y, r: Math.max(R.hub.tap * this.st.s, R.hub.tapMin), btn: { x: b.x, y: b.y, w: b.width, h: b.height } };
    });
    probeHook("roomSpinShow", () => ({
      camSettled: camera.settled, z: this.wheel.S.z, meterVisible: this.turbo.state.visible, meterAlive: !this.turbo.state.spent, asked: this.asked,
      hands: [this.hubHint, this.tapHint].some((h) => h.visible && h.alpha > playLook.swipe.shown),
      trail: this.finger.view.visible, trailHead: this.finger.head, wheel: { x: this.wheel.root.x, y: this.wheel.root.y },
    }));
    this.stops.push(() => probeHook("roomHub", null), () => probeHook("roomSpinShow", null));
    this.wheel.S.z = 0;
    // the portal (fx/portal.ts) borrows the wheel and the UI while the room is shown; coming in through it, the room
    // waits under its tunnel, which lets it in
    const incoming = !!(params as { portal?: boolean } | undefined)?.portal;
    this.stops.push(roomSide({ ui: this.ui, wheel: this.wheel.root, arrive: this.arrive, fx: this.fx }, incoming));
    this.frame(0, performance.now());
  }

  /** the way home: back through the portal (once its pictures are in), else the shared transition */
  outro(to: Scene): Show | null {
    return to.id === "home" && isLoaded("portal") ? backHome(this.L.width, this.L.height) : null;
  }

  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    const W = this.L.width;
    const s = this.st.s;
    const S = this.wheel.S;
    const z = Math.max(0, S.z);
    // the wheel: idle in the middle, comes closer while spinning (the game's camera)
    const C = R.camera;
    // idle, the whole rim stays `edge` px inside the screen's sides (the night rim is wide); the camera comes in from there
    const out = Math.min(K0 * s * C.k, (W - 2 * C.edge) / (2 * this.wheel.ro)), inK = s * C.k;
    // the main wheel's shake and punch
    const SH = HL.shake;
    const shX = S.shake * SH.ampX * Math.sin(SH.freqX * t) * s, shY = S.shake * SH.ampY * Math.sin(SH.freqY * t + SH.phaseY) * s;
    this.wheel.root.position.set(W / 2 + shX, this.st.y + (C.y0 + (C.y1 - C.y0) * S.z) * s + shY);
    this.wheel.root.scale.set((out + (inK - out) * S.z) * (1 + C.tense * S.tense + S.punch) * this.arrive.k);
    // the light behind the wheel turns as the main wheel's; the shade grows with the tension
    this.burst.position.set(W / 2, this.wheel.root.y);
    this.burstRays[0].rotation = (t / HL.life2.rays1S) * Math.PI * 2;
    this.burstRays[1].rotation = HL.life.ray2Phase - (t / HL.life2.rays2S) * Math.PI * 2;
    this.burst.alpha = this.arrive.k;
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
    this.turbo.place(this.wheel.root.x, this.wheel.root.y, this.wheel.ro * this.wheel.root.scale.x, W, this.L.height);
    this.turbo.update(S, t, dt, W, this.L.height);
    this.backBtn.renderable = !this.turbo.plaqueUp;
    const waiting = !this.busy && !S.spinning && !this.win && !this.grab.held && z < playLook.swipe.zMax && this.ui.alpha > playLook.swipe.fadeIn;
    // no hint over a sheet, the win window or a scene change
    const covered = !!this.win || overlayOpen();
    if (covered) {
      this.hubHint.hold(t);
      this.tapHint.hold();
    }
    this.hubHint.update(t, waiting && !covered);
    this.finger.update(now);
    // the sapphire swells while the wheel waits for a tap
    this.wheel.hubPulse = waiting ? R.hub.pulse * (0.5 - 0.5 * Math.cos((t / R.hub.period) * Math.PI * 2)) : 0;
    if (!covered) this.tapHint.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
  };

  /** (x, y) of the screen is on the sapphire in the hub (at least an 88 px target) */
  private onHub(x: number, y: number): boolean {
    const r = Math.max(R.hub.tapMin, R.hub.tap * this.st.s);
    return this.wheel.S.z < playLook.swipe.zMax && Math.hypot(x - this.wheel.root.x, y - this.wheel.root.y) <= r;
  }

  /** a press on the button or a throw of the rim (`flick`: its speed) */
  private async spin(flick = 0): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    if (getWallet().keys <= 0) {
      if (this.grab.release()) this.grab.settle();
      haptic("error");
      void openNoKey();
      return;
    }
    this.busy = true;
    let again = false;
    const s = this.st.s, Sp = R.spin;
    try {
      this.asked++;
      const r = await roomSpin();
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.grab.release() || flick;
      // the wallet and the arrow step aside while the wheel turns; the lamp says «УДАЧИ!»
      gsap.to([this.backBtn, this.hud, this.spinBtn], { alpha: 0, ...Sp.ui });
      this.backBtn.eventMode = this.spinBtn.eventMode = "none";
      const sp = startSpin(this.wheel, this.turbo, this.tapHint, this.fx, this.front, {
        hub: () => ({ x: this.wheel.root.x, y: this.wheel.root.y }),
        burst: () => ({ x: this.st.x + (R.stage.w / 2) * s, y: this.st.y + R.turboY * s }),
        width: () => this.L.width,
        ui: this.ui,
      }, r.index, flick);
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      const S = this.wheel.S;
      const p = this.wheel.prizePoint(r.index), root = this.wheel.root;
      const sx = root.x + p.x * root.scale.x, sy = root.y + p.y * root.scale.y;
      await land(this.wheel, r.index, r.prize, this.fx, { x: sx, y: sy });
      const st = this.st;
      take(this.wheel, r.prize);
      this.turbo.show(false);
      const win = new WinWindow({ prize: r.prize, total: getWallet().stars, againCost: { keys: getWallet().keys } }, this.L.width, this.L.height, { x: (sx - st.x) / st.s, y: (sy - st.y) / st.s, s: (root.scale.x * this.wheel.g.iconK) / st.s }, st.s);
      this.win = win;
      // Back closes the window (as its cross does), it does not leave the room
      pushOverlay("modal", "roomWin", () => win.close("close"));
      this.winLayer.addChild(win.dark, win.root);
      gsap.to(this.wheel.root, Sp.wheelDim);
      const act = await win.result;
      popOverlay("roomWin");
      win.dispose();
      this.win = null;
      giveBack(this.wheel);
      gsap.to(this.wheel.root, Sp.wheelBack);
      await settleBack(S, this.wheel.g.n);
      again = act === "again";
    } catch (e) {
      if (this.grab.release()) this.grab.settle();
      this.turbo.show(false);
      if (e instanceof ApiError && e.code === "no_keys") void openNoKey();
      else if (!(e instanceof ApiError && e.code === "busy")) {
        if (!(e instanceof ApiError)) console.error(e);
        toast(wording(e));
        // the server may have spun and only the answer was lost: the keys and stars are read again
        void refresh().catch(() => undefined);
      }
    } finally {
      this.spinCtl = null;
      gsap.to([this.backBtn, this.hud, this.spinBtn], { alpha: 1, ...Sp.ui });
      this.backBtn.eventMode = this.spinBtn.eventMode = "static";
      this.sync();
      this.busy = false;
    }
    // «КРУТИТЬ ЕЩЁ»: the next spin once this one has fully ended
    if (again) void this.spin();
  }

  leave(): void {
    for (const s of this.stops.splice(1)) s();
    release("win", "room");
  }

  dispose(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.hubHint.dispose();
    this.finger.dispose();
    this.tapHint.dispose();
    this.turbo.dispose();
    this.wheel.dispose();
    release("night", "room");
    release("room", "room");
    this.root.destroy({ children: true, context: true });
  }
}
