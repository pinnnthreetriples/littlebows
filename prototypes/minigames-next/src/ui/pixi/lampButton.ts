// The game's button (owner's pick 2026-12-16, round 2, variant C; no lamps): a bevelled gold frame with a star at each end,
// green (or violet, red) glass, a light passing over the glass, a glint on each star of the frame, the label in sticker text. Origin at its
// centre; its box (w, h) is the old lamp frame's, so nothing around it moved.
// Variant «choice» (the deck's ПРОДАТЬ / ОСТАВИТЬ): the same rim as a rounded box, a violet or blue glass,
// a medal with an icon on the left, the word and a line under it; it leans (grows, lights up) while the card is dragged
// towards it and flashes when its side is chosen.
import gsap from "gsap";
import { CanvasSource, Container, Rectangle, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import type { ArtName } from "../../design/art";
import { Sticker, type StickerOpts } from "./sticker";
import { keepSharp, pic, pressable } from "./kit";
import { smooth } from "./smooth";
import { ease, palette, time } from "../../design/tokens";
import { brandPixel } from "../../design/brand";
import { uiLook } from "../../design/parts/ui";
import { glow } from "../../fx/textures";
import { deckLook } from "../../design/parts/deck";

const L = uiLook.lampButton;
const CH = L.choice;

/** the «choice» variant: which glass, the icon on the medal (and its width key), the line under the word */
export interface ChoiceOpts { glass: "violet" | "blue"; icon: ArtName; iconSize: keyof typeof CH.icon; sub: string; subShort?: string; short?: string }

/** `small`: the small button's word (two buttons side by side); `fit`: the room of a word that shares the glass with something
 *  (the turbo's medallion), else the glass gives it; `h`: a longer button of this height; `short`, `shown`: the word's shorter
 *  wording where the full one does not fit, and the scale the button is drawn at (sticker.ts) */
export interface LampOpts { violet?: boolean; small?: boolean; onTap?: () => void; fit?: number; choice?: ChoiceOpts; kind?: keyof typeof L.kinds; h?: number; short?: string; shown?: number }

/** The violet glass: the green glass picture with its hues turned, then moved to the brand violet (design/brand.ts), baked once
 *  (a tint only darkens green). */
let violetTex: Texture | null = null;
export function violetGlass(): Texture {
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
    const v = out.map((o) => Math.max(0, Math.min(255, (grey + (o - grey) * s) * b)));
    [d[i], d[i + 1], d[i + 2]] = brandPixel(v[0], v[1], v[2]);
  }
  c.putImageData(img, 0, 0);
  violetTex = new Texture({ source: new CanvasSource({ resource: cv }) });
  return violetTex;
}
export class LampButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the glass (other layers go just above it) */
  readonly glass: Sprite;
  private band: Sprite;
  /** the glass, its light and the gold frame: set on whole device pixels while the button stands (keepSharp) */
  private art = new Container({ label: "art" });
  private corner = { x: 0, y: 0 };
  private stop: () => void;
  /** a glint on each star of the frame */
  private glints: Sprite[] = [];
  private glintSize = 0;
  word: Sticker;
  /** how its word is drawn (to draw its other words ahead with warmStickers) */
  readonly wordOpts: Omit<StickerOpts, "text">;
  private t0 = Math.random() * L.phaseSpan;
  /** the line under the word (choice variant) */
  sub: Sticker | null = null;
  private flashSp: Sprite | null = null;
  private under: Sprite | null = null;
  private gw = 0;
  private gh = 0;
  constructor(text: string, w: number, opts: LampOpts = {}) {
    super({ label: "lampButton" });
    this.w = w;
    if (opts.choice) {
      this.h = (w * CH.ratio.h) / CH.ratio.w;
      [this.glass, this.band, this.word, this.wordOpts] = this.buildChoice(text, opts.choice);
      this.stop = keepSharp(this, this.art, () => this.corner);
      if (opts.onTap) pressable(this, opts.onTap, { scale: L.pressScale, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
      return;
    }
    // `h`: a longer button of this height (two buttons of one height side by side, the newbie's chests); smooth() keeps
    // the frame's and the glass's ends in shape and stretches only their middle
    this.h = Math.min(opts.h ?? Infinity, (w * L.ratio.h) / L.ratio.w);
    // the gold frame with its stars takes the box's width; the glass lies under it
    const FR = L.frame, fh = this.h * FR.h, y0 = this.h * (L.glass.top + L.glass.h / 2) - this.h / 2;
    const gw = (this.gw = w - 2 * FR.glassX * fh), gh = (this.gh = fh * FR.glassH);
    const kind = opts.kind ? L.kinds[opts.kind] : null;
    const glassT = kind ? smooth(kind.glass, gw, gh) : this.glassTex(!!opts.violet);
    this.glass = new Sprite(glassT);
    this.glass.anchor.set(0.5);
    this.glass.y = y0;
    const fr = new Sprite(smooth("bt_frame", w, fh, { shadow: L.shadow }));
    fr.anchor.set(0.5);
    fr.y = y0;
    // the coloured light under the button (not under a named kind: the turbo button has its own)
    if (!kind) {
      const G = L.glow;
      this.under = new Sprite(glow());
      this.under.anchor.set(0.5);
      this.under.blendMode = "add";
      this.under.tint = palette[opts.violet ? G.violet : G.green];
      this.under.alpha = G.alpha;
      this.under.width = w * G.w;
      this.under.height = fh * G.h;
      this.under.y = y0 + fh * G.dy;
      this.addChild(this.under);
    }
    this.band = new Sprite(glassT);
    this.band.anchor.set(0.5);
    this.band.blendMode = "add";
    this.band.tint = palette.white;
    this.band.alpha = 0;
    this.band.y = this.glass.y;
    this.corner = { x: -fr.texture.width / 2, y: y0 - fr.texture.height / 2 };
    // the button's box is its gold frame: the shadow and the light under it are not part of it
    fr.boundsArea = new Rectangle(-w / 2, -fh / 2, w, fh);
    if (this.under) this.under.boundsArea = new Rectangle(0, 0, 0, 0);
    this.addGlints(w / 2 - fh * FR.star.x, y0 + fh * FR.star.y, fh * L.glint.size);
    this.wordOpts = { role: kind?.role ?? (opts.small ? "btnS" : "btn"), fit: Math.min(opts.fit ?? Infinity, this.glass.width * FR.word), letters: true, hot: true, own: kind?.own, shown: opts.shown } as const;
    this.word = new Sticker({ text, ...this.wordOpts, short: opts.short });
    this.word.y = this.glass.y - 1;
    this.art.addChild(this.glass, this.band, fr);
    this.addChild(this.art, ...this.glints, this.word);
    this.stop = keepSharp(this, this.art, () => this.corner);
    if (opts.onTap) pressable(this, opts.onTap, { scale: L.pressScale, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
  }

  /** the choice variant: rim, glass, medal + icon, word + line, the gold light */
  private buildChoice(text: string, o: ChoiceOpts): [Sprite, Sprite, Sticker, Omit<StickerOpts, "text">] {
    const w = this.w, h = this.h;
    const gb = CH.glass[o.glass], name = o.glass === "violet" ? "bt_choice_violet" : "bt_choice_blue";
    const cw = w * gb[2], ch = h * gb[3], glassT = smooth(name, cw, ch);
    const glass = new Sprite(glassT);
    glass.anchor.set(0.5);
    glass.position.set(w * (gb[0] + gb[2] / 2) - w / 2, h * (gb[1] + gb[3] / 2) - h / 2);
    const band = new Sprite(glassT);
    band.anchor.set(0.5);
    band.blendMode = "add";
    band.alpha = 0;
    band.position.copyFrom(glass.position);
    const fr = new Sprite(smooth("bt_rim_box", cw * L.rimBox.w, ch * L.rimBox.h, { shadow: L.shadow }));
    fr.anchor.set(0.5);
    fr.position.copyFrom(glass.position);
    const M = CH.medal, medal = pic("bt_medal", w * M.w, 0, 0);
    medal.position.set(w * M.x - w / 2, h * M.y - h / 2);
    const icon = pic(o.icon, w * CH.icon[o.iconSize]);
    icon.position.set(medal.x + medal.width / 2, medal.y + medal.height / 2);
    const fl = new Sprite(glow());
    fl.anchor.set(0.5);
    fl.blendMode = "add";
    fl.tint = palette[CH.flash.tint];
    fl.width = cw * CH.flash.k;
    fl.height = ch * CH.flash.k;
    fl.position.copyFrom(glass.position);
    fl.alpha = 0;
    this.flashSp = fl;
    this.corner = { x: fr.x - fr.texture.width / 2, y: fr.y - fr.texture.height / 2 };
    fr.boundsArea = new Rectangle((-cw * L.rimBox.w) / 2, (-ch * L.rimBox.h) / 2, cw * L.rimBox.w, ch * L.rimBox.h);
    this.addGlints(cw * L.rimBox.w * CH.glint.x, glass.y + ch * CH.glint.y, h * CH.glint.size, glass.x);
    const W = CH.word, S = CH.sub, bare = w < W.bareUnder;
    medal.visible = icon.visible = !bare;
    const wordOpts = { role: "btnS", fit: w * (bare ? W.bareFit : W.fit), letters: true, hot: true } as const;
    const word = new Sticker({ text, ...wordOpts, short: o.short });
    word.position.set(bare ? 0 : w * W.x, h * W.y);
    this.sub = new Sticker({ text: o.sub, short: o.subShort, role: "cap", fit: w * S.fit });
    this.sub.position.set(w * S.x, h * S.y);
    this.art.addChild(glass, band, fr);
    this.addChild(this.art, fl, ...this.glints, medal, icon, word, this.sub);
    return [glass, band, word, wordOpts];
  }

  /** choice variant: the card is dragged towards this button, `k` 0..1 (it grows, its light comes up) */
  lean(k: number): void {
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
  setSub(text: string, short?: string): void {
    if (!this.sub) return;
    this.sub.say(text, short);
    gsap.fromTo(this.sub.scale, { x: deckLook.motion.sell.keysBump, y: deckLook.motion.sell.keysBump }, { ...deckLook.motion.unit, duration: time.long3, ease: ease.spring });
  }

  private dimmed = false;
  /** «off» (old .spin.off, the «УДАЧИ!» state): a dim glass, no sweep */
  setOff(on: boolean): void {
    this.dimmed = on;
    this.glass.tint = on ? palette[uiLook.lampButton.off.tint] : palette.white;
    if (this.under) this.under.visible = !on;
  }

  /** switches the glass between green and violet (the quantity chips of the discount window) */
  setViolet(on: boolean): void {
    this.glass.texture = this.glassTex(on);
    if (this.under) this.under.tint = palette[on ? L.glow.violet : L.glow.green];
  }

  /** the green or violet glass at this button's size */
  private glassTex(violet: boolean): Texture {
    return violet ? smooth(violetGlass(), this.gw, this.gh, { end: L.glassEnd }) : smooth("bt_glass", this.gw, this.gh);
  }

  /** a glint over the star at each end: `dx` from the middle `cx`, at height `y` */
  private addGlints(dx: number, y: number, size: number, cx = 0): void {
    this.glintSize = size;
    for (const side of [-1, 1]) {
      const g = new Sprite(tex("fx_glint"));
      g.anchor.set(0.5);
      g.blendMode = "add";
      g.tint = palette[L.glint.tint];
      g.position.set(cx + side * dx, y);
      g.visible = false;
      g.boundsArea = new Rectangle(0, 0, 0, 0); // a flash of light is not part of the button's box
      this.glints.push(g);
    }
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.stop();
    super.destroy(options);
  }

  update(t: number): void {
    const tt = t + this.t0;
    // sweep band: a slow period, crosses in part of it
    const B = L.sweep;
    const p = ((tt - B.delay) % B.period + B.period) % B.period / B.period;
    const k = p < B.from ? 0 : p > B.to ? 0 : (p - B.from) / B.span;
    this.band.alpha = k > 0 && !this.dimmed ? Math.sin(Math.PI * k) * B.alpha : 0;
    this.band.visible = this.band.alpha > L.minAlpha;
    // the frame's stars catch the light one after the other: a fine four-ray glint opens, turns a little and closes
    const G = L.glint;
    this.glints.forEach((g, i) => {
      const q = (((tt - B.delay) / B.period - G.at[i]) % 1 + 1) % 1;
      const gk = q < G.span && !this.dimmed ? Math.sin((Math.PI * q) / G.span) : 0;
      g.visible = gk > L.minAlpha;
      g.alpha = gk;
      g.scale.set((gk * this.glintSize) / g.texture.height);
      g.rotation = (G.turn * q) / G.span;
    });
  }
}
