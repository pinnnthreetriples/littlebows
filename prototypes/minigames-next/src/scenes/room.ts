// THE SECRET ROOM (old index.html?set=star&night=1: the game's own wheel page in its night set, wheel/night.*): a night
// sky with twinkling stars, a rocking moon, drawn constellations, shooting stars and drifting clouds around the star wheel.
// The owner kept this room's own look (2026-12-14): the «СЕКРЕТНАЯ КОМНАТА» title, the violet jewel in the hub (his pick, replacing the star), the violet
// «КРУТИТЬ» button under the wheel with what a spin costs. It plays like the game: grab the rim and throw it (a hand shows
// how on touch screens, a hand pokes the button with a mouse), and while it spins the lamp in the button's place says
// «УДАЧИ!», then ЖМИ! → ЕЩЁ! → ДАВАЙ! while taps pump the turbo. One key = one spin; the prize
// is stars. It is reached through the door on the home (HomeDoor below): the door flies to the centre, its leaves open
// and a passage of light carries the player in; the room starts under that light and lets it go.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, Texture } from "pixi.js";
import type { Scene, Show } from "../core/nav";
import { back, popOverlay, pushOverlay } from "../core/nav";
import { layers } from "../core/app";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic } from "../core/telegram";
import { acquire, isLoaded, release, tex } from "../core/assets";
import { ease, palette, rgba } from "../design/tokens";
import { roomLook } from "../design/parts/room";
import { playLook } from "../design/parts/play";
import { haloNight, glow as glowTex, rays as raysTex } from "../fx/textures";
import { smooth } from "../fx/curves";
import { Passage, takePassage } from "../fx/passage";
import { portalLook } from "../design/parts/portal";
import { backHome, roomSide, type DoorSpot } from "../fx/portal";
import { Emitter, sparks } from "../fx/particles";
import { capsule } from "../ui/pixi/frames";
import { label, pic, pressable, type Label } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { num, t as tr } from "../services/i18n";
import { getRoom, getWallet, onWallet, roomSpin } from "../services/game";
import { ApiError } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { K0, RO } from "../games/wheel/geometry";
import { runSpin, settleBack, type Spin } from "../games/wheel/spin";
import { WinWindow } from "../games/wheel/win";
import { TurboFx } from "../games/wheel/turbo";
import { Grab, PokeHint, SwipeHint, TapHint, backArrow } from "../games/wheel/play";
import { LampButton } from "../ui/pixi/lampButton";
import { openNoKey } from "../screens/sheets";
import { toast } from "../ui/dom/toast";

export function roomScene(): Scene {
  return new Room();
}

const R = roomLook.scene;
const D2R = Math.PI / 180;

// a thin bright bar for shooting stars (white head fading to cyan)
let streakTex: Texture | null = null;
export const streak = (): Texture =>
  (streakTex ??= atlasPiece(R.streak.w, R.streak.h, (c) => {
    const g = c.createLinearGradient(0, 0, R.streak.w, 0);
    g.addColorStop(0, rgba("white", 1));
    g.addColorStop(R.streak.midAt, rgba("cyan1", R.streak.midAlpha));
    g.addColorStop(1, rgba("cyan1", 0));
    c.fillStyle = g;
    c.fillRect(0, 0, R.streak.w, R.streak.h);
  }));

class Room implements Scene {
  id = "room";
  budget = "spin" as const;
  root = new Container({ label: "room" });
  private sky = new Sprite();
  private glowBack = new Sprite();
  private rays = new Sprite();
  private twinkles: Sprite[] = [];
  private moon = new Container({ label: "moon" });
  private moonHalo = new Sprite();
  private lines = new Graphics();
  private shooting = new Sprite();
  private clouds: Sprite[] = [];
  private wheel!: WheelView;
  private ui = new Container({ label: "roomUI" });
  private backBtn = backArrow(() => back());
  private hud = new Container({ label: "hud" });
  private keysN!: Sticker;
  private starsN!: Sticker;
  private title!: Sticker;
  private btn!: LampButton;
  private costLine!: Label;
  private pokeHint = new PokeHint();
  private turbo = new TurboFx();
  private grab!: Grab;
  private grabPad = new Container({ label: "grabPad" });
  private swipeHint = new SwipeHint();
  private tapHint = new TapHint();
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
  private nextShoot: number = R.shoot.first;

