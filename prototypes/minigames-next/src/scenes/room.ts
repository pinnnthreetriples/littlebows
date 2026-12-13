// THE SECRET ROOM (old room/*, wheel/night.js): a night sky with twinkling stars, a rocking moon, drawn constellations,
// shooting stars and drifting clouds around the star wheel. One key = one spin; the prize is stars. The room is
// reached through the door on the home (doorFlight below): the door comes to the centre, its leaves swing open and a
// passage of light carries the player in; the room starts under that light and lets it go.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, Texture } from "pixi.js";
import type { Scene } from "../core/nav";
import { back } from "../core/nav";
import { layers } from "../core/app";
import { onFrame } from "../core/loop";
import { layout, onLayout } from "../core/viewport";
import type { Layout } from "../core/layout";
import { haptic } from "../core/telegram";
import { acquire, release, tex } from "../core/assets";
import { ease, palette, rgba } from "../design/tokens";
import { roomLook } from "../design/parts/room";
import { haloNight, ring as ringTex, glow as glowTex, rays as raysTex } from "../fx/textures";
import { smooth } from "../fx/curves";
import { Emitter, sparks } from "../fx/particles";
import { capsule } from "../ui/pixi/frames";
import { label, pic, pressable, type Label } from "../ui/pixi/kit";
import { atlasPiece } from "../ui/pixi/atlas";
import { LampButton } from "../ui/pixi/lampButton";
import { Sticker } from "../ui/pixi/sticker";
import { num, t as tr } from "../services/i18n";
import { applyWin, getRoom, getWallet, onWallet, roomSpin } from "../services/game";
import { ApiError } from "../services/api";
import { WheelView } from "../games/wheel/view";
import { K0 } from "../games/wheel/geometry";
import { runSpin, settleBack } from "../games/wheel/spin";
import { WinWindow } from "../games/wheel/win";
import { openNoKey } from "../screens/sheets";
import { toast } from "../ui/dom/toast";

export function roomScene(): Scene {
  return new Room();
}

// a thin bright bar for shooting stars (white head fading to cyan)
let streakTex: Texture | null = null;
const streak = (): Texture =>
  (streakTex ??= atlasPiece(130, 4, (c) => {
    const g = c.createLinearGradient(0, 0, 130, 0);
    g.addColorStop(0, rgba("white", 1));
    g.addColorStop(0.3, rgba("cyan1", 0.7));
    g.addColorStop(1, rgba("cyan1", 0));
    c.fillStyle = g;
    c.fillRect(0, 0, 130, 4);
  }));

