// The backdrop of the day screens: the night garden. Pictures that sit one behind another (the far garden, a soft glow round the wheel,
// hanging lanterns that sway and flicker, the foliage frame at both edges) and a few fireflies. They loop forever as functions of
// time (no timers to restart) and move a little against each other: with the camera (setCamera) and the scroll (setScroll).
// Still on the lite quality / with reduced motion: the pictures stay, the motion goes (the flicker and the fireflies only on high and ultra).
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { onFrame } from "../../core/loop";
import { current } from "../../core/quality";
import { clamp01 } from "../../fx/curves";
import { palette } from "../../design/tokens";
import { backdropLook as BD } from "../../design/parts/backdrop";

const TAU = Math.PI * 2;

/** One hanging lantern: pivot at the start of its cord (it swings from there), the lit glow on its body. */
class Lantern extends Container {
  readonly body: Sprite;
  readonly glow: Sprite;
  constructor(readonly spec: (typeof BD.lanterns)[number]) {
    super({ label: "lantern" });
    this.body = new Sprite(tex(spec.art));
    this.body.anchor.set(0.5, 0);
    this.glow = new Sprite(tex("bg_glow"));
    this.glow.anchor.set(0.5);
    this.glow.blendMode = "add";
    const L = BD.lantern;
    this.glow.tint = palette[spec.art.includes("_t") ? L.glow.tealColor : L.glow.lilacColor];
    this.glow.position.set(0, this.body.height * L.bodyY);
    this.glow.width = this.glow.height = this.body.width * L.glow.width;
    this.addChild(this.glow, this.body);
  }
}

export class Backdrop extends Container {
  readonly far = new Sprite();
  readonly halo = new Sprite();
  readonly sideL = new Sprite();
  readonly sideR = new Sprite();
  private lanterns: Lantern[] = BD.lanterns.map((s) => new Lantern(s));
  private flies: Sprite[] = BD.fireflies.map((f) => {
    const s = new Sprite(tex("bg_glow"));
    s.anchor.set(0.5);
    s.blendMode = "add";
    s.tint = palette[f.color];
    s.width = s.height = f.size;
    return s;
  });
  private w: number = BD.size.w;
  private h: number = BD.size.h;
  private cx = BD.size.w / 2;
  private cy = BD.size.h * BD.focusY;
  private cam = 0;
  private scroll = 0;
  private now = 0;
  private still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private offFrame: () => void;

  constructor() {
    super({ label: "backdrop" });
    this.far.texture = tex("bg_far");
    this.far.anchor.set(0.5, BD.far.anchorY);
    this.halo.texture = tex("bg_glow");
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette[BD.halo.color];
    this.sideL.texture = tex("bg_side_l");
    this.sideL.anchor.set(0, 1);
    this.sideR.texture = tex("bg_side_r");
    this.sideR.anchor.set(1, 1);
    this.addChild(this.far, this.halo, this.sideL, this.sideR, ...this.lanterns, ...this.flies);
    this.offFrame = onFrame((_dt, now) => {
      this.now = now / 1000;
      this.place();
    });
  }

  /** Cover w×h; the focus (the open centre) stays at (cx, cy) of the screen as far as the picture reaches. */
  resize(w: number, h: number, cx = w / 2, cy = h * BD.focusY): void {
    this.w = w;
    this.h = h;
    this.cx = cx;
    this.cy = cy;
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

  /** Lays the pictures out for the current size, camera, scroll and time. */
  private place(): void {
    const { w, h, cx, cy, cam, scroll } = this;
    const lvl = current();
    const move = !this.still;
    const now = move ? this.now : 0;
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
    zoom(this.far, fx + Math.sin((now / F.swayPeriod) * TAU) * F.swayX, fy - scroll * F.scrollK, F.camGrow);
    // the glow round the wheel's rim: a soft round picture, breathing slowly
    const H = BD.halo;
    this.halo.width = this.halo.height = w * H.width;
    this.halo.alpha = H.alpha * (1 - H.breath * (0.5 - 0.5 * Math.cos((now / H.breathPeriod) * TAU)));
    zoom(this.halo, cx, cy, H.camGrow);
    // sides: the strips are as tall as the screen (plus the bleed below); only `inset` of the leaves shows on a narrow screen
    const S = BD.side;
    const st = this.sideL.texture;
    // as tall as the screen (plus the bleed); on a wide screen it grows (up to `growMax` times) until the leaves show their `inset`, the top then leaves the screen
    const fit = (h * (1 + S.bleed)) / st.height;
    const ss = Math.min(Math.max(fit, (S.inset * w) / (st.width * S.colShare)), fit * S.growMax);
    const off = Math.max(0, st.width * S.colShare * ss - S.inset * w);
    this.sideL.scale.set(ss);
    this.sideR.scale.set(ss);
    const sy = h * (1 + S.bleed) - Math.min(scroll * S.scrollK, h * S.bleed);
    zoom(this.sideL, -off, sy, S.camGrow);
    zoom(this.sideR, w + off, sy, S.camGrow);
    // lanterns: pinned to their strip (same scale, same parallax), each swinging on its own period
    const sw = st.width * ss, sh = st.height * ss;
    const Ln = BD.lantern;
    const flicker = move && (lvl === "high" || lvl === "ultra");
    const swing = move && lvl !== "lite";
    for (const l of this.lanterns) {
      const p = l.spec;
      const x = p.side === "l" ? -off + p.u * sw : w + off - p.u * sw;
      const y = sy - sh + p.v * sh;
      // none hangs in the header (profile, currency): on a short screen the top ones are left out
      l.visible = y >= Ln.headerY;
      const k = (p.size * sh) / l.body.texture.height;
      const per = Ln.period * (1 + (p.phase - 0.5) * Ln.periodSpread);
      l.scale.set(k);
      l.rotation = swing ? ((Math.sin((now / per + p.phase) * TAU) * Ln.swayDeg) / 180) * Math.PI : 0;
      l.glow.alpha = Ln.glow.alpha * (flicker ? 1 - Ln.glow.flicker * (0.5 - 0.5 * Math.sin((now / Ln.glow.flickerPeriod + p.phase * Ln.glow.phaseSpread) * TAU) * Math.sin(((now * Ln.glow.fastK) / Ln.glow.flickerPeriod + p.phase) * TAU)) : 1);
      zoom(l, x, y, Ln.camGrow);
    }
  }

  /** Fireflies on slow loops of the scene's clock (hidden below the high quality and with reduced motion). */
  update(t: number): void {
    const lvl = current();
    const on = !this.still && (lvl === "high" || lvl === "ultra");
    const F = BD.firefly;
    this.flies.forEach((s, i) => {
      s.visible = on;
      if (!on) return;
      const f = BD.fireflies[i];
      const a = (t / f.period + f.phase) * TAU;
      s.position.set(f.x * this.w + Math.sin(a) * f.rx, f.y * this.h + Math.sin(a * F.wobbleK + F.wobbleShift) * f.ry);
      s.alpha = F.alpha * (1 - F.twinkle * (0.5 - 0.5 * Math.cos((t / F.twinklePeriod + f.phase * 2) * TAU)));
    });
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.offFrame();
    super.destroy(options);
  }
}
