// Stretchable frames cut from the art (the old CSS border-image recipes): capsule (button2), panel, jelly fills.
// A frame grows in width and height; its corners keep the size the design gives (border = h/2 for a capsule).
import { Container, Graphics, NineSliceSprite, Sprite, type Texture } from "pixi.js";
import { art, type ArtName } from "../../design/art";
import { tex } from "../../core/assets";
import { band } from "../../fx/textures";
import { uiLook } from "../../design/parts/ui";
import { palette } from "../../design/tokens";
import { smooth } from "./smooth";

/** A 9-slice of an art piece. `border` = the on-screen width of the slice edge in CSS px. */
export class Frame extends Container {
  readonly nine: NineSliceSprite;
  private k = 1;
  private bw: number;
  /** `skin`: another texture cut as `name` is (the violet glass is the green one repainted) */
  constructor(name: ArtName, w: number, h: number, border: number, skin?: Texture) {
    super({ label: name });
    const def = art[name] as { slice?: number[]; srcW?: number };
    const t = skin ?? tex(name);
    const ratio = t.width / (def.srcW ?? t.width);
    const sl = (def.slice ?? [0, 0, 0, 0]).map((v) => v * ratio);
    this.bw = border;
    const k = sl[0] > 0 ? border / sl[0] : 1;
    if (k < 1) {
      // the picture is shown smaller than it is drawn: it is shrunk once, smoothly, to the size its corners have on
      // screen (ui/pixi/smooth.ts), and the frame is cut from that; shrunk by the GPU, its gold edge came out in steps
      const small = smooth(t, t.width * k, t.height * k, { end: 0 });
      const kx = small.width / t.width, ky = small.height / t.height;
      this.nine = new NineSliceSprite({ texture: small, leftWidth: sl[0] * kx, topHeight: sl[1] * ky, rightWidth: sl[2] * kx, bottomHeight: sl[3] * ky });
    } else {
      this.k = k;
      this.nine = new NineSliceSprite({ texture: t, leftWidth: sl[0], topHeight: sl[1], rightWidth: sl[2], bottomHeight: sl[3] });
    }
    this.addChild(this.nine);
    this.resize(w, h);
  }
  resize(w: number, h: number): void {
    this.nine.scale.set(this.k);
    this.nine.width = Math.max(w / this.k, this.nine.leftWidth + this.nine.rightWidth + 1);
    this.nine.height = Math.max(h / this.k, this.nine.topHeight + this.nine.bottomHeight + 1);
  }
  get border(): number {
    return this.bw;
  }
}

/** The gold-framed violet glass pill (old `.cap`). */
export const capsule = (w: number, h: number): Frame => new Frame("button2", w, h, h / 2);
/** The gold-framed panel (old `.pnl`), border width defaults to 20. */
export const panel = (w: number, h: number, border: number = uiLook.frames.panelBorder): Frame => new Frame("panel", w, h, border);
/** Jelly fill: green (bt_glass), gold or pink. */
export const jelly = (w: number, h: number, tone: "green" | "gold" | "pink" = "green"): Frame =>
  new Frame(tone === "green" ? "bt_glass" : tone === "gold" ? "gl_gold" : "gl_pink", w, h, h / 2);

/** A light band that sweeps across a box every `period` seconds (old `.sheen`). It is cut to its box with round ends
 *  (the capsule and jelly frames, radius h/2): the band never passes outside the button or plate (owner 2026-12-14). */
export class Sheen extends Container {
  private sp: Sprite;
  private w: number;
  private clip = new Graphics();
  constructor(w: number, h: number, public period: number = uiLook.sheen.period, public delay: number = uiLook.sheen.delay, alpha: number = uiLook.sheen.alpha) {
    super({ label: "sheen" });
    this.w = w;
    this.sp = new Sprite(band());
    this.sp.anchor.set(0.5);
    this.sp.blendMode = "add";
    this.sp.alpha = alpha;
    this.sp.skew.x = uiLook.sheen.skewX;
    this.addChild(this.sp, this.clip);
    this.sp.mask = this.clip;
    this.resize(w, h);
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.clip.clear().roundRect(0, 0, w, h, h / 2).fill(palette.white);
    this.sp.height = h * uiLook.sheen.heightK;
    this.sp.width = w * uiLook.sheen.widthK;
    this.sp.y = h / 2;
  }
  /** Position by the clock: crosses between 62 % and 90 % of the period (old keyframes). */
  tick(now: number): void {
    const SH = uiLook.sheen;
    const u = (((now / 1000 - this.delay) % this.period) + this.period) % this.period / this.period;
    const p = u < SH.from ? 0 : u > SH.to ? 1 : (u - SH.from) / SH.span;
    const x = -this.w * SH.startK + p * this.w * SH.travelK;
    this.sp.x = x;
    this.sp.visible = p > 0 && p < 1;
  }
}
