// The ribbon (old ds/ribbon.js): a cloth band that waves (a mesh, its columns follow wave(x)), two tails that flutter,
// two gold stars that pulse, and the title laid on the band's arc, riding the same wave. 362 × 140 box, origin top-left.
// The title is centred on the band and never skewed (owner's rule): letters only follow the arc and the wave.
import { Container, MeshPlane, Sprite } from "pixi.js";
import { ribbonTone, type RibbonTone } from "../../design/catalog";
import { tex } from "../../core/assets";
import { Sticker } from "./sticker";
import { uiLook } from "../../design/parts/ui";

const BX = 16, BW = 330, BH = (330 * 262) / 700, RPAD = 14, TW = 86;
const FACE = { a: 0.00148, b: -0.527, c: 83, cx: 181, max: 192 };
const COLS = 28;

export class Ribbon extends Container {
  private band: MeshPlane;
  private bandY: Float32Array;
  private tails: Sprite[] = [];
  private stars: Sprite[] = [];
  private starGlow: Sprite[] = [];
  private glints: Sprite[] = [];
  title: Sticker;
  private slots: { x: number; y: number; r: number }[] = [];
  /** 0..1: how far the tails and stars are out (entrance) */
  tailK = 1;
  starK = 1;

  constructor(text: string, public tone: RibbonTone = "legend") {
    super({ label: "ribbon" });
    const T = ribbonTone[tone];
    for (const [name, dir] of [[T.tailL, -1], [T.tailR, 1]] as const) {
      const s = new Sprite(tex(name));
      s.anchor.set(dir < 0 ? 1 : 0, 0.3);
      this.tails.push(s);
    }
    this.band = new MeshPlane({ texture: tex(T.band), verticesX: COLS, verticesY: 2 });
    this.band.position.set(BX, RPAD);
    this.band.width = BW;
    this.band.height = BH;
    const buf = this.band.geometry.getBuffer("aPosition");
    this.bandY = new Float32Array((buf.data as Float32Array).slice());
    for (const _ of [0, 1]) {
      const s = new Sprite(tex("rb_star"));
      s.anchor.set(0.5);
      this.stars.push(s);
      const g = new Sprite(tex("rb_star"));
      g.anchor.set(0.5);
      g.blendMode = "add";
      this.starGlow.push(g);
      const gl = new Sprite(tex("fx_glint"));
      gl.anchor.set(0.5);
      gl.blendMode = "add";
      this.glints.push(gl);
    }
    this.title = new Sticker({ text, style: "title", tone: { stroke: T.stroke, under: T.under }, fit: FACE.max, letters: true, hot: true });
    this.addChild(...this.tails, this.band, ...this.stars, this.title, ...this.starGlow, ...this.glints);
    this.layoutTitle();
  }

  setText(text: string): void {
    this.title.text = text;
    this.layoutTitle();
  }

  /** Letters spaced by arc length along the face parabola, centred on the band. */
  private layoutTitle(): void {
    const parts = this.title.parts;
    const y = (x: number) => FACE.a * x * x + FACE.b * x + FACE.c;
    const slope = (x: number) => 2 * FACE.a * x + FACE.b;
    // parabola in band px is relative to cx: x' = x - cx
    const yy = (x: number) => y(x + FACE.cx) - y(FACE.cx);
    const sl = (x: number) => slope(x + FACE.cx);
    this.slots = [];
    if (parts.length <= 1) {
      this.slots.push({ x: FACE.cx, y: RPAD + BH * 0.47, r: 0 });
    } else {
      // positions along x from the sticker's own layout (already centred around 0), mapped to arc length
      for (const p of parts) {
        let s = 0, x = 0;
        const target = p.x, dir = Math.sign(target) || 1;
        while (Math.abs(s) < Math.abs(target)) {
          const dx = 0.5 * dir;
          s += Math.hypot(dx, yy(x + dx) - yy(x)) * dir;
          x += dx;
        }
        this.slots.push({ x: FACE.cx + x, y: RPAD + BH * 0.47 + yy(x) * 0.18, r: Math.atan(sl(x)) * 0.18 });
      }
    }
    this.title.position.set(0, 0);
  }

  /** wave(px): the cloth's vertical offset at x (amplitude grows toward the ends). */
  private wave(px: number, t: number): number {
    const d = (px - 181) / 181;
    return d * d * (6.5 * Math.sin(2.7 * t - Math.abs(d) * 4.4) + 2.6 * Math.sin(4.6 * t + 3.1 * d));
  }

  update(t: number): void {
    // band columns
    const buf = this.band.geometry.getBuffer("aPosition");
    const data = buf.data as Float32Array;
    const sx = BW / this.band.texture.width;
    for (let i = 0; i < data.length; i += 2) {
      const px = BX + data[i] * sx;
      data[i + 1] = this.bandY[i + 1] + this.wave(px, t) / (BH / this.band.texture.height);
    }
    buf.update();
    // tails
    const k = this.tailK;
    this.tails.forEach((s, j) => {
      const dir = j ? 1 : -1, ph = j ? 1.9 : 0, ax = j ? BX + BW - 72 : BX + 72;
      s.visible = k > 0.01;
      s.position.set(ax, RPAD + BH * 0.76 + this.wave(ax, t));
      s.rotation = dir * (0.2 + 0.07 * Math.sin(1.9 * t + ph) + 0.03 * Math.sin(4.3 * t + ph));
      s.skew.y = dir * 0.1 * Math.sin(2.7 * t + ph + 1);
      const base = TW / s.texture.width;
      s.scale.set(base * k, base * (0.6 + 0.4 * Math.min(1, k)) * (1 + 0.05 * Math.sin(3.3 * t)));
    });
    // stars
    this.stars.forEach((s, j) => {
      const p = j ? 1.7 : 0, x = j ? 302 : 60, y = 88;
      const pulse = Math.pow(Math.max(0, Math.sin(2.1 * t + p)), 6);
      const d = 40 * this.starK * (1 + 0.2 * pulse);
      s.visible = this.starK > 0.01;
      s.position.set(x, y + this.wave(x, t));
      s.width = d;
      s.height = (d * s.texture.height) / s.texture.width;
      s.rotation = uiLook.ribbon.starSway * Math.sin(uiLook.ribbon.starSwaySpeed * t + p) + (1 - Math.min(1, this.starK)) * uiLook.ribbon.starSpinIn;
      const g = this.starGlow[j];
      g.visible = pulse > 0.02 && s.visible;
      g.position.copyFrom(s.position);
      g.scale.copyFrom(s.scale);
      g.rotation = s.rotation;
      g.alpha = pulse * uiLook.ribbon.glowAlpha;
      const gl = this.glints[j];
      gl.visible = g.visible;
      gl.position.set(s.x - 0.2 * d, s.y - 0.22 * s.height);
      gl.width = gl.height = uiLook.ribbon.glintSize * pulse;
      gl.alpha = pulse;
    });
    // title letters ride the arc and the wave (rest offsets kept by letter motions on top)
    const parts = this.title.parts;
    for (let i = 0; i < parts.length; i++) {
      const sl = this.slots[i];
      if (!sl) continue;
      const p = parts[i];
      p.x = sl.x;
      p.y = sl.y + this.wave(sl.x, t);
      p.rotation = sl.r;
    }
    for (let i = 0; i < this.title.hots.length; i++) if (this.title.hots[i].visible) this.title.setHot(i, this.title.hots[i].alpha);
  }
}
