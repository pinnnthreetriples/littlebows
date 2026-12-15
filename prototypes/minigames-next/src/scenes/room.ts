// THE SECRET ROOM: the night wheel (its own pictures, wheelLook.night; docs/ROOM-NIGHT.md) on its stand under the
// night sky with the podium, clouds drifting over the floor, the «СЕКРЕТНАЯ КОМНАТА» title over the crown (owner
// 2026-12-14). It is the game's wheel in the night's rim, hub, pointer and stand, and it plays exactly as the game does
// (games/wheel/round.ts): tap the sapphire in its centre (a hand shows it), press «КРУТИТЬ» under it or grab the rim and
// throw it; the lamp says «УДАЧИ!», then ЖМИ! → ЕЩЁ! →
// ДАВАЙ! while taps pump the turbo to its salute. One key = one spin; the prize is stars. It is reached through the door on the home (HomeDoor below): the door flies to the centre, its leaves open
// and a passage of light carries the player in; the room starts under that light and lets it go.
import gsap from "gsap";
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import type { Scene, Show } from "../core/nav";
import { back, popOverlay, pushOverlay } from "../core/nav";
import { layers } from "../core/app";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic } from "../core/telegram";
import { acquire, isLoaded, release, tex } from "../core/assets";
import { ease, palette } from "../design/tokens";
import { roomLook } from "../design/parts/room";
import { playLook } from "../design/parts/play";
import { haloNight, glow as glowTex, rays as raysTex, vignette } from "../fx/textures";
import { homeLook as HL } from "../design/parts/home";
import { Passage, takePassage } from "../fx/passage";
import { portalLook } from "../design/parts/portal";
import { backHome, roomSide, type DoorSpot } from "../fx/portal";
import { Emitter, sparks } from "../fx/particles";
import { capsule } from "../ui/pixi/frames";
import { probeHook } from "../core/probe";
import { ValueChip, rowRight } from "../ui/pixi/chip";
import { legibleScale, pic, pressable } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { Ribbon } from "../ui/pixi/ribbon";
import { num, t as tr } from "../services/i18n";
import { getRoom, getWallet, onWallet, refresh, roomSpin } from "../services/game";
import { ApiError, wording } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { K0 } from "../games/wheel/geometry";
import { settleBack, type Spin } from "../games/wheel/spin";
import { land, startSpin, giveBack, take, tickFast, wireTurbo } from "../games/wheel/round";
import { wheelLook } from "../design/parts/wheel";
import { WinWindow } from "../games/wheel/win";
import { TurboFx } from "../games/wheel/turbo";
import { Grab, HubHint, TapHint } from "../games/wheel/play";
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
  private title!: Ribbon;
  private turbo = new TurboFx(true);
  /** the turbo button over all of the turbo's light and particles (as in the game) */
  private turboTop = new Container({ label: "turboTop" });
  private grab!: Grab;
  private grabPad = new Container({ label: "grabPad" });
  /** the hand that pokes the sapphire (the stone in the hub is the button) */
  private hubHint!: HubHint;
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
    this.wheel.root.addChild(this.hubHint);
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
    // a finger on the wheel: the pad under the UI takes it (the dome, the wallet and the arrow sit above)
    this.grabPad.eventMode = "static";
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => !this.busy && !this.wheel.S.spinning && !this.win && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y, r: this.wheel.ro * this.wheel.root.scale.x, s: this.st.s }),
      onThrow: (v) => void this.spin(v),
      onTouch: () => undefined,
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
    // the title; the wheel is spun by a tap on the sapphire in its centre, «КРУТИТЬ» under it or a throw of the rim
    const B = R.bottom;
    this.title = new Ribbon(tr("room.title"), B.ribbon.tone);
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
    this.ui.addChild(this.grabPad, this.title, this.spinBtn, this.tapHint, this.backBtn, this.hud);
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
    this.sky.scale.set(cover);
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
    this.backBtn.position.set(l.rtl ? W - l.margin - BK.edge : l.margin + BK.edge, top + BK.edge);
    this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    this.hud.position.set(l.rtl ? l.margin + R.hud.gap : W - l.margin - R.hud.right, top + R.hud.top);
    const B = R.bottom;
    // its word never under legible.px: on a short window the ribbon grows past the stage's share
    const rk = legibleScale(B.ribbon.k * Math.min(1, s * B.titleK), this.title.title.style.size);
    this.title.scale.set(rk);
    this.title.position.set(W / 2 - (B.ribbon.w * rk) / 2, Math.max(this.st.y + B.titleY * s, top + B.titleMin) - B.ribbon.mid * rk);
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
    this.stops.push(() => probeHook("roomHub", null));
    this.wheel.S.z = 0;
    // the portal (fx/portal.ts) borrows the wheel and the UI while the room is shown; coming in through it, the room
    // waits under its tunnel, which lets it in
    const incoming = !!(params as { portal?: boolean } | undefined)?.portal;
    this.stops.push(roomSide({ ui: this.ui, wheel: this.wheel.root, arrive: this.arrive, fx: this.fx }, incoming));
    if (incoming) {
      this.frame(0, performance.now());
      return;
    }
    // the passage of light lets the player go (old wheel/night.js arrive): the room was under it from the first frame,
    // its glow sinks into the heart of the wheel
    const Po = R.portal;
    const passage = takePassage() ?? this.root.addChild(new Passage(this.L.width, this.L.height, true));
    this.frame(0, performance.now());
    passage.leave(this.wheel.root.x, this.wheel.root.y);
    gsap.from(this.ui, { alpha: 0, ...Po.uiIn });
    gsap.from(this.wheel.root.scale, { x: Po.wheelIn.from, y: Po.wheelIn.from, duration: Po.wheelIn.duration, delay: Po.wheelIn.delay, ease: Po.wheelIn.ease });
    sparks(this.fx, this.L.width / 2, this.L.height * Po.sparks.y, Po.sparks.n, Po.sparks.k);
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
    this.vig.alpha = S.tense * HL.life2.vigTense;
    this.wheel.update(dt, t);
    // clouds drift
    this.clouds.forEach((c, i) => (c.pivot.x = R.clouds.swing * Math.sin((t / (R.clouds.period - i)) * Math.PI)));
    this.turboTop.visible = this.ui.visible;
    this.turboTop.alpha = this.ui.alpha;
    this.turbo.place(this.wheel.root.x, this.wheel.root.y, this.wheel.ro * this.wheel.root.scale.x, W, this.L.height);
    this.turbo.update(S, t, dt, W, this.L.height);
    this.backBtn.renderable = !this.turbo.plaqueUp;
    const waiting = !this.busy && !S.spinning && !this.win && !this.grab.held && z < playLook.swipe.zMax && this.ui.alpha > playLook.swipe.fadeIn;
    this.title.update(t);
    this.hubHint.update(t, waiting);
    // the sapphire swells while the wheel waits for a tap
    this.wheel.hubPulse = waiting ? R.hub.pulse * (0.5 - 0.5 * Math.cos((t / R.hub.period) * Math.PI * 2)) : 0;
    this.tapHint.update(t, S.z);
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
      const r = await roomSpin();
      // a throw glided on while the server answered: the spin goes on from the speed it has now
      flick = this.grab.release() || flick;
      // the title, the wallet and the arrow step aside while the wheel turns; the lamp says «УДАЧИ!»
      gsap.to([this.backBtn, this.title, this.hud, this.spinBtn], { alpha: 0, ...Sp.ui });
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
      gsap.to([this.backBtn, this.title, this.hud, this.spinBtn], { alpha: 1, ...Sp.ui });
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
    this.tapHint.dispose();
    this.turbo.dispose();
    this.wheel.dispose();
    release("night", "room");
    release("room", "room");
    this.root.destroy({ children: true, context: true });
  }
}

