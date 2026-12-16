// The backdrop of the day screens: the midnight-blue big top. Pictures one behind another (the far tent, the wheel's shadow, a
// soft gold glow round the wheel, the frame of poles, valance and ring band), the bulbs' glows and a few gold motes. They
// loop forever as functions of time (no timers to restart) and move a little against each other: with the camera
// (setCamera) and the scroll (setScroll). Still on the lite quality / with reduced motion: the pictures stay, the motion
// goes (the twinkle and the motes only on high and ultra).
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { onFrame } from "../../core/loop";
import { current } from "../../core/quality";
import { clamp01 } from "../../fx/curves";
import { palette } from "../../design/tokens";
import { backdropLook as BD } from "../../design/parts/backdrop";

const TAU = Math.PI * 2;

const glow = (color: keyof typeof palette): Sprite => {
  const s = new Sprite(tex("bg_glow"));
  s.anchor.set(0.5);
  s.blendMode = "add";
  s.tint = palette[color];
  return s;
};

export class Backdrop extends Container {
  readonly far = new Sprite();
  readonly frame = new Sprite();
  readonly halo = glow(BD.halo.color);
  readonly shadow = new Sprite();
  /** the bulbs' glows, all drawn together over the frame (one additive batch) */
  private bulbs: Sprite[] = BD.bulbs.map(() => glow(BD.bulb.color));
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
  private cam = 0;
  private scroll = 0;
  private now = 0;
  private still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private offFrame: () => void;

  constructor() {
    super({ label: "backdrop" });
    this.far.texture = tex("bg_far");
    this.far.anchor.set(0.5, BD.far.anchorY);
    this.frame.texture = tex("bg_frame");
    this.frame.anchor.set(0.5, BD.far.anchorY);
    this.shadow.texture = tex("bg_glow");
    this.shadow.anchor.set(0.5);
    this.shadow.tint = palette[BD.shadow.color];
    this.addChild(this.far, this.shadow, this.halo, this.frame, ...this.bulbs, ...this.flies);
    this.offFrame = onFrame((_dt, now) => {
      this.now = now / 1000;
      this.place();
    });
  }

  /** Cover w×h; the focus (the open centre) stays at (cx, cy) of the screen as far as the picture reaches; k = the home's scale. */
  resize(w: number, h: number, cx = w / 2, cy = h * BD.focusY, k = 1): void {
    this.w = w;
    this.h = h;
    this.cx = cx;
    this.cy = cy;
    this.k = k;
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
    // the scroll lifts it a little, never past its bottom edge: the page's end lies on the tent too
    const fyS = Math.max(h - bot, fy - scroll * F.scrollK);
    zoom(this.far, fx + Math.sin((now / F.swayPeriod) * TAU) * F.swayX, fyS, F.camGrow);
    // frame: the far picture's size and place (no sway), nearer
    const rt = this.frame.texture;
    this.frame.scale.set((fs * ft.width) / rt.width);
    zoom(this.frame, fx, Math.max(h - bot, fy - scroll * BD.frame.scrollK), BD.frame.camGrow);
    // the wheel's shadow, under the rim; it goes as the camera moves in (the wheel leaves the backdrop's scale)
    const S = BD.shadow, rim = S.rimAt1 * this.k;
    this.shadow.width = this.shadow.height = rim * S.size;
    this.shadow.alpha = S.alpha * (1 - cam);
    this.shadow.position.set(cx, cy + rim * S.drop - scroll);
    // the glow round the wheel's rim: a soft round picture, breathing slowly
    const H = BD.halo;
    this.halo.width = this.halo.height = w * H.width;
    this.halo.alpha = H.alpha * (1 - H.breath * (0.5 - 0.5 * Math.cos((now / H.breathPeriod) * TAU)));
    zoom(this.halo, cx, cy, H.camGrow);
    // bulbs: each on its picture, twinkling (two waves multiplied) on high and ultra
    const B = BD.bulb;
    const twinkle = move && (lvl === "high" || lvl === "ultra");
    BD.bulbs.forEach((b, i) => {
      const pic = b.on === "frame" ? this.frame : this.far, t = pic.texture, g = this.bulbs[i];
      g.width = g.height = t.width * pic.scale.x * B.width;
      g.position.set(pic.x + (b.u - 0.5) * t.width * pic.scale.x, pic.y + (b.v - F.anchorY) * t.height * pic.scale.y);
      const a = (now / B.period + b.phase * B.phaseSpread) * TAU;
      g.alpha = B.alpha * (twinkle ? 1 - B.twinkle * (0.5 - 0.5 * Math.sin(a) * Math.sin(a * B.fastK)) : 1);
    });
  }

  /** Gold motes on slow loops of the scene's clock (hidden below the high quality and with reduced motion). */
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
