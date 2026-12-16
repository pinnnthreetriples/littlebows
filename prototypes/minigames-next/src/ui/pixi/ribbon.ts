// The ribbon (old ds/ribbon.js): a cloth band that waves (a mesh, its columns follow wave(x)), two tails that flutter,
// two gold stars that pulse, and the title laid on the band's arc, riding the same wave. a fixed box, origin top-left.
// The title is centred on the band and never skewed (owner's rule): letters only follow the arc and the wave.
import { Container, MeshPlane, Sprite } from "pixi.js";
import { ribbonTone, type RibbonTone } from "../../design/catalog";
import { tex } from "../../core/assets";
import { Sticker } from "./sticker";
import { uiLook } from "../../design/parts/ui";

const RB = uiLook.ribbon;
const BX = RB.band.x, BW = RB.band.w, BH = (BW * RB.band.texH) / RB.band.texW, RPAD = RB.band.pad, TW = RB.tailW;
const FACE = RB.face;
const COLS = RB.cols;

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

  private said: string;
  /** `k`: the scale the ribbon is drawn at: its title is the same size on the screen on a big ribbon and on a small one */
  constructor(text: string, public tone: RibbonTone = "legend", k = 1) {
    super({ label: "ribbon" });
    this.said = text;
    const T = ribbonTone[tone];
    for (const [name, dir] of [[T.tailL, -1], [T.tailR, 1]] as const) {
      const s = new Sprite(tex(name));
      s.anchor.set(dir < 0 ? 1 : 0, RB.tail.anchorY);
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
    this.title = new Sticker({ text, role: "ribbon", ink: { stroke: T.stroke, under: T.under }, zoom: 1 / k, fit: FACE.max, letters: true, hot: true });
    this.addChild(...this.tails, this.band, ...this.stars, this.title, ...this.starGlow, ...this.glints);
    this.layoutTitle();
  }

  setText(text: string): void {
    // the same words: the letters keep their places on the arc. Laying them out again would read the arc places as the
    // rest ones and push the title along the band on every call (owner 2026-12-14: «ПРОФИЛЬ» flew off the ribbon after
    // a few visits to the profile)
    if (text === this.said) return;
    this.said = text;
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
      this.slots.push({ x: FACE.cx, y: RPAD + BH * RB.titleY, r: 0 });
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
        this.slots.push({ x: FACE.cx + x, y: RPAD + BH * RB.titleY + yy(x) * RB.arcY, r: Math.atan(sl(x)) * RB.arcRot });
      }
    }
    this.title.position.set(0, 0);
  }

  /** wave(px): the cloth's vertical offset at x (amplitude grows toward the ends). */
  private wave(px: number, t: number): number {
    const W = RB.wave;
    const d = (px - W.mid) / W.half;
    return d * d * (W.a * Math.sin(W.aHz * t - Math.abs(d) * W.aLag) + W.b * Math.sin(W.bHz * t + W.bLag * d));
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
      const TL = RB.tail;
      const dir = j ? 1 : -1, ph = j ? TL.phase : 0, ax = j ? BX + BW - TL.inset : BX + TL.inset;
      s.visible = k > RB.minVisible;
      s.position.set(ax, RPAD + BH * TL.y + this.wave(ax, t));
      s.rotation = dir * (TL.rot + TL.rotA * Math.sin(TL.rotAHz * t + ph) + TL.rotB * Math.sin(TL.rotBHz * t + ph));
      s.skew.y = dir * TL.skew * Math.sin(TL.skewHz * t + ph + 1);
      const base = TW / s.texture.width;
      s.scale.set(base * k, base * (TL.sy + TL.syGrow * Math.min(1, k)) * (1 + TL.breath * Math.sin(TL.breathHz * t)));
    });
    // stars
    this.stars.forEach((s, j) => {
      const ST = RB.star;
      const p = j ? ST.phase : 0, x = j ? ST.xRight : ST.xLeft, y = RPAD + ST.y;
      const pulse = Math.pow(Math.max(0, Math.sin(ST.pulseHz * t + p)), ST.pulsePow);
      const d = ST.size * this.starK * (1 + ST.pulseGrow * pulse);
      s.visible = this.starK > RB.minVisible;
      s.position.set(x, y + this.wave(x, t));
      s.width = d;
      s.height = (d * s.texture.height) / s.texture.width;
      s.rotation = RB.starSway * Math.sin(RB.starSwaySpeed * t + p) + (1 - Math.min(1, this.starK)) * RB.starSpinIn;
      const g = this.starGlow[j];
      g.visible = pulse > ST.glowMin && s.visible;
      g.position.copyFrom(s.position);
      g.scale.copyFrom(s.scale);
      g.rotation = s.rotation;
      g.alpha = pulse * RB.glowAlpha;
      const gl = this.glints[j];
      gl.visible = g.visible;
      gl.position.set(s.x - ST.glintDx * d, s.y - ST.glintDy * s.height);
      gl.width = gl.height = RB.glintSize * pulse;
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
