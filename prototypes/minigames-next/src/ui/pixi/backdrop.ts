// The backdrop of the day screens. On the home: the foyer, a closed curtain in a gold portal with two spotlights; as the
// camera moves in on the wheel (setCamera) the curtain's halves part, the portal passes by and behind them is the
// midnight-blue big top (the far tent, the frame of poles, valance and ring band). Over them the wheel's shadow, a soft
// gold glow round the wheel, the bulbs' glows and a few gold motes. They
// loop forever as functions of time (no timers to restart) and move a little against each other: with the camera
// (setCamera) and the scroll (setScroll). The same on every quality level (owner 2026-12-22): the twinkle is a number per
// bulb, the motes are three small pictures in the bulbs' own batch.
import { Container, Rectangle, Sprite, Texture, type TextureSource } from "pixi.js";
import { tex } from "../../core/assets";
import { onFrame } from "../../core/loop";
import { clamp01, smooth } from "../../fx/curves";
import { palette } from "../../design/tokens";
import { backdropLook as BD } from "../../design/parts/backdrop";
import { skipWhenClear } from "./clear";
import { probeHook } from "../../core/probe";

const TAU = Math.PI * 2;

const glow = (color: keyof typeof palette): Sprite => {
  const s = new Sprite(tex("bg_glow"));
  s.anchor.set(0.5);
  s.blendMode = "add";
  s.tint = palette[color];
  return s;
};

/** Where the foyer's portal is on the screen now (the loading screen shows the same scene and slides onto it). */
let foyer: { x: number; y: number; w: number } | undefined;
export const foyerAt = (): typeof foyer => foyer;
probeHook("foyer", foyerAt);

export class Backdrop extends Container {
  readonly far = new Sprite();
  readonly frame = new Sprite();
  readonly halo = glow(BD.halo.color);
  readonly shadow = new Sprite();
  /** the home's foyer: the curtain's two halves, the portal, its spotlights */
  readonly curtainL = new Sprite();
  readonly curtainR = new Sprite();
  readonly portal = new Sprite();
  private spots: Sprite[] = BD.spots.at.map(() => glow(BD.spots.color));
  /** the big top's bulbs' glows (under the curtain) and the portal's (over it) */
  private bulbs: Sprite[] = BD.bulbs.map(() => glow(BD.bulb.color));
  private pBulbs: Sprite[] = BD.portalBulbs.map(() => glow(BD.bulb.color));
  private flies: Sprite[] = BD.fireflies.map((f) => {
    const s = glow(f.color);
    s.width = s.height = f.size;
    return s;
  });
  private w: number = BD.size.w;
  private h: number = BD.size.h;
  private cx = BD.size.w / 2;
  private cy = BD.size.h * BD.focusY;
  /** the home's scale (the wheel's rim is BD.shadow.rimAt1 × k) */
  private k = 1;
  /** whether the portal's arch may come into the window */
  private arch = true;
  private cam = 0;
  private scroll = 0;
  private now = 0;
  private offFrame: () => void = () => undefined;
  /** the scene that owns it is covered by another one: nothing is laid out again until it is back */
  private asleep = false;
  /** the bulbs' light, 0 … 1 (`light`) */
  private lit = 1;
  /** how much of what lies round the wheel shows (its glow and shadow, the spotlights), 0 … 1: none until the wheel is there */
  aura = 1;

  /** the big pictures behind the curtain (not on the card while the curtain is closed) */
  get hall(): TextureSource[] {
    return [this.far.texture.source, this.frame.texture.source];
  }

  /** `bare`: behind a game of its own, without the wheel's shadow and glow */
  constructor(o: { bare?: boolean } = {}) {
    super({ label: "backdrop" });
    // pictures only: a finger's move is never tested against them
    this.eventMode = "none";
    this.far.texture = tex("bg_far");
    this.far.anchor.set(0.5, BD.far.anchorY);
    this.frame.texture = tex("bg_frame");
    this.frame.anchor.set(0.5, BD.far.anchorY);
    this.shadow.texture = tex("bg_glow");
    this.shadow.anchor.set(0.5);
    this.shadow.tint = palette[BD.shadow.color];
    skipWhenClear(this.shadow);
    skipWhenClear(this.halo);
    const c = tex("bg_curtain"), half = c.frame.width / 2;
    this.curtainL.texture = new Texture({ source: c.source, frame: new Rectangle(c.frame.x, c.frame.y, half, c.frame.height) });
    this.curtainR.texture = new Texture({ source: c.source, frame: new Rectangle(c.frame.x + half, c.frame.y, half, c.frame.height) });
    this.curtainL.anchor.set(1, BD.stage.anchorY);
    this.curtainR.anchor.set(0, BD.stage.anchorY);
    this.portal.texture = tex("bg_portal");
    this.portal.anchor.set(0.5, BD.stage.anchorY);
    for (const s of this.spots) s.anchor.set(0.5, BD.spots.hang);
    this.addChild(this.far, this.frame, ...this.bulbs, this.curtainL, this.curtainR, ...this.spots, this.shadow, this.halo, this.portal, ...this.pBulbs, ...this.flies);
    if (o.bare) this.shadow.visible = this.halo.visible = false;
    this.offFrame = onFrame((_dt, now) => {
      if (this.asleep) return;
      this.now = now / 1000;
      this.place();
    });
  }

