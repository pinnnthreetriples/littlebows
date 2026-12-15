// The backdrop of the day screens: three pictures that sit one behind another (the far sunset sky, the mid stage with its
// curtains and podium, the near glow of bokeh), a slow fan of rays and floating dust glints. They loop forever as functions
// of time (no timers to restart) and move a little against each other: with the camera (setCamera) and the scroll (setScroll).
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { onFrame } from "../../core/loop";
import { current, onQuality } from "../../core/quality";
import { rays } from "../../fx/textures";
import { clamp01, inCubic, outQuad } from "../../fx/curves";
import { time } from "../../design/tokens";
import { backdropLook as BD } from "../../design/parts/backdrop";

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; // not-look: hash constants of a noise function
  return x - Math.floor(x);
};

export class Backdrop extends Container {
  readonly far = new Sprite();
  readonly mid = new Sprite();
  readonly near = new Sprite();
  readonly rays = new Sprite();
  private dust: Sprite[] = [];
  private w: number = BD.size.w;
  private h: number = BD.size.h;
  private cx = BD.size.w / 2;
  private cy = BD.size.h * BD.focusY;
  private cam = 0;
  private scroll = 0;
  private now = 0;
  private offFrame: () => void;
  private offQuality: () => void;

  constructor(dustCount: number = BD.dustCount) {
    super({ label: "backdrop" });
    this.far.texture = tex("bg_far");
    this.far.anchor.set(0.5, BD.far.anchorY);
    this.mid.texture = tex("bg_mid");
    this.mid.anchor.set(0.5, 1);
    this.mid.alpha = BD.mid.alpha;
    this.near.texture = tex("bg_near");
    this.near.anchor.set(0.5);
    this.near.alpha = BD.near.alpha;
    this.near.blendMode = "add";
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
    this.addChild(this.far, this.rays, this.mid, this.near, ...this.dust);
    const lite = (): void => { this.near.visible = current() !== "lite"; };
    lite();
    this.offQuality = onQuality(lite);
    this.offFrame = onFrame((_dt, now) => {
      this.now = now / 1000;
      this.place();
    });
  }

  /** Cover w×h; the focus (the sun of the far sky) stays at (cx, cy) of the screen as far as the picture reaches. */
  resize(w: number, h: number, cx = w / 2, cy = h * BD.focusY): void {
    this.w = w;
    this.h = h;
    this.cx = cx;
    this.cy = cy;
    const R = (Math.max(w, h) * 2) / 3;
    this.rays.position.set(w / 2, h * BD.raysY);
    this.rays.width = this.rays.height = R * 3;
    this.place();
  }

  /** 0 on the home, 1 when the camera has moved in on the wheel: the layers grow by different amounts. */
  setCamera(k: number): void {
    this.cam = clamp01(k);
    this.place();
  }

  /** The page scrolled by y px (>= 0): the near layer follows it most, the far one hardly at all. */
  setScroll(y: number): void {
    this.scroll = Math.max(0, y);
    this.place();
  }

  /** Lays the three pictures out for the current size, camera, scroll and time. */
  private place(): void {
    const { w, h, cx, cy, cam, scroll, now } = this;
    const zoom = (s: Sprite, x: number, y: number, k: number): void => {
      const z = 1 + k * cam;
      s.scale.set(s.scale.x * z);
      s.position.set(cx + (x - cx) * z, cy + (y - cy) * z);
    };
    // far: cover with room to spare, the sun stays under the wheel
    const F = BD.far;
    const ft = this.far.texture;
    const fs = Math.max(w / ft.width, h / ft.height) * F.overscan;
    this.far.scale.set(fs);
    const fhw = (ft.width * fs) / 2;
    const fx = Math.min(fhw, Math.max(w - fhw, cx));
    const top = ft.height * fs * F.anchorY, bot = ft.height * fs * F.below;
    const fy = Math.min(top, Math.max(h - bot, cy));
    zoom(this.far, fx + Math.sin((now / F.swayPeriod) * Math.PI * 2) * F.swayX, fy - scroll * F.scrollK, F.camGrow);
    // mid: its width fits the screen, the podium sits at the bottom and hangs a little below it
    const M = BD.mid;
    const mt = this.mid.texture;
    const ms = w / mt.width;
    this.mid.scale.set(ms);
    zoom(this.mid, w / 2, h + mt.height * ms * M.bleed - Math.min(scroll * M.scrollK, M.scrollMax), M.camGrow);
    // near: cover, floats on slow sways
    const N = BD.near;
    const nt = this.near.texture;
    this.near.scale.set(Math.max(w / nt.width, h / nt.height) * N.overscan);
    zoom(
      this.near,
      w / 2 + Math.sin((now / N.swayPeriodX) * Math.PI * 2) * N.swayX,
      h / 2 + Math.sin((now / N.swayPeriodY) * Math.PI * 2) * N.swayY - scroll * N.scrollK,
      N.camGrow,
    );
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

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.offFrame();
    this.offQuality();
    super.destroy(options);
  }
}