// two constellations in a 100×80 box (old night.css cs1 / cs2): points and the links drawn between them
const CONST = [
  { x: 64, y: 54, w: 62, h: 50, pts: [[8, 60], [26, 22], [48, 34], [66, 12], [84, 40], [94, 70]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
  { x: -60, y: 34, w: 70, h: 44, pts: [[6, 50], [34, 18], [64, 40], [92, 14]], links: [[0, 1], [1, 2], [2, 3]] },
];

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
  private backBtn = new Container({ label: "back" });
  private hud = new Container({ label: "hud" });
  private keysN!: Sticker;
  private starsN!: Sticker;
  private title!: Sticker;
  private btn!: LampButton;
  private costLine!: Label;
  private fx = new Emitter(true);
  private winLayer = new Container({ label: "winLayer" });
  private win: WinWindow | null = null;
  private portal = new Container({ label: "portalHere" });
  private stops: (() => void)[] = [];
  private built = false;
  private L!: Layout;
  private st = { x: 0, y: 0, s: 1 };
  private busy = false;
  private nextShoot = 2;

  async prepare(): Promise<void> {
    await acquire("room", "room");
    await acquire("win", "room");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.sky.texture = tex("nt_sky");
    this.sky.anchor.set(0.5, 0.3);
    this.glowBack.texture = haloNight();
    this.glowBack.anchor.set(0.5);
    this.glowBack.blendMode = "add";
    this.rays.texture = raysTex("night", "night1", 0.42, 6, 18);
    this.rays.anchor.set(0.5);
    this.rays.blendMode = "add";
    this.rays.alpha = 0.5;
    for (let k = 0; k < 26; k++) {
      const s = new Sprite(tex("fx_glint"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      this.twinkles.push(s);
    }
    this.moonHalo.texture = glowTex();
    this.moonHalo.anchor.set(0.5);
    this.moonHalo.blendMode = "add";
    this.moonHalo.tint = palette.gold2;
    const moonPic = pic("nt_moon", 62);
    this.moon.addChild(this.moonHalo, moonPic);
    this.lines.blendMode = "add";
    this.shooting.texture = streak();
    this.shooting.anchor.set(0, 0.5);
    this.shooting.blendMode = "add";
    this.shooting.alpha = 0;
    for (const w of [260, 300, 340]) {
      const c = pic("nt_cloud", w);
      c.alpha = 0.9;
      this.clouds.push(c);
    }
    // the star wheel
    this.wheel = new WheelView(getRoom(), { night: true, pedestal: 1, onTick: (sp) => sp > 0.15 && haptic("tick") });
    // the UI: back, title, wallet, the key button with what a spin costs
    const bk = pic("bt_on", 44);
    // the arrow is drawn: a chevron pointing back (mirrored for right-to-left languages by the layout)
    const arrow = new Graphics().moveTo(4, -9).lineTo(-5, 0).lineTo(4, 9).stroke({ color: palette.orange8, width: 4, cap: "round", join: "round" });
    this.backBtn.addChild(bk, arrow);
    pressable(this.backBtn, () => back(), { hit: { x: -24, y: -24, w: 48, h: 48 } });
    this.title = new Sticker({ text: tr("room.title"), style: "gold", tone: { size: 20, sw: 3.5, depth: 3 }, fit: 260, letters: true, hot: true });
    const mkCap = (art: "nt_key" | "rb_star", w: number) => {
      const c = new Container();
      const cp = capsule(92, 36);
      const ic = pic(art, w);
      ic.position.set(24, 18);
      const n = new Sticker({ text: "0", style: "gold", tone: { size: 15, sw: 3, depth: 2 } });
      n.position.set(62, 18);
      c.addChild(cp, ic, n);
      return { c, n };
    };
    const a = mkCap("nt_key", 38), b = mkCap("rb_star", 28);
    this.keysN = a.n;
    this.starsN = b.n;
    a.c.x = -100;
    this.hud.addChild(a.c, b.c);
    this.btn = new LampButton(tr("wheel.spin"), 250, { violet: true, onTap: () => void this.spin() });
    this.costLine = label(tr("room.cost"), "small", "cyan1", { shadow: "ink6", align: "center" });
    this.ui.addChild(this.backBtn, this.title, this.hud, this.btn, this.costLine);
    // the passage of light the player arrives in
    const pg = new Sprite(haloNight());
    pg.anchor.set(0.5);
    const pw = new Sprite(glowTex());
    pw.anchor.set(0.5);
    pw.tint = palette.cyan1;
    pw.blendMode = "add";
    this.portal.addChild(pg, pw);
    for (let i = 0; i < 3; i++) {
      const h = new Sprite(ringTex());
      h.anchor.set(0.5);
      h.blendMode = "add";
      h.tint = i % 2 ? palette.gold3 : palette.cyan1;
      this.portal.addChild(h);
    }
    this.portal.eventMode = "none";
    this.root.addChild(this.sky, this.rays, this.glowBack, ...this.twinkles, this.lines, this.moon, this.shooting, this.clouds[0], this.wheel.root, this.clouds[1], this.clouds[2], this.ui, this.fx, this.winLayer, this.portal);
    this.stops.push(onLayout((l) => this.place(l)));
    this.place(layout());
    onWallet(() => this.sync());
    this.sync();
  }

  private place(l: Layout): void {
    this.L = l;
    const W = l.width, H = l.height;
    const availH = H - l.safe.top - l.safe.bottom;
    const s = Math.min(W / 390, availH / 700);
    this.st = { x: (W - 390 * s) / 2, y: l.safe.top + (availH - 700 * s) / 2, s };
    const cover = Math.max(W / this.sky.texture.width, H / this.sky.texture.height) * 1.05;
    this.sky.scale.set(cover);
    this.sky.position.set(W / 2, H * 0.3);
    this.rays.width = this.rays.height = 1000 * s;
    this.glowBack.width = this.glowBack.height = 900 * s;
    this.twinkles.forEach((tw, k) => {
      tw.position.set((((k * 61.8 + 7) % 100) / 100) * W, l.safe.top + (((k * 38.2 + 3) % 62) / 100) * H * 0.62);
    });
    this.moon.position.set(Math.max(40 * s, W / 2 - 150 * s), l.safe.top + 140 * s);
    this.moon.scale.set(s);
    this.moonHalo.width = this.moonHalo.height = 150;
    this.lines.position.set(W / 2, l.safe.top + 40 * s);
    this.lines.scale.set(s);
    const cy = H - l.safe.bottom;
    this.clouds[0].position.set(W * 0.5, cy - 60 * s);
    this.clouds[1].position.set(W * 0.15, cy - 20 * s);
    this.clouds[2].position.set(W * 0.88, cy - 10 * s);
    this.clouds.forEach((c, i) => c.scale.set(([260, 300, 340][i] / c.texture.width) * s));
    // UI
    const top = l.safe.top + 10;
    // right-to-left: back on the right, pointing right; the wallet on the left
    this.backBtn.position.set(l.rtl ? W - l.margin - 22 : l.margin + 22, top + 22);
    this.backBtn.children[1].scale.x = l.rtl ? -1 : 1;
    this.title.position.set(W / 2, top + 76 * s);
    this.title.scale.set(Math.min(1, s * 1.05));
    this.hud.position.set(l.rtl ? l.margin + 100 : W - l.margin - 92, top + 4);
    const by = this.st.y + 612 * s;
    this.btn.position.set(W / 2, by);
    this.btn.scale.set(s);
    this.costLine.position.set(W / 2, by + this.btn.h * 0.5 * s + 16);
    this.portal.position.set(W / 2, H * 0.48);
    const big = Math.hypot(W, H) * 1.3;
    const [pg, pw] = this.portal.children as Sprite[];
    pg.width = pg.height = big;
    pw.width = pw.height = big * 0.6;
    this.root.hitArea = new Rectangle(0, 0, W, H);
  }

  private sync(): void {
    if (!this.built) return;
    const w = getWallet();
    this.keysN.text = num(w.keys);
    this.starsN.text = num(w.stars);
    this.costLine.text = `${tr("room.cost")} · ${tr("room.keys", { n: w.keys })}`;
    this.btn.alpha = w.keys > 0 ? 1 : 0.6;
  }

  enter(): void {
    this.stops.push(onFrame(this.frame));
    this.wheel.S.z = 0;
    // the passage of light lets the player go: the room was under it from the first frame
    const p = this.portal;
    p.visible = true;
    p.alpha = 1;
    const [, pw, ...hoops] = p.children as Sprite[];
    gsap.to(p, { alpha: 0, duration: 0.6, delay: 0.25, ease: ease.out, onComplete: () => void (p.visible = false) });
    gsap.fromTo(pw.scale, { x: pw.scale.x, y: pw.scale.y }, { x: pw.scale.x * 0.1, y: pw.scale.y * 0.1, duration: 0.6, delay: 0.2, ease: ease.in });
    hoops.forEach((h, i) => gsap.fromTo(h, { width: 40, height: 40, alpha: 1 }, { width: 900, height: 900, alpha: 0, duration: 0.9, delay: i * 0.12, ease: ease.out }));
    gsap.from(this.ui, { alpha: 0, duration: 0.4, delay: 0.9 });
    gsap.from(this.wheel.root.scale, { x: 0.2, y: 0.2, duration: 0.8, delay: 0.15, ease: ease.pop });
    sparks(this.fx, this.L.width / 2, this.L.height * 0.45, 24, 1.6);
  }

  private frame = (dt: number, now: number): void => {
    const t = now / 1000;
    const W = this.L.width;
    const s = this.st.s;
    const S = this.wheel.S;
    // the wheel: idle in the middle, comes closer while spinning (same camera as the game)
    const camK = (K0 + (1 - K0) * Math.max(0, S.z)) * s * 1.06;
    const camY = this.st.y + (318 + (560 - 318) * S.z) * s;
    this.wheel.root.position.set(W / 2, camY);
    this.wheel.root.scale.set(camK * (1 + 0.055 * S.tense));
    this.wheel.update(dt, t);
    this.glowBack.position.set(W / 2, this.st.y + 290 * s);
    this.rays.position.copyFrom(this.glowBack.position);
    this.rays.rotation = (t / 40) * Math.PI * 2;
    this.glowBack.alpha = 0.85 + 0.15 * Math.sin(t * 1.4);
    // twinkles: four periods
    this.twinkles.forEach((tw, k) => {
      const per = k % 5 === 2 ? 1.2 : k % 4 === 1 ? 3.2 : k % 3 === 0 ? 2.6 : 1.8;
      const u = 0.5 - 0.5 * Math.cos(((t + k * 0.37) / per) * Math.PI * 2);
      const size = 7 + ((k * 5) % 11);
      tw.alpha = 0.25 + 0.75 * u;
      tw.width = tw.height = size * (0.55 + 0.45 * u) * 1.6;
      tw.rotation = u * 0.7;
    });
    // the moon rocks; its halo breathes
    const m = 0.5 - 0.5 * Math.cos((t / 6) * Math.PI * 2);
    this.moon.rotation = ((-7 + 12 * m) * Math.PI) / 180;
    this.moon.pivot.y = 5 * m;
    this.moonHalo.scale.set((150 / this.moonHalo.texture.width) * (1 + 0.06 * Math.sin((t / 4) * Math.PI * 2)));
    // constellations draw themselves, hold and fade (6 s loop)
    const g = this.lines;
    g.clear();
    for (const [ci, c] of CONST.entries()) {
      const sx = c.w / 100, sy = c.h / 80;
      c.links.forEach(([a, b], k) => {
        const u = ((t - k * 0.35 - ci * 1.7) / 6) % 1;
        const uu = u < 0 ? u + 1 : u;
        const draw = smooth(0.08, 0.45, uu), op = uu < 0.08 ? uu / 0.08 : uu > 0.82 ? (1 - uu) / 0.18 : 1;
        if (draw <= 0 || op <= 0) return;
        const [x1, y1] = c.pts[a], [x2, y2] = c.pts[b];
        const ax = c.x + x1 * sx, ay = c.y + y1 * sy;
        g.moveTo(ax, ay).lineTo(ax + (x2 - x1) * sx * draw, ay + (y2 - y1) * sy * draw).stroke({ color: palette.gold3, width: 1.4, alpha: 0.85 * op });
      });
      c.pts.forEach(([x, y], k) => {
        g.circle(c.x + x * sx, c.y + y * sy, k % 2 ? 2.2 : 3.2).fill({ color: palette.gold2, alpha: 0.6 + 0.4 * Math.sin(t * (k % 2 ? 3.4 : 2.6) + k) });
      });
    }
    // a shooting star every 2.5–7.5 s
    this.nextShoot -= dt / 1000;
    if (this.nextShoot <= 0) {
      this.nextShoot = 2.5 + Math.random() * 5;
      const sh = this.shooting;
      const len = (150 + Math.random() * 110) * s;
      sh.position.set(W * (0.25 + Math.random() * 0.7), this.L.safe.top + (20 + Math.random() * 150) * s);
      sh.rotation = (148 * Math.PI) / 180;
      sh.alpha = 1;
      sh.width = len * 0.2;
      gsap.timeline()
        .to(sh, { width: len, duration: 0.16 })
        .to(sh, { x: sh.x - 0.85 * len, y: sh.y + 0.53 * len, duration: 0.6, ease: ease.in }, 0)
        .to(sh, { alpha: 0, duration: 0.2 }, 0.42);
    }
    // clouds drift
    this.clouds.forEach((c, i) => (c.pivot.x = 12 * Math.sin((t / (6 - i)) * Math.PI)));
    this.btn.update(t);
    this.fx.step(dt);
    this.win?.update(dt, now);
  };

  private async spin(): Promise<void> {
    if (this.busy || this.wheel.S.spinning || this.win) return;
    if (getWallet().keys <= 0) {
      haptic("error");
      gsap.fromTo(this.btn, { x: this.btn.x - 6 }, { x: this.btn.x, duration: 0.5, ease: "elastic.out(1,.3)" });
      void openNoKey();
      return;
    }
    this.busy = true;
    let again = false;
    try {
      const r = await roomSpin();
      // the camera comes in: everything but the wallet steps aside
      gsap.to([this.btn, this.costLine, this.title, this.backBtn], { alpha: 0, duration: 0.25 });
      this.backBtn.eventMode = "none";
      await runSpin(this.wheel.S, this.wheel.g.n, r.index).done;
      const S = this.wheel.S;
      S.win = r.index;
      S.winT = performance.now() / 1000;
      S.mode = "win";
      S.lamps = "win";
      gsap.to(S, { glow: 0.55, duration: 0.5, ease: ease.out });
      gsap.to(S, { dim: 0.45, duration: 0.6, ease: ease.wave });
      await new Promise((res) => gsap.delayedCall(0.75, res));
      const p = this.wheel.prizePoint(r.index), root = this.wheel.root;
      const sx = root.x + p.x * root.scale.x, sy = root.y + p.y * root.scale.y;
      const st = this.st;
      S.taken = true;
      const win = new WinWindow({ prize: r.prize, total: getWallet().stars, againCost: { keys: getWallet().keys } }, this.L.width, this.L.height, { x: (sx - st.x) / st.s, y: (sy - st.y) / st.s, s: (root.scale.x * this.wheel.g.iconK) / st.s });
      this.win = win;
      this.winLayer.addChild(win.dark, win.root);
      gsap.to(this.wheel.root, { alpha: 0.3, duration: 0.5, delay: 0.2 });
      const act = await win.result;
      win.dispose();
      this.win = null;
      gsap.to(this.wheel.root, { alpha: 1, duration: 0.4 });
      await settleBack(S, this.wheel.g.n);
      gsap.to([this.btn, this.costLine, this.title, this.backBtn], { alpha: 1, duration: 0.3 });
      this.backBtn.eventMode = "static";
      this.sync();
      again = act === "again";
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_keys") void openNoKey();
      else toast(tr("net.error"));
      gsap.to([this.btn, this.costLine, this.title, this.backBtn], { alpha: 1, duration: 0.3 });
      this.backBtn.eventMode = "static";
    } finally {
      this.busy = false;
    }
    // «КРУТИТЬ ЕЩЁ»: the next spin once this one has fully ended
    if (again) void this.spin();
    void applyWin;
  }

  leave(): void {
    for (const s of this.stops.splice(1)) s();
    release("win", "room");
  }

  dispose(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.wheel.dispose();
    release("room", "room");
    this.root.destroy({ children: true });
  }
}

/** The small door on the home and the flight through it (old shell/door.js). Built once the room bundle is in. */
export class HomeDoor extends Container {
  private glow = new Sprite(haloNight());
  private box = new Container({ label: "doorBox" });
  private leaves: Sprite[] = [];
  private hole = new Container({ label: "hole" });
  private holeHalo = new Sprite(haloNight());
  private seam = new Sprite(glowTex());
  private plate = new Container({ label: "keyPlate" });
  private count: Sticker;
  constructor(onTap: () => void) {
    super({ label: "door" });
    // a 300×374 door: the night through the doorway (baked with its arched top), two leaves, the frame, the keyhole
    const D = roomLook.door;
    const L = D.layout;
    const inner = atlasPiece(L.inner.w, L.inner.h, (c) => {
      c.beginPath();
      c.moveTo(0, L.inner.h);
      c.lineTo(0, L.inner.arc);
      c.arcTo(0, 0, L.inner.arc, 0, L.inner.arc);
      c.arcTo(L.inner.w, 0, L.inner.w, L.inner.arc, L.inner.arc);
      c.lineTo(L.inner.w, L.inner.h);
      c.closePath();
      c.clip();
      const sky = tex("nt_sky").source.resource as CanvasImageSource & { width: number; height: number };
      const k = Math.max(L.inner.w / sky.width, L.inner.h / sky.height);
      const sw = sky.width * k, sh = sky.height * k;
      c.drawImage(sky, (L.inner.w - sw) / 2, (L.inner.h - sh) * L.inner.skyShiftY, sw, sh);
    });
    const sky = new Sprite(inner);
    sky.position.set(L.inner.x, L.inner.y);
    this.box.addChild(sky);
    for (const side of [0, 1]) {
      const lf = new Sprite(tex("dr_leaf"));
      lf.width = L.inner.w / 2;
      lf.height = L.inner.h;
      lf.anchor.set(side ? 1 : 0, 0);
      if (side) lf.scale.x *= -1;
      lf.anchor.set(0, 0);
      lf.position.set(side ? L.inner.x + L.inner.w : L.inner.x, L.inner.y);
      this.leaves.push(lf);
      this.box.addChild(lf);
    }
    this.seam.anchor.set(0.5);
    this.seam.tint = palette.cyan1;
    this.seam.blendMode = "add";
    this.seam.position.set(L.seam.x, L.seam.y);
    this.seam.width = L.seam.w;
    this.seam.height = L.seam.h;
    const frame = new Sprite(tex("dr_frame"));
    frame.width = L.frame.w;
    frame.height = L.frame.h;
    this.holeHalo.anchor.set(0.5);
    this.holeHalo.width = this.holeHalo.height = L.hole.halo;
    this.holeHalo.blendMode = "add";
    const hp = pic("dr_hole", L.hole.pic);
    this.hole.addChild(this.holeHalo, hp);
    this.hole.position.set(L.hole.x, L.hole.y);
    this.box.addChild(this.seam, frame, this.hole);
    this.box.pivot.set(L.pivot.x, L.pivot.y);
    this.box.scale.set(L.restScale);
    this.glow.anchor.set(0.5);
    this.glow.width = this.glow.height = L.glowSize;
    this.glow.blendMode = "add";
    // key count plate
    const cp = capsule(L.plate.w, L.plate.h);
    const key = pic("nt_key", L.plate.keyPic);
    key.position.set(L.plate.keyX, L.plate.keyY);
    this.count = new Sticker({ text: "0", style: "gold", tone: { ...L.countTone } });
    this.count.position.set(L.plate.countX, L.plate.countY);
    this.plate.addChild(cp, key, this.count);
    this.plate.position.set(L.plate.x, L.plate.y);
    this.addChild(this.glow, this.box, this.plate);
    pressable(this, onTap, { scale: L.press.scale, hit: { ...L.press.hit } });
  }
  set keys(n: number) {
    this.count.text = num(n);
  }
  update(t: number): void {
    const I = roomLook.door.idle;
    this.y = this.baseY - I.bobAmp * (0.5 - 0.5 * Math.cos((t / I.bobPeriod) * Math.PI * 2));
    this.glow.scale.set((roomLook.door.layout.glowSize / this.glow.texture.width) * (1 + I.glowSwell * (0.5 - 0.5 * Math.cos((t / I.glowPeriod) * Math.PI * 2))));
    this.seam.alpha = I.seamAlphaBase + I.seamAlphaAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed));
    this.seam.scale.x = (roomLook.door.layout.seam.w / this.seam.texture.width) * (I.seamWidthBase + I.seamWidthAmp * (0.5 + 0.5 * Math.sin(t * I.seamSpeed)));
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
          this.leaves.forEach((l, i) => (l.scale.x = Math.abs(l.scale.x) * (i ? -1 : 1)));
          this.hole.alpha = 1;
          this.hole.scale.set(F.holeRestScale);
          this.visible = true;
          fl.destroy({ children: false });
          layers.flight.removeChildren();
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
      tl.to(this.leaves[0].scale, { x: F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
      tl.to(this.leaves[1].scale, { x: -F.leafTurn.to, duration: F.leafTurn.duration, ease: F.leafTurn.ease }, "open");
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