  async prepare(): Promise<void> {
    await acquire("room", "room");
    await acquire("win", "room");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.sky.texture = tex("nt_sky");
    this.sky.anchor.set(0.5, R.sky.anchorY);
    this.glowBack.texture = haloNight();
    this.glowBack.anchor.set(0.5);
    this.glowBack.blendMode = "add";
    this.rays.texture = raysTex("night", "night1", R.rays.k, R.rays.on, R.rays.period);
    this.rays.anchor.set(0.5);
    this.rays.blendMode = "add";
    this.rays.alpha = R.rays.alpha;
    for (let k = 0; k < R.twinkles.count; k++) {
      const s = new Sprite(tex("fx_glint"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      this.twinkles.push(s);
    }
    this.moonHalo.texture = glowTex();
    this.moonHalo.anchor.set(0.5);
    this.moonHalo.blendMode = "add";
    this.moonHalo.tint = palette.gold2;
    this.moon.addChild(this.moonHalo, pic("nt_moon", R.moon.size));
    this.lines.blendMode = "add";
    this.shooting.texture = streak();
    this.shooting.anchor.set(0, 0.5);
    this.shooting.blendMode = "add";
    this.shooting.alpha = 0;
    for (const w of R.clouds.widths) {
      const c = pic("nt_cloud", w);
      c.alpha = R.clouds.alpha;
      this.clouds.push(c);
    }
    // the star wheel, with turbo's hot light on its glass (over the stand and the turning disc) and the swipe hint on top
    this.wheel = new WheelView(getRoom(), { night: true, pedestal: 1, onTick: (sp) => sp > R.spin.tickMin && haptic("tick") });
    this.wheel.root.addChildAt(this.turbo.streaks, 2);
    this.wheel.root.addChild(this.swipeHint);
    // the wallet: keys and stars
    const Hd = R.hud;
    const mkCap = (art: "nt_key" | "rb_star", w: number) => {
      const c = new Container();
      const ic = pic(art, w);
      ic.position.set(Hd.iconX, Hd.cy);
      const n = new Sticker({ text: "0", style: "gold", tone: { ...Hd.num } });
      n.position.set(Hd.numX, Hd.cy);
      c.addChild(capsule(Hd.w, Hd.h), ic, n);
      return { c, n };
    };
    const a = mkCap("nt_key", Hd.keyIcon), b = mkCap("rb_star", Hd.starIcon);
    this.keysN = a.n;
    this.starsN = b.n;
    a.c.x = -Hd.gap;
    this.hud.addChild(a.c, b.c);
    // a finger on the wheel: the pad under the UI takes it (the dome, the wallet and the arrow sit above)
    this.grabPad.eventMode = "static";
    this.grab = new Grab(this.wheel.S, () => this.wheel.g.step, {
      can: () => !this.busy && !this.wheel.S.spinning && !this.win && this.wheel.S.z < playLook.swipe.zMax,
      at: () => ({ x: this.wheel.root.x, y: this.wheel.root.y, r: RO * this.wheel.root.scale.x, s: this.st.s }),
      onThrow: (v) => void this.spin(v),
      onTouch: () => {
        this.swipeHint.seen(performance.now() / 1000);
        this.pokeHint.seen(performance.now() / 1000);
      },
    });
    this.grabPad.on("pointerdown", (e) => {
      // during the cruise a tap anywhere pumps the turbo (the prize is decided already)
      if (this.spinCtl?.tap()) this.turbo.tap(e.global.x, e.global.y, this.wheel.S.stage, this.fx);
      else this.grab.down(e.global.x, e.global.y);
    });
    this.grabPad.on("globalpointermove", (e) => this.grab.move(e.global.x, e.global.y));
    this.grabPad.on("pointerup", () => this.grab.up());
    this.grabPad.on("pointerupoutside", () => this.grab.up());
    // the title, the key button and what a spin costs (the room the owner kept)
    const B = R.bottom;
    this.title = new Sticker({ text: tr("room.title"), style: "gold", tone: { ...B.titleTone }, fit: B.titleFit, letters: true, hot: true });
    this.btn = new LampButton(tr("wheel.spin"), B.btnW, { violet: true, onTap: () => void this.spin() });
    this.costLine = label(tr("room.cost"), "small", "cyan1", { shadow: "ink6", align: "center" });
    this.ui.addChild(this.grabPad, this.title, this.btn, this.costLine, this.turbo.meter, this.tapHint, this.backBtn, this.hud, this.pokeHint);
    this.root.addChild(this.sky, this.rays, this.glowBack, ...this.twinkles, this.lines, this.moon, this.shooting, this.clouds[0], this.wheel.root, this.clouds[1], this.clouds[2], this.ui, this.turbo.screen, this.fx, this.front, this.winLayer);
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
    this.rays.width = this.rays.height = R.rays.size * s;
    this.glowBack.width = this.glowBack.height = R.glow.size * s;
    const T = R.twinkles;
    this.twinkles.forEach((tw, k) => {
      tw.position.set((((k * T.xStep + T.xOff) % 100) / 100) * W, l.safe.top + (((k * T.yStep + T.yOff) % T.yMod) / 100) * H * T.yShare);
    });
    this.moon.position.set(Math.max(R.moon.minX * s, W / 2 - R.moon.x * s), l.safe.top + R.moon.y * s);
    this.moon.scale.set(s);
    this.moonHalo.width = this.moonHalo.height = R.moon.halo;
    this.lines.position.set(W / 2, l.safe.top + R.lines.y * s);
    this.lines.scale.set(s);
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
    this.title.position.set(W / 2, top + B.titleY * s);
    this.title.scale.set(Math.min(1, s * B.titleK));
    const by = this.st.y + B.btnY * s;
    this.btn.position.set(W / 2, by);
    this.btn.scale.set(s);
    this.costLine.position.set(W / 2, by + this.btn.h * B.costK * s + B.costGap);
    this.pokeHint.position.set(W / 2 + playLook.poke.room.x * s, by + playLook.poke.room.y * s);
    this.pokeHint.scale.set(s * playLook.poke.scale);
    this.turbo.meter.position.set(this.st.x + (R.stage.w / 2) * s, this.st.y + R.meterY * s);
    this.turbo.meter.scale.set(s);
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
    this.costLine.text = `${tr("room.cost")} · ${tr("room.keys", { n: w.keys })}`;
    this.btn.alpha = w.keys > 0 ? 1 : R.bottom.noKeys;
  }

  /** the wheel's arrival through the portal: its scale on top of the camera's */
  private arrive = { k: 1 };

  enter(params?: unknown): void {
    this.stops.push(onFrame(this.frame));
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
    const camK = (K0 + (1 - K0) * S.z) * s;
    this.wheel.root.position.set(W / 2, this.st.y + (C.y0 + (C.y1 - C.y0) * S.z) * s);
    this.wheel.root.scale.set(camK * C.k * (1 + C.tense * S.tense) * this.arrive.k);
    this.wheel.update(dt, t);
    this.btn.update(t);
    this.glowBack.position.set(W / 2, this.st.y + R.glow.y * s);
    this.rays.position.copyFrom(this.glowBack.position);
    this.rays.rotation = (t / R.rays.turn) * Math.PI * 2;
    this.glowBack.alpha = R.glow.base + R.glow.amp * Math.sin(t * R.glow.speed);
    // twinkles: four periods
    const T = R.twinkles;
    this.twinkles.forEach((tw, k) => {
      const per = T.periods[k % T.periods.length];
      const u = 0.5 - 0.5 * Math.cos(((t + k * T.lag) / per) * Math.PI * 2);
      const size = T.size + ((k * T.sizeStep) % T.sizeMod);
      tw.alpha = T.alphaBase + (1 - T.alphaBase) * u;
      tw.width = tw.height = size * (T.scaleBase + (1 - T.scaleBase) * u) * T.grow;
      tw.rotation = u * T.turn;
    });
    // the moon rocks; its halo breathes
    const M = R.moon;
    const m = 0.5 - 0.5 * Math.cos((t / M.period) * Math.PI * 2);
    this.moon.rotation = (M.rockFrom + M.rockSpan * m) * D2R;
    this.moon.pivot.y = M.bob * m;
    this.moonHalo.scale.set((M.halo / this.moonHalo.texture.width) * (1 + M.haloAmp * Math.sin((t / M.haloPeriod) * Math.PI * 2)));
    this.drawLines(t);
    // a shooting star now and then
    this.nextShoot -= dt / 1000;
    if (this.nextShoot <= 0) this.shoot(s);
    // clouds drift
    this.clouds.forEach((c, i) => (c.pivot.x = R.clouds.swing * Math.sin((t / (R.clouds.period - i)) * Math.PI)));
    this.turbo.update(S, t, dt, W / 2, this.L.height / 2, s);
    const waiting = !this.busy && !S.spinning && !this.win && !this.grab.held && z < playLook.swipe.zMax && this.ui.alpha > playLook.swipe.fadeIn && getWallet().keys > 0;
    this.swipeHint.update(t, waiting);
    this.pokeHint.update(t, waiting);
    this.tapHint.update(t, S.z);
    this.fx.step(dt);
    this.front.step(dt);
    this.win?.update(dt, now);
  };

  /** the constellations draw themselves, hold and fade */
  private drawLines(t: number): void {
    const g = this.lines, Ln = R.lines;
    g.clear();
    for (const [ci, c] of R.constellations.entries()) {
      const sx = c.w / Ln.box.w, sy = c.h / Ln.box.h;
      c.links.forEach(([a, b], k) => {
        const u = ((t - k * Ln.step - ci * Ln.lag) / Ln.period) % 1;
        const uu = u < 0 ? u + 1 : u;
        const draw = smooth(Ln.drawFrom, Ln.drawTo, uu), op = uu < Ln.fadeIn ? uu / Ln.fadeIn : uu > Ln.fadeOut ? (1 - uu) / (1 - Ln.fadeOut) : 1;
        if (draw <= 0 || op <= 0) return;
        const pa = c.pts[a], pb = c.pts[b];
        if (!pa || !pb) return;
        const [x1, y1] = pa, [x2, y2] = pb;
        const ax = c.x + x1 * sx, ay = c.y + y1 * sy;
        g.moveTo(ax, ay).lineTo(ax + (x2 - x1) * sx * draw, ay + (y2 - y1) * sy * draw).stroke({ color: palette.gold3, width: Ln.width, alpha: Ln.alpha * op });
      });
      c.pts.forEach(([x, y], k) => {
        g.circle(c.x + x * sx, c.y + y * sy, k % 2 ? Ln.dotSmall : Ln.dotBig).fill({ color: palette.gold2, alpha: Ln.dotAlpha + Ln.dotAmp * Math.sin(t * (k % 2 ? Ln.speedA : Ln.speedB) + k) });
      });
    }
  }

  private shoot(s: number): void {
    const Sh = R.shoot, W = this.L.width;
    this.nextShoot = Sh.min + Math.random() * Sh.span;
    const sh = this.shooting;
    const len = (Sh.len + Math.random() * Sh.lenSpan) * s;
    sh.position.set(W * (Sh.xFrom + Math.random() * Sh.xSpan), this.L.safe.top + (Sh.y + Math.random() * Sh.ySpan) * s);
    sh.rotation = Sh.angle * D2R;
    sh.alpha = 1;
    sh.width = len * Sh.startK;
    gsap.timeline()
      .to(sh, { width: len, ...Sh.grow })
      .to(sh, { x: sh.x - Sh.dx * len, y: sh.y + Sh.dy * len, ...Sh.fly }, 0)
      .to(sh, { alpha: 0, ...Sh.fade }, Sh.fadeAt);
  }

  /** a press on the button or a throw of the rim (`flick`: its speed) */
  private async spin(flick = 0): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    if (getWallet().keys <= 0) {
      haptic("error");
      gsap.fromTo(this.btn, { x: this.btn.x - R.bottom.knock }, { x: this.btn.x, ...R.bottom.knockTween });
      void openNoKey();
      return;
    }
    this.busy = true;
    let again = false;
    const s = this.st.s, F = R.fx, Sp = R.spin;
    try {
      const r = await roomSpin();
      // the title, the button and the arrow step aside while the wheel turns; the lamp says «УДАЧИ!»
      gsap.to([this.backBtn, this.title, this.btn, this.costLine], { alpha: 0, ...Sp.ui });
      this.backBtn.eventMode = "none";
      this.turbo.luck();
      this.tapHint.start(performance.now() / 1000);
      let fired = false;
      const sp = runSpin(this.wheel.S, this.wheel.g.n, r.index, {
        onSecond: () => sparks(this.fx, this.wheel.root.x, this.wheel.root.y - F.secondLift * this.wheel.root.scale.y, F.secondCount, 1),
        onPhase: (ph) => {
                    if (ph === "cruise") this.turbo.show(true);
          if (ph === "settle" && !fired) this.turbo.luck();
          this.tapHint.cruise(ph === "cruise");
        },
        onTap: () => this.tapHint.tapped(performance.now() / 1000),
        onStage: (st) => {
          this.turbo.setStage(st);
          const b = this.turbo.meter.getBounds();
          sparks(this.fx, b.x + F.stageInset, b.y + b.height / 2, F.stageCount, F.stageSpeed);
          sparks(this.fx, b.x + b.width - F.stageInset, b.y + b.height / 2, F.stageCount, F.stageSpeed);
        },
        onTurbo: () => {
          fired = true;
          this.tapHint.turboOn();
          this.turbo.burst(this.fx, this.front, this.L.width, this.ui, this.st.x + (R.stage.w / 2) * s, this.st.y + R.turboY * s);
        },
      }, flick);
      this.spinCtl = sp;
      await sp.done;
      this.spinCtl = null;
      const S = this.wheel.S;
      S.win = r.index;
      S.winT = performance.now() / 1000;
      S.mode = "win";
      S.lamps = "win";
      gsap.to(S, Sp.glow);
      gsap.to(S, Sp.dim);
      await new Promise((res) => gsap.delayedCall(Sp.hold, res));
      const p = this.wheel.prizePoint(r.index), root = this.wheel.root;
      const sx = root.x + p.x * root.scale.x, sy = root.y + p.y * root.scale.y;
      const st = this.st;
      S.taken = true;
      this.turbo.show(false);
      const win = new WinWindow({ prize: r.prize, total: getWallet().stars, againCost: { keys: getWallet().keys } }, this.L.width, this.L.height, { x: (sx - st.x) / st.s, y: (sy - st.y) / st.s, s: (root.scale.x * this.wheel.g.iconK) / st.s });
      this.win = win;
      // Back closes the window (as its cross does), it does not leave the room
      pushOverlay("modal", "roomWin", () => win.close("close"));
      this.winLayer.addChild(win.dark, win.root);
      gsap.to(this.wheel.root, Sp.wheelDim);
      const act = await win.result;
      popOverlay("roomWin");
      win.dispose();
      this.win = null;
      gsap.to(this.wheel.root, Sp.wheelBack);
      await settleBack(S, this.wheel.g.n);
      again = act === "again";
    } catch (e) {
      this.turbo.show(false);
      if (e instanceof ApiError && e.code === "no_keys") void openNoKey();
      else toast(tr("net.error"));
    } finally {
      this.spinCtl = null;
      gsap.to([this.backBtn, this.title, this.btn, this.costLine], { alpha: 1, ...Sp.ui });
      this.backBtn.eventMode = "static";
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
    this.pokeHint.dispose();
    this.swipeHint.dispose();
    this.tapHint.dispose();
    this.wheel.dispose();
    release("room", "room");
    this.root.destroy({ children: true, context: true });
  }
}

/** The small door on the home and the flight through it (old shell/door.js). Built once the room bundle is in. */
export class HomeDoor extends Container implements DoorSpot {
  private glow = new Sprite(haloNight());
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
      const sky = tex("nt_sky").source.resource as CanvasImageSource & { width: number; height: number };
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
  /** the frame's centre on the screen and its scale (frame picture px → screen px) */
  frameAt(): { x: number; y: number; k: number } {
    const F = portalLook.door.frame;
    const p = this.art.toGlobal({ x: F.w / 2, y: F.h / 2 });
    return { x: p.x, y: p.y, k: this.art.worldTransform.a };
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
