// The ribbon (old ds/ribbon.js): a cloth band that waves (a mesh, its columns follow wave(x)), two tails that flutter,
// two gold stars that pulse, and the title laid on a circular arc over the band's face, riding the same wave. a fixed
// box, origin top-left. The title is centred on the band and never skewed (owner's rule): letters only follow the arc
// (owner 2026-12-18: a smooth arc like a semicircle of text, not a staircase) and the wave.
import { Container, MeshPlane, Sprite } from "pixi.js";
import { ribbonTone, type RibbonTone } from "../../design/catalog";
import { tex } from "../../core/assets";
import { Sticker, type StickerOpts } from "./sticker";
import { pic } from "./kit";
import { uiLook } from "../../design/parts/ui";

const RB = uiLook.ribbon;
const BX = RB.band.x, BW = RB.band.w, BH = (BW * RB.band.texH) / RB.band.texW, RPAD = RB.band.pad, TW = RB.tailW;
const FACE = RB.face;
const COLS = RB.cols;

/** Places on a circle of radius `r` whose top is the origin: each letter's middle `s` along the arc from the top
 *  (negative: left), its rotation the tangent's there. Every ribbon's title is laid out by this one arc. */
export function onArc(along: number[], r: number): { x: number; y: number; r: number }[] {
  return along.map((s) => {
    const a = s / r;
    return { x: r * Math.sin(a), y: r * (1 - Math.cos(a)), r: a };
  });
}

export class Ribbon extends Container {
  /** the title's middle on the band (box units): the point a ribbon or its title grows and shrinks around when it pops
   *  (the box's top-left corner made both slide sideways: owner 2026-12-19, «ТВОЁ ВИДЕО» jerked to the right) */
  static readonly mid = { x: FACE.cx, y: RPAD + BH * RB.titleY };
  private band: MeshPlane;
  private bandY: Float32Array;
  private tails: Sprite[] = [];
  private stars: Sprite[] = [];
  private starGlow: Sprite[] = [];
  title: Sticker;
  private readonly look: Omit<StickerOpts, "text">;
  private slots: { x: number; y: number; r: number }[] = [];
  /** 0..1: how far the tails and stars are out (entrance) */
  tailK = 1;
  starK = 1;

  private said: string;
  /** `k`: the scale the ribbon is drawn at: its title is the same size on the screen on a big ribbon and on a small one;
   *  `shown`: the scale of the stage it stands on (sticker.ts); `hot`: its letters flash (letters.ts `stamp`: the win window's),
   *  so their glowing twins are drawn too: a picture twice as big in the atlas, which never gives a page back;
   *  `short`: the shorter wording that a small ribbon says where the full one would be squeezed too hard (sticker.ts) */
  constructor(text: string, public tone: RibbonTone = "legend", k = 1, shown = 1, hot = false, short?: string) {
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
    // drawn at their largest size on the band (the pulse's top), so the 220-px frame is not shrunk in one GPU step
    const starW = RB.star.size * (1 + RB.star.pulseGrow);
    for (const _ of [0, 1]) {
      this.stars.push(pic("rb_star", starW));
      const g = pic("rb_star", starW);
      g.blendMode = "add";
      this.starGlow.push(g);
    }
    this.look = { role: "ribbon", ink: T, zoom: 1 / k, shown, fit: FACE.max, letters: true, hot };
    this.title = new Sticker({ text, short, ...this.look });
    this.addChild(...this.tails, this.band, ...this.stars, this.title, ...this.starGlow);
    this.layoutTitle();
  }

  /** Words it will say later are drawn now: a change of them then draws nothing. */
  ahead(words: readonly (readonly [text: string, short?: string])[]): void {
    for (const [text, short] of words) new Sticker({ text, short, ...this.look }).destroy();
  }

  setText(text: string, short?: string): void {
    // the same words: the letters keep their places on the arc. Laying them out again would read the arc places as the
    // rest ones and push the title along the band on every call (owner 2026-12-14: «ПРОФИЛЬ» flew off the ribbon after
    // a few visits to the profile)
    if (text === this.said) return;
    this.said = text;
    this.title.say(text, short);
    this.layoutTitle();
  }

  /** The letters on the arc, centred on the band: the sticker's own layout (centred around 0) is their arc length. */
  private layoutTitle(): void {
    const parts = this.title.parts;
    const along = parts.length <= 1 ? [0] : parts.map((p) => p.x);
    this.slots = onArc(along, RB.arcR * BW).map((a) => ({ x: FACE.cx + a.x, y: RPAD + BH * RB.titleY + a.y, r: a.r }));
    // at scale 1 it stands where it did; a pop of the title's scale grows it from its own middle
    this.title.pivot.set(Ribbon.mid.x, Ribbon.mid.y);
    this.title.position.set(Ribbon.mid.x, Ribbon.mid.y);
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