/** How far under its place the home's door reaches, in its own units: its frame or its key plate, whichever is lower
 * (the glow around them is light, not a part; its bob only lifts it). */
export function doorFoot(): number {
  const L = roomLook.door.layout;
  return Math.max(L.plate.y + L.plate.h, (L.frame.h - L.pivot.y) * L.restScale);
}

/** The small door on the home and the flight through it (old shell/door.js). Built once the room bundle is in. */
export class HomeDoor extends Container implements DoorSpot {
  private glow = new Sprite(haloNight());
  private frame!: Sprite;
  private box = new Container({ label: "doorBox" });
  /** the door picture in its own pixels (design/parts/portal.ts), scaled into the box's 300 × 374 */
  private art = new Container({ label: "doorArt" });
  private leaves: Sprite[] = [];
  /** a leaf's own width scale (shut) */
  private leafK = 1;
  private hole = new Container({ label: "hole" });
  private holeHalo = new Sprite(haloNight());
  private seam = new Sprite(glowTex());
  private plate = new Container({ label: "keyPlate" });
  private plateKey: Sprite;
  private count: Sticker;
  /** big: the pictures for a door shown large (the first-key scene); the home's own door is small */
  constructor(onTap: () => void, big = false) {
    super({ label: "door" });
    const D = roomLook.door;
    const L = D.layout;
    const P = portalLook.door, O = P.opening;
    const name = (n: "dr2_frame" | "dr2_leaf" | "dr2_lock_ring" | "dr2_lock_star") => tex(big ? n : (`${n}_s` as const));
    const k = L.frame.w / P.frame.w;
    this.art.scale.set(k);
    // the night through the doorway (baked with its arched top), under the two leaves
    const iw = (O.x1 - O.x0) * k, ih = (O.bottom - O.top) * k, ir = O.r * k;
    const inner = atlasPiece(iw, ih, (c) => {
      c.beginPath();
      c.moveTo(0, ih);
      c.lineTo(0, ir);
      c.arc(ir, ir, ir, Math.PI, 0);
      c.lineTo(iw, ih);
      c.closePath();
      c.clip();
      const sky = tex("nb_bg").source.resource as CanvasImageSource & { width: number; height: number };
      const s = Math.max(iw / sky.width, ih / sky.height);
      const sw = sky.width * s, sh = sky.height * s;
      c.drawImage(sky, (iw - sw) / 2, (ih - sh) * L.skyShiftY, sw, sh);
    });
    const sky = new Sprite(inner);
    sky.position.set(O.x0, O.top);
    sky.scale.set(k ** -1);
    this.art.addChild(sky);
    const ov = P.leafOver;
    for (const side of [0, 1]) {
      const lf = new Sprite(name("dr2_leaf"));
      lf.anchor.set(0, 0);
      lf.width = O.cx - O.x0 + ov;
      lf.height = O.bottom - O.top + ov * 2;
      this.leafK = lf.scale.x;
      if (side) lf.scale.x *= -1;
      lf.position.set(side ? O.x1 + ov : O.x0 - ov, O.top - ov);
      this.leaves.push(lf);
      this.art.addChild(lf);
    }
    this.seam.anchor.set(0.5);
    this.seam.tint = palette.cyan1;
    this.seam.blendMode = "add";
    this.seam.position.set(O.cx, (O.top + O.bottom) / 2);
    this.seam.width = L.seam.w / k;
    this.seam.height = O.bottom - O.top;
    const frame = new Sprite(name("dr2_frame"));
    this.frame = frame;
    frame.width = P.frame.w;
    frame.height = P.frame.h;
    this.holeHalo.anchor.set(0.5);
    this.holeHalo.width = this.holeHalo.height = L.hole.halo / k;
    this.holeHalo.blendMode = "add";
    const ring = new Sprite(name("dr2_lock_ring"));
    const star = new Sprite(name("dr2_lock_star"));
    for (const [s, w] of [[ring, P.lock.ring], [star, P.lock.star]] as const) {
      s.anchor.set(0.5);
      s.width = s.height = w;
    }
    this.hole.addChild(this.holeHalo, ring, star);
    this.hole.position.set(P.lock.x, P.lock.y);
    this.art.addChild(this.seam, this.hole, frame);
    this.box.addChild(this.art);
    this.box.pivot.set(L.pivot.x, L.pivot.y);
    this.box.scale.set(L.restScale);
    this.glow.anchor.set(0.5);
    this.glow.width = this.glow.height = L.glowSize;
    this.glow.blendMode = "add";
    // key count plate
    const cp = capsule(L.plate.w, L.plate.h);
    this.plateKey = pic("nt_key", L.plate.keyPic);
    this.plateKey.position.set(L.plate.keyX, L.plate.keyY);
    this.count = new Sticker({ text: "0", style: "gold", tone: { ...L.countTone } });
    this.count.position.set(L.plate.countX, L.plate.countY);
    this.plate.addChild(cp, this.plateKey, this.count);
    this.plate.position.set(L.plate.x, L.plate.y);
    this.addChild(this.glow, this.box, this.plate);
    pressable(this, onTap, { scale: L.press.scale, hit: { ...L.press.hit } });
  }
  /** the checks (home's `homeRects`): the door's frame and its key plate on the screen, without the glow around them */
  bodies(): { door: Rectangle; keys: Rectangle } {
    return { door: this.frame.getBounds().rectangle, keys: (this.plate.children[0] as Container).getBounds().rectangle };
  }
  /** the frame's centre on the screen and its scale (frame picture px → screen px) */
  frameAt(): { x: number; y: number; k: number } {
    const F = portalLook.door.frame;
    const p = this.art.toGlobal({ x: F.w / 2, y: F.h / 2 });
    return { x: p.x, y: p.y, k: this.art.worldTransform.a };
  }
  /** the door with its key plate on the screen (the tutorial lights this) */
  spot(): { x: number; y: number; w: number; h: number } {
    const a = this.box.getBounds(), b = this.plate.getBounds();
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, w: Math.max(a.x + a.width, b.x + b.width) - x, h: Math.max(a.y + a.height, b.y + b.height) - y };
  }
  keyAt(): { x: number; y: number; w: number } {
    const p = this.plateKey.getGlobalPosition();
    return { x: p.x, y: p.y, w: this.plateKey.width * this.plate.worldTransform.a };
  }
  showKey(v: boolean): void {
    this.plateKey.visible = v;
  }
  away = false;
  set keys(n: number) {
    this.count.text = num(n);
  }
  /** the first-key scene: the door without its key plate, and where its keyhole is on the screen */
  bare(): void {
    this.plate.visible = false;
    this.eventMode = "none";
  }
  holeAt(): { x: number; y: number } {
    return this.hole.getGlobalPosition();
  }
  /** the keyhole flares as the key turns */
  flare(k: number, duration: number): void {
    gsap.to(this.holeHalo, { alpha: 1, duration, ease: ease.linear });
    gsap.fromTo(this.holeHalo.scale, { x: this.holeHalo.scale.x, y: this.holeHalo.scale.y }, { x: this.holeHalo.scale.x * k, y: this.holeHalo.scale.y * k, duration });
  }
  update(t: number): void {
    const I = roomLook.door.idle;
    this.y = this.baseY - I.bobAmp * (0.5 - 0.5 * Math.cos((t / I.bobPeriod) * Math.PI * 2));
    this.glow.scale.set((roomLook.door.layout.glowSize / this.glow.texture.width) * (1 + I.glowSwell * (0.5 - 0.5 * Math.cos((t / I.glowPeriod) * Math.PI * 2))));
    this.seam.alpha = I.seamAlphaBase + I.seamAlphaAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed));
    this.seam.scale.x = (roomLook.door.layout.seam.w / this.art.scale.x / this.seam.texture.width) * (I.seamWidthBase + I.seamWidthAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed)));
    this.hole.rotation = I.holeTurn * Math.sin(t * I.holeTurnSpeed);
    this.holeHalo.alpha = I.haloAlphaBase + I.haloAlphaAmp * Math.sin(t * I.haloSpeed);
  }
  baseY = 0;
  /** no key: the door shakes */
  knock(): void {
    const K = roomLook.door.knock;
    gsap.fromTo(this.box, { x: K.fromX }, { x: 0, duration: K.duration, ease: K.ease });
  }
  /**
   * The flight: a full-size copy of this door comes to the screen centre on the flight layer, the keyhole flares,
   * the leaves swing open, the door rushes past the camera into a passage of light; resolves when the light covers
   * the screen (the room then starts under it).
   */
  flight(W: number, H: number): Promise<void> {
    const F = roomLook.door.flight;
    const g = this.box.getGlobalPosition();
    const k0 = this.box.worldTransform.a;
    const fl = new Container({ label: "flight" });
    const bg = new Sprite(Texture.WHITE);
    bg.tint = palette.night5;
    bg.width = W;
    bg.height = H;
    bg.alpha = 0;
    const light = new Sprite(haloNight());
    light.anchor.set(0.5);
    light.position.set(W / 2, H * F.lightY);
    light.width = light.height = Math.hypot(W, H) * F.lightSize;
    light.alpha = 0;
    fl.addChild(bg, light);
    layers.flight.addChild(fl);
    // the real door goes up to the flight layer for the trip
    const box = this.box;
    const parent = box.parent!;
    fl.addChild(box);
    box.position.set(g.x, g.y);
    box.scale.set(k0);
    this.visible = false;
    const k = Math.min(F.maxK, W / F.refW, H / F.refH) * F.margin;
    return new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: () => {
        {
          parent.addChild(box);
          box.position.set(0, 0);
          box.scale.set(F.restScale);
          box.alpha = 1;
          this.leaves.forEach((l, i) => (l.scale.x = this.leafK * (i ? -1 : 1)));
          this.hole.alpha = 1;
          this.hole.scale.set(F.holeRestScale);
          this.visible = true;
          // only its own layer goes: a passage of light may still be over it (the first key's scene)
          fl.destroy({ children: false });
        }
      } });
      tl.to(bg, { alpha: 1, duration: F.bgIn.duration, ease: F.bgIn.ease }, F.bgIn.at);
      tl.to(box, { x: W / 2, y: H * F.landY + F.landDrop * k, duration: F.landPos.duration, ease: F.landPos.ease }, F.landPos.at);
      tl.to(box.scale, { x: k, y: k, duration: F.landScale.duration, ease: F.landScale.ease }, F.landScale.at);
      tl.to(this.holeHalo.scale, { x: this.holeHalo.scale.x * F.haloFlare.scale, y: this.holeHalo.scale.y * F.haloFlare.scale, duration: F.haloFlare.duration, ease: F.haloFlare.ease }, F.haloFlare.at);
      tl.add("open", F.openAt);
      tl.to(this.hole.scale, { x: F.holeShrink.to, y: F.holeShrink.to, duration: F.holeShrink.duration, ease: F.holeShrink.ease }, F.holeShrink.at);
      tl.to(this.hole, { alpha: 0, duration: F.holeFade.duration, ease: F.holeFade.ease }, F.holeFade.at);
      tl.to(this.seam.scale, { x: this.seam.scale.x * F.seamWiden.scale, duration: F.seamWiden.duration, ease: F.seamWiden.ease }, F.seamWiden.at);
      // a leaf turning on its hinge, seen from the front, is its width shrinking to the hinge
      tl.to(this.leaves[0].scale, { x: this.leafK * F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
      tl.to(this.leaves[1].scale, { x: -this.leafK * F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
      tl.to(light, { alpha: 1, duration: F.lightIn.duration, ease: F.lightIn.ease }, "open");
      tl.to(box.scale, { x: k * F.rush.scale, y: k * F.rush.scale, duration: F.rush.duration, ease: F.rush.ease }, `open+=${F.rush.gap}`);
      tl.to(box, { alpha: 0, duration: F.rush.duration, ease: F.rush.ease }, `open+=${F.rush.gap}`);
      tl.call(() => haptic("big"), [], `open+=${F.hapticGap}`);
      // the light covers the screen: the room is swapped in under it, then the light lets go
      tl.call(resolve, [], `open+=${F.coverGap}`);
      tl.to(fl, { alpha: 0, duration: F.lightOut.duration, ease: F.lightOut.ease }, `open+=${F.lightOut.gap}`);
    });
  }
}
