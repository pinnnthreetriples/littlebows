// The backdrop of the day screens: the sunset picture covering the screen around a focus point, a slow fan of rays,
// and floating dust glints. All three loop forever as functions of time (no timers to restart).
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { rays } from "../../fx/textures";
import { clamp01, inCubic, outQuad } from "../../fx/curves";
import { time } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";

const BD = uiLook.backdrop;
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; // not-look: hash constants of a noise function
  return x - Math.floor(x);
};

export class Backdrop extends Container {
  readonly bg = new Sprite();
  readonly rays = new Sprite();
  private dust: Sprite[] = [];
  private w: number = BD.size.w;
  private h: number = BD.size.h;

  constructor(dustCount: number = BD.dustCount) {
    super({ label: "backdrop" });
    this.bg.texture = tex("bg2");
    this.bg.anchor.set(0.5, BD.bgAnchorY);
    this.rays.texture = rays("day", "gold3", BD.raysTex);
    this.rays.anchor.set(0.5);
    this.rays.alpha = BD.raysAlpha;
    this.rays.blendMode = "add";
    for (let i = 0; i < dustCount; i++) {
      const d = new Sprite(tex("fx_glint"));
      d.anchor.set(0.5);
      d.blendMode = "add";
      this.dust.push(d);
    }
    this.addChild(this.bg, this.rays, ...this.dust);
  }

  /** Cover w×h; the picture's point (fx, fy as fractions of it) stays at (cx, cy) of the screen. */
  resize(w: number, h: number, cx = w / 2, cy = h * BD.focusY, scale = 1): void {
    this.w = w;
    this.h = h;
    const tw = this.bg.texture.width, th = this.bg.texture.height;
    const s = Math.max(w / tw, h / th) * scale;
    // keep the cover: the focus may move only as far as the picture reaches
    this.bg.scale.set(s);
    const hw = (tw * s) / 2;
    this.bg.x = Math.min(hw, Math.max(w - hw, cx));
    const top = th * s * BD.bgAnchorY, bot = th * s * BD.bgBelow;
    this.bg.y = Math.min(top, Math.max(h - bot, cy));
    const R = (Math.max(w, h) * 2) / 3;
    this.rays.position.set(w / 2, h * BD.raysY);
    this.rays.width = this.rays.height = R * 3;
  }

  update(t: number): void {
    this.rays.rotation = (t / BD.raysTurn) * Math.PI * 2;
    const P = BD.dust.period;
    const D = BD.dust;
    this.dust.forEach((d, i) => {
      const off = hash(i) * D.offSpan;
      const k = Math.floor((t + off) / P);
      const u = ((t + off) % P) / P;
      const seed = i * D.seedStep + k;
      const size = D.sizeMin + hash(seed) * D.sizeSpan;
      const x = hash(seed + D.seedX) * this.w, y0 = (D.yMin + hash(seed + D.seedY) * D.ySpan) * this.h;
      const s = u * P; // seconds into this cycle
      const a = s < D.inEnd ? outQuad(s / D.inEnd) * D.alpha : s < D.holdEnd ? D.alpha : D.alpha * (1 - inCubic(clamp01((s - D.holdEnd) / D.outSpan)));
      const sc = s < D.inEnd ? D.scaleFrom + D.scaleGrow * outQuad(s / D.inEnd) : s < D.holdEnd ? 1 : 1 - D.scaleShrink * clamp01((s - D.holdEnd) / D.outSpan);
      const rise = D.riseMin + hash(seed + D.seedRise) * D.riseSpan;
      const m = clamp01(s / time.loop6);
      d.position.set(x, y0 - rise * (0.5 - 0.5 * Math.cos(Math.PI * m)));
      d.rotation = (Math.PI / 2) * m;
      d.alpha = a;
      d.width = d.height = size * sc;
      d.visible = a > D.minAlpha;
    });
  }
}
