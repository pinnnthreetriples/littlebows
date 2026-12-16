// The lamp button (old ds/fx.js layerBtn): gold frame, green (or violet) glass, a light band sweeping over the glass,
// a ring of lamps with a running light, the label in sticker text. Origin at its centre.
// Variant «choice» (the deck's ПРОДАТЬ / ОСТАВИТЬ): its own frame with the lamps in its sockets, a violet or blue glass,
// a medal with an icon on the left, the word and a line under it; it leans (grows, lights up) while the card is dragged
// towards it and flashes when its side is chosen.
// `h`: a longer button of a given height (two buttons of one height side by side): the frame and the glass stretch
// between their round ends, the lamp ring runs along the longer stadium with more lamps.
import gsap from "gsap";
import { CanvasSource, Container, NineSliceSprite, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import type { ArtName } from "../../design/art";
import { Sticker, type StickerOpts } from "./sticker";
import { pic, pressable } from "./kit";
import { ease, palette, time } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { glow } from "../../fx/textures";
import { deckLook } from "../../design/parts/deck";

const L = uiLook.lampButton;
const N = L.lamps;
const CH = L.choice;

/** the «choice» variant: which glass, the icon on the medal (and its width key), the line under the word */
export interface ChoiceOpts { glass: "violet" | "blue"; icon: ArtName; iconSize: keyof typeof CH.icon; sub: string }

/** The violet glass: the green glass picture with its hues turned, baked once (a tint only darkens green). */
let violetTex: Texture | null = null;
function violetGlass(): Texture {
  if (violetTex) return violetTex;
  const g = tex("bt_glass"), r = g.source.resolution;
  const w = Math.round(g.frame.width * r), h = Math.round(g.frame.height * r);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.drawImage(g.source.resource as CanvasImageSource, g.frame.x * r, g.frame.y * r, w, h, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h), d = img.data;
  const a = (L.violet.deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), s = L.violet.saturate, b = L.violet.brightness;
  const V = L.violet;
  for (let i = 0; i < d.length; i += 4) {
    const rgb = [d[i], d[i + 1], d[i + 2]];
    const out = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, j) => sum + (V.base[k][j] + cs * V.byCos[k][j] + sn * V.bySin[k][j]) * rgb[j], 0));
    const grey = out[0] * V.luma[0] + out[1] * V.luma[1] + out[2] * V.luma[2];
    for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (grey + (out[k] - grey) * s) * b));
  }
  c.putImageData(img, 0, 0);
  violetTex = new Texture({ source: new CanvasSource({ resource: cv }) });
  return violetTex;
}
export class LampButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the glass (other layers go just above it) */
  readonly glass: Sprite | NineSliceSprite;
  private band: Sprite | NineSliceSprite;
  private lampsOff: Sprite[] = [];
  private lampsOn: Sprite[] = [];
  private star: Sprite;
  word: Sticker;
  /** how its word is drawn (to draw its other words ahead with warmStickers) */
  readonly wordOpts: Omit<StickerOpts, "text">;
  private t0 = Math.random() * L.phaseSpan;
  /** the line under the word (choice variant) */
  sub: Sticker | null = null;
  private flashSp: Sprite | null = null;
  private leanK = 0;
  constructor(text: string, w: number, opts: { violet?: boolean; onTap?: () => void; fit?: number; tone?: { size: number; sw: number; depth: number }; choice?: ChoiceOpts; kind?: keyof typeof L.kinds; h?: number } = {}) {
    super({ label: "lampButton" });
    this.w = w;
    if (opts.choice) {
      this.h = (w * CH.ratio.h) / CH.ratio.w;
      [this.glass, this.band, this.star, this.word, this.wordOpts] = this.buildChoice(text, opts.choice);
      if (opts.onTap) pressable(this, opts.onTap, { scale: L.pressScale, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
      return;
    }
    // b: the width of a button of this height in the picture's own proportions (= w unless `h` makes it longer)
    this.h = Math.min(opts.h ?? Infinity, (w * L.ratio.h) / L.ratio.w);
    const b = (this.h * L.ratio.w) / L.ratio.h, gw = w - b * (1 - L.glass.w), gh = this.h * L.glass.h;
    const kind = opts.kind ? L.kinds[opts.kind] : null;
    const glassTex = opts.violet ? violetGlass() : kind ? tex(kind.glass) : tex("bt_glass");
    const fr = this.piece(tex("bt_frame"), w, this.h, b);
    this.glass = this.piece(glassTex, gw, gh, b * L.glass.w);
    this.glass.y = this.h * (L.glass.top + L.glass.h / 2) - this.h / 2;
    this.band = this.piece(tex("bt_glass"), gw, gh, b * L.glass.w);
    this.band.blendMode = "add";
    this.band.tint = palette.white;
    this.band.alpha = 0;
    this.band.y = this.glass.y;
    const bs = L.lampSize * b;
    // lamp ring: a stadium around the glass (a longer one carries more lamps, as far apart)
    const R = L.ring.r * b, X0 = L.ring.x0 * b, LL = w - 2 * X0, YC = L.ring.yc * b;
    const per = 2 * LL + 2 * Math.PI * R, n0 = Math.round((N * per) / (2 * (b - 2 * X0) + 2 * Math.PI * R));
    for (let n = 0; n < n0; n++) {
      const s = ((n + 0.5) / n0) * per;
      let x: number, y: number;
      if (s < LL) [x, y] = [X0 + s, YC - R];
      else if (s < LL + Math.PI * R) {
        const a = (s - LL) / R - Math.PI / 2;
        [x, y] = [X0 + LL + R * Math.cos(a), YC + R * Math.sin(a)];
      } else if (s < 2 * LL + Math.PI * R) [x, y] = [X0 + LL - (s - LL - Math.PI * R), YC + R];
      else {
        const a = (s - 2 * LL - Math.PI * R) / R + Math.PI / 2;
        [x, y] = [X0 + R * Math.cos(a), YC + R * Math.sin(a)];
      }
      const off = new Sprite(tex("bt_off"));
      off.anchor.set(0.5);
      off.width = off.height = bs;
      off.position.set(x - w / 2, y - this.h / 2 + (this.h - 2 * YC) / 2 * 0);
      off.y = y - this.h / 2;
      const on = new Sprite(tex("bt_on"));
      on.anchor.set(0.5);
      on.width = on.height = bs * L.onK;
      on.position.copyFrom(off.position);
      on.blendMode = "add";
      this.lampsOff.push(off);
      this.lampsOn.push(on);
    }
    this.star = new Sprite(tex("bt_star"));
    this.star.anchor.set(0.5);
    this.star.blendMode = "add";
    this.star.position.set(w / 2 - b * L.star.dx - this.h * L.star.dxK * 0, -this.h * 0.5 + this.h * L.star.top + this.h * L.star.drop);
    this.wordOpts = { style: kind?.style ?? "btnGreen", ...(opts.tone ? { tone: { ...opts.tone } } : {}), fit: opts.fit ?? w - b * (1 - L.fitK), letters: true, hot: true, own: kind?.own } as const;
    this.word = new Sticker({ text, ...this.wordOpts });
    this.word.y = this.glass.y - 1;
    this.addChild(fr, this.glass, ...this.lampsOff, this.band, ...this.lampsOn, this.star, this.word);
    if (opts.onTap) pressable(this, opts.onTap, { scale: L.pressScale, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
  }

  /** a picture of the button `w` × `h`; longer than its own proportions (`b` wide at this height): stretched between
   * its round ends, which keep their shape */
  private piece(t: Texture, w: number, h: number, b: number): Sprite | NineSliceSprite {
    if (w <= b + 1) {
      const sp = new Sprite(t);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      return sp;
    }
    // the halves keep the picture's own scale; only its middle column is drawn longer
    const cap = t.width / 2 - 1, sx = b / t.width;
    const sp = new NineSliceSprite({ texture: t, leftWidth: cap, rightWidth: cap, topHeight: 0, bottomHeight: 0 });
    sp.scale.set(sx, h / t.height);
    sp.setSize(w / sx, t.height);
    sp.pivot.set(w / sx / 2, t.height / 2);
    return sp;
  }

  /** the choice variant: frame, glass, lamps in the sockets, medal + icon, word + line, the gold light */
  private buildChoice(text: string, o: ChoiceOpts): [Sprite, Sprite, Sprite, Sticker, Omit<StickerOpts, "text">] {
    const w = this.w, h = this.h;
    const fr = new Sprite(tex("bt_choice_frame"));
    fr.anchor.set(0.5);
    fr.width = w;
    fr.height = h;
    const gb = CH.glass[o.glass], name = o.glass === "violet" ? "bt_choice_violet" : "bt_choice_blue";
    const glass = new Sprite(tex(name));
    glass.anchor.set(0.5);
    glass.width = w * gb[2];
    glass.height = h * gb[3];
    glass.position.set(w * (gb[0] + gb[2] / 2) - w / 2, h * (gb[1] + gb[3] / 2) - h / 2);
    const band = new Sprite(tex(name));
    band.anchor.set(0.5);
    band.blendMode = "add";
    band.alpha = 0;
    band.width = glass.width;
    band.height = glass.height;
    band.position.copyFrom(glass.position);
    for (const [x, y, sz] of CH.sockets) {
      const d = Math.max(CH.lampMin, sz * w * CH.lampK);
      const off = new Sprite(tex("bt_off"));
      off.anchor.set(0.5);
      off.width = off.height = d;
      off.position.set(x * w - w / 2, y * h - h / 2);
      const on = new Sprite(tex("bt_on"));
      on.anchor.set(0.5);
      on.width = on.height = d * L.onK;
      on.position.copyFrom(off.position);
      on.blendMode = "add";
      this.lampsOff.push(off);
      this.lampsOn.push(on);
    }
    const M = CH.medal, medal = pic("bt_medal", w * M.w, 0, 0);
    medal.position.set(w * M.x - w / 2, h * M.y - h / 2);
    const icon = pic(o.icon, w * CH.icon[o.iconSize]);
    icon.position.set(medal.x + medal.width / 2, medal.y + medal.height / 2);
    const fl = new Sprite(glow());
    fl.anchor.set(0.5);
    fl.blendMode = "add";
    fl.tint = palette[CH.flash.tint];
    fl.width = glass.width * CH.flash.k;
    fl.height = glass.height * CH.flash.k;
    fl.position.copyFrom(glass.position);
    fl.alpha = 0;
    this.flashSp = fl;
    const star = new Sprite(tex("bt_star"));
    star.anchor.set(0.5);
    star.blendMode = "add";
    star.position.set(w * CH.star.x, h * CH.star.y);
    const W = CH.word, S = CH.sub;
    const wordOpts = { style: "btnViolet", tone: { size: W.size, sw: W.sw, depth: W.depth }, fit: w * W.fit, letters: true, hot: true } as const;
    const word = new Sticker({ text, ...wordOpts });
    word.position.set(w * W.x, h * W.y);
    this.sub = new Sticker({ text: o.sub, style: "gold", tone: { size: S.size, sw: S.sw, depth: S.depth }, fit: w * S.fit, letters: false });
    this.sub.position.set(w * S.x, h * S.y);
    this.addChild(fr, glass, ...this.lampsOff, band, fl, ...this.lampsOn, star, medal, icon, word, this.sub);
    return [glass, band, star, word, wordOpts];
  }

  /** choice variant: the card is dragged towards this button, `k` 0..1 (it grows, its light and lamps come up) */
  lean(k: number): void {
    this.leanK = k;
    this.scale.set(deckLook.motion.unit.x + k * CH.leanGrow);
    if (this.flashSp) this.flashSp.alpha = k * CH.flash.lean;
  }

  /** choice variant: its side was chosen (a gold flash and a pop) */
  flash(): void {
    const P = deckLook.motion.press;
    if (this.flashSp) gsap.fromTo(this.flashSp, { alpha: P.flash }, { alpha: 0, duration: P.t });
    gsap.fromTo(this.scale, { x: P.from, y: P.from }, { ...deckLook.motion.unit, duration: P.popT, ease: ease.popStrong });
  }

  /** choice variant: a new line under the word (e.g. after the first sale) */
  setSub(text: string): void {
    if (!this.sub) return;
    this.sub.text = text;
    gsap.fromTo(this.sub.scale, { x: deckLook.motion.sell.keysBump, y: deckLook.motion.sell.keysBump }, { ...deckLook.motion.unit, duration: time.long3, ease: ease.spring });
  }

  private dimmed = false;
  /** «off» (old .spin.off, the «УДАЧИ!» state): a dim glass, no sweep, the lamps glow low */
  setOff(on: boolean): void {
    this.dimmed = on;
    this.glass.tint = on ? palette[uiLook.lampButton.off.tint] : palette.white;
  }

  /** switches the glass between green and violet (the quantity chips of the discount window) */
  setViolet(on: boolean): void {
    this.glass.texture = on ? violetGlass() : tex("bt_glass");
  }

  update(t: number): void {
    const tt = t + this.t0;
    // running light: each lamp bright then dims over one cycle, phase by index
    const low = this.sub ? CH.lampLow + (1 - CH.lampLow) * this.leanK : 0;
    for (let n = 0; n < this.lampsOn.length; n++) {
      const u = (((tt + ((n % L.phaseMod) / L.phaseMod) * L.phaseSpread) % L.lampPeriod) + L.lampPeriod) % L.lampPeriod / L.lampPeriod;
      const a = Math.max(low, u < L.peak ? 1 - u : u < L.dimEnd ? L.dimFrom - ((u - L.peak) / L.dimSpan) * L.dimDrop : L.lampFloor);
      this.lampsOn[n].alpha = this.dimmed ? a * uiLook.lampButton.off.lampK : a;
    }
    // sweep band: a slow period, crosses in part of it
    const B = L.sweep;
    const p = ((tt - B.delay) % B.period + B.period) % B.period / B.period;
    const k = p < B.from ? 0 : p > B.to ? 0 : (p - B.from) / B.span;
    this.band.alpha = k > 0 && !this.dimmed ? Math.sin(Math.PI * k) * B.alpha : 0;
    this.band.visible = this.band.alpha > L.minAlpha;
    // twinkle star: most of the period nothing, then pops and turns
    const S = L.twinkle;
    const q = (tt % S.period) / S.period;
    const sk = q < S.from ? 0 : q < S.peak ? (q - S.from) / S.growSpan : 1 - (q - S.peak) / S.fadeSpan;
    this.star.visible = sk > L.minAlpha && !this.dimmed;
    this.star.scale.set((sk * this.h * S.size) / this.star.texture.height);
    this.star.rotation = q * 2;
  }
}
