// The backdrop of the day screens: the sunset picture covering the screen around a focus point, a slow fan of rays,
// and floating dust glints. All three loop forever as functions of time (no timers to restart).
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { rays } from "../../fx/textures";
import { clamp01, inCubic, outQuad } from "../../fx/curves";
import { time } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export class Backdrop extends Container {
  readonly bg = new Sprite();
  readonly rays = new Sprite();
  private dust: Sprite[] = [];
  private w = 390;
  private h = 844;

  constructor(dustCount = 9) {
    super({ label: "backdrop" });
    this.bg.texture = tex("bg2");
    this.bg.anchor.set(0.5, 0.3);
    this.rays.texture = rays("day", "gold3", 0.15);
    this.rays.anchor.set(0.5);
    this.rays.alpha = uiLook.backdrop.raysAlpha;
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
  resize(w: number, h: number, cx = w / 2, cy = h * 0.3, scale = 1): void {
    this.w = w;
    this.h = h;
    const tw = this.bg.texture.width, th = this.bg.texture.height;
    const s = Math.max(w / tw, h / th) * scale;
    // keep the cover: the focus may move only as far as the picture reaches
    this.bg.scale.set(s);
    const hw = (tw * s) / 2;
    this.bg.x = Math.min(hw, Math.max(w - hw, cx));
    const top = th * s * 0.3, bot = th * s * 0.7;
    this.bg.y = Math.min(top, Math.max(h - bot, cy));
    const R = (Math.max(w, h) * 2) / 3;
    this.rays.position.set(w / 2, h * 0.4);
    this.rays.width = this.rays.height = R * 3;
  }

  update(t: number): void {
    this.rays.rotation = (t / 80) * Math.PI * 2;
    const P = 3.4;
    this.dust.forEach((d, i) => {
      const off = hash(i) * 3;
      const k = Math.floor((t + off) / P);
      const u = ((t + off) % P) / P;
      const seed = i * 31 + k;
      const size = 8 + hash(seed) * 12;
      const x = hash(seed + 0.5) * this.w, y0 = (0.2 + hash(seed + 0.7) * 0.75) * this.h;
      const s = u * P; // seconds into this cycle
      const a = s < 0.6 ? outQuad(s / 0.6) * 0.9 : s < 1.8 ? 0.9 : 0.9 * (1 - inCubic(clamp01((s - 1.8) / 0.8)));
      const sc = s < 0.6 ? 0.3 + 0.7 * outQuad(s / 0.6) : s < 1.8 ? 1 : 1 - 0.8 * clamp01((s - 1.8) / 0.8);
      const rise = 40 + hash(seed + 0.9) * 40;
      const m = clamp01(s / time.loop6);
      d.position.set(x, y0 - rise * (0.5 - 0.5 * Math.cos(Math.PI * m)));
      d.rotation = (Math.PI / 2) * m;
      d.alpha = a;
      d.width = d.height = size * sc;
      d.visible = a > 0.01;
    });
  }
}