  /** A covered scene's backdrop stands: it is not laid out every frame for nobody to see. */
  set sleeping(v: boolean) {
    this.asleep = v;
  }
  get sleeping(): boolean {
    return this.asleep;
  }

  /** Cover w×h; the focus (the open centre) stays at (cx, cy) of the screen as far as the picture reaches; k = the home's scale; `arch`: false
   *  keeps the portal's arch over the window's top. */
  resize(w: number, h: number, cx = w / 2, cy = h * BD.focusY, k = 1, arch = true): void {
    this.w = w;
    this.h = h;
    this.cx = cx;
    this.cy = cy;
    this.k = k;
    this.arch = arch;
    this.place();
  }

  /** 0 on the home, 1 when the camera has moved in on the wheel: the layers grow by different amounts. */
  setCamera(k: number): void {
    this.cam = clamp01(k);
    this.place();
  }

  /** How bright the bulbs burn (a game dims them for its tense moments). */
  get light(): number {
    return this.lit;
  }
  set light(k: number) {
    this.lit = k;
    this.place();
  }

  /** The page scrolled by y px (>= 0): the near layer follows it most, the far one hardly at all. */
  setScroll(y: number): void {
    this.scroll = Math.max(0, y);
    this.place();
  }

  /** Lays the pictures out for the current size, camera, scroll and time. */
  private place(): void {
    const { w, h, cx, cy, cam, scroll } = this;
    const { now } = this;
    const zoom = (s: Container, x: number, y: number, k: number): void => {
      const z = 1 + k * cam;
      s.scale.set(s.scale.x * z);
      s.position.set(cx + (x - cx) * z, cy + (y - cy) * z);
    };
    // far: cover with room to spare, the open centre stays behind the wheel
    const F = BD.far;
    const ft = this.far.texture;
    const fs = Math.max(w / ft.width, h / ft.height) * F.overscan;
    this.far.scale.set(fs);
    const fhw = (ft.width * fs) / 2;
    // the sway (swayX each way) must never show the picture's edge
    const fx = Math.min(fhw - F.swayX, Math.max(w - fhw + F.swayX, cx));
    const top = ft.height * fs * F.anchorY, bot = ft.height * fs * F.below;
    const fy = Math.min(top, Math.max(h - bot, cy));
    // the scroll lifts it a little, never past its bottom edge: the page's end lies on the tent too
    const fyS = Math.max(h - bot, fy - scroll * F.scrollK);
    zoom(this.far, fx + Math.sin((now / F.swayPeriod) * TAU) * F.swayX, fyS, F.camGrow);
    // frame: the far picture's size and place (no sway), nearer
    const rt = this.frame.texture;
    this.frame.scale.set((fs * ft.width) / rt.width);
    zoom(this.frame, fx, Math.max(h - bot, fy - scroll * BD.frame.scrollK), BD.frame.camGrow);
    // the foyer: the curtain and the portal, one picture size, the opening's middle on the wheel; the curtain parts with the camera
    const St = BD.stage, ct = this.portal.texture;
    const ss = Math.max(w / ct.width, h / ct.height) * St.overscan;
    const sTop = ct.height * ss * (St.anchorY - (this.arch ? 0 : St.arch)), sBot = ct.height * ss * St.below;
    const sy = Math.max(h - sBot, Math.min(sTop, Math.max(h - sBot, cy)) - scroll * St.scrollK);
    // a wide window hangs the wheel off the middle: the picture stays over the whole screen all the same
    const shw = (ct.width * ss) / 2, sx = Math.min(shw, Math.max(w - shw, cx));
    const open = smooth(St.open[0], St.open[1], cam);
    const tentOn = open > 0;
    this.far.visible = this.frame.visible = tentOn;
    for (const b of this.bulbs) b.visible = tentOn;
    const curtainOn = open < 1;
    this.curtainL.visible = this.curtainR.visible = curtainOn;
    // it breathes from the seam out: the halves meet on one line at every moment, only their far sides move. (Swung whole, each its own way,
    // they came apart by up to 3 px, and the page's violet showed through as a line)
    const sway = ((1 + Math.sin((now / St.swayPeriod) * TAU)) / 2) * St.swayX;
    const cz = 1 + St.camGrow * cam, cs = ss * cz, travel = (ct.width / 2) * cs * St.travel * open;
    [this.curtainL, this.curtainR].forEach((half, i) => {
      const dir = i * 2 - 1; // the left half goes left, the right one right
      half.scale.set(cs + sway / (ct.width / 2), cs);
      half.position.set(cx + (sx - cx) * cz + dir * travel, cy + (sy - cy) * cz);
    });
    const pz = 1 + St.portalGrow * cam;
    this.portal.scale.set(ss * pz);
    this.portal.position.set(cx + (sx - cx) * pz, cy + (sy - cy) * pz);
    if (!cam) foyer = { x: sx - shw, y: sy - ct.height * ss * St.anchorY, w: ct.width * ss };
    this.portal.alpha = 1 - smooth(0, St.portalGone, cam);
    this.portal.visible = this.portal.alpha > 0;
    // the spotlights hang under the arch and swing slowly; they go as the curtain parts
    const P = BD.spots, ps = this.portal.scale.x, base = Math.min(ct.width * ps, h * P.capH);
    this.spots.forEach((g, i) => {
      const [u, v] = P.at[i], side = u < 0.5 ? 1 : -1;
      g.width = base * P.w;
      g.height = base * P.h;
      g.position.set(this.portal.x + (u - 0.5) * ct.width * ps, this.portal.y + (v - St.anchorY) * ct.height * ps);
      g.rotation = -side * P.tilt + Math.sin((now / P.period + i / 2) * TAU) * P.swing;
      g.alpha = P.alpha * (1 - open) * this.aura;
      g.visible = g.alpha > 0;
    });
    // the wheel's shadow, under the rim; it goes as the camera moves in (the wheel leaves the backdrop's scale)
    const S = BD.shadow, rim = S.rimAt1 * this.k;
    this.shadow.width = this.shadow.height = rim * S.size;
    this.shadow.alpha = S.alpha * (1 - cam) * this.aura;
    this.shadow.position.set(cx, cy + rim * S.drop - scroll);
    // the glow round the wheel's rim: a soft round picture, breathing slowly
    const H = BD.halo;
    this.halo.width = this.halo.height = w * H.width;
    this.halo.alpha = this.aura * H.alpha * (1 - H.breath * (0.5 - 0.5 * Math.cos((now / H.breathPeriod) * TAU)));
    zoom(this.halo, cx, cy, H.camGrow);
    // bulbs: each on its picture, twinkling (two waves multiplied)
    const B = BD.bulb;
    const burn = (b: { on: "frame" | "far" | "portal"; u: number; v: number; phase: number }, g: Sprite, fade: number): void => {
      const pic = b.on === "frame" ? this.frame : b.on === "far" ? this.far : this.portal, t = pic.texture;
      g.width = g.height = t.width * pic.scale.x * B.width;
      g.position.set(pic.x + (b.u - 0.5) * t.width * pic.scale.x, pic.y + (b.v - pic.anchor.y) * t.height * pic.scale.y);
      const a = (now / B.period + b.phase * B.phaseSpread) * TAU;
      g.alpha = fade * B.alpha * (1 - B.twinkle * (0.5 - 0.5 * Math.sin(a) * Math.sin(a * B.fastK)));
    };
    // the big top's bulbs: full when shown (the curtain covers them)
    if (tentOn) BD.bulbs.forEach((b, i) => burn(b, this.bulbs[i], this.lit));
    BD.portalBulbs.forEach((b, i) => {
      burn(b, this.pBulbs[i], this.portal.alpha * this.lit);
      this.pBulbs[i].visible = this.portal.visible;
    });
  }

  /** Gold motes on slow loops of the scene's clock. */
  update(t: number): void {
    const F = BD.firefly;
    for (let i = 0; i < this.flies.length; i++) {
      const s = this.flies[i], f = BD.fireflies[i];
      const a = (t / f.period + f.phase) * TAU;
      s.position.set(f.x * this.w + Math.sin(a) * f.rx, f.y * this.h + Math.sin(a * F.wobbleK + F.wobbleShift) * f.ry);
      s.alpha = F.alpha * (1 - F.twinkle * (0.5 - 0.5 * Math.cos((t / F.twinklePeriod + f.phase * 2) * TAU)));
    }
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.offFrame();
    super.destroy(options);
  }
}
