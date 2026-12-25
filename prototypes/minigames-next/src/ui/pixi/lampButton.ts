// The game's button (owner's pick 2026-12-16, round 2, variant C; no lamps): a bevelled gold frame with a star at each end,
// green (or violet, red) glass, the running light over it all, a glint on each star of the frame, the label in sticker text. Origin at its
// centre; its box (w, h) is the old lamp frame's, so nothing around it moved.
// Variant «choice» (the deck's ПРОДАТЬ / ОСТАВИТЬ): the same rim as a rounded box, a violet or blue glass,
// a medal with an icon on the left, the word and a line under it; it leans (grows, lights up) while the card is dragged
// towards it and flashes when its side is chosen.
import gsap from "gsap";
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import type { Sfx } from "../../audio/engine";
import type { ArtName } from "../../design/art";
import { isRtlText, Sticker, type StickerOpts } from "./sticker";
import { screenHit } from "./hit";
import { keepSharp, pic, pressable, sharpPic } from "./kit";
import { smooth } from "./smooth";
import { ease, palette } from "../../design/tokens";
import { brandInto } from "../../design/brand";
import { uiLook } from "../../design/parts/ui";
import { glow } from "../../fx/textures";
import { sheenLook } from "../../design/parts/sheen";
import { Sheen } from "./sheen";
import { canvasSource } from "./canvasSource";

const L = uiLook.lampButton;
const CH = L.choice;

/** the «choice» variant: which glass, the icon on the medal (and its width key), the line under the word */
export interface ChoiceOpts { glass: "violet" | "blue"; icon: ArtName; iconSize: keyof typeof CH.icon; short?: string }

/** `small`: the small button's word (two buttons side by side); `fit`: the room of a word that shares the glass with something,
 *  else the glass gives it, less `spare`; `h`: a longer button of this height; `short`, `shown`: the word's shorter
 *  wording where the full one does not fit, and the scale the button is drawn at (sticker.ts); `at`: the second of the clock its
 *  light runs at (one light that goes on from a button to the next one), else each has its own; `zoom`: the word of a grown button, so many times bigger;
 *  `tall`: `h` holds for a short button too (two side by side under a great one) */
export interface LampOpts { violet?: boolean; small?: boolean; onTap?: () => void; fit?: number; spare?: number; choice?: ChoiceOpts; h?: number; short?: string; shown?: number; tone?: number; sound?: Sfx; at?: number; zoom?: number; tall?: boolean }

/** The violet glass: the green glass picture with its hues turned, then moved to the brand violet (design/brand.ts), baked once
 *  (a tint only darkens green). */
let violetTex: Texture | null = null;
/** The violet glass in pieces of a few milliseconds each (a scene that draws ahead runs one piece a frame); the last one bakes it. */
export function violetGlassSteps(): (() => void)[] {
  if (violetTex) return [];
  const g = tex("bt_glass"), r = g.source.resolution;
  const w = Math.round(g.frame.width * r), h = Math.round(g.frame.height * r);
  let cv: HTMLCanvasElement, c: CanvasRenderingContext2D;
  let img: ImageData | null = null;
  const a = (L.violet.deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), s = L.violet.saturate, b = L.violet.brightness;
  const V = L.violet;
  // the hue turn as one matrix (its numbers made once, in the order they were summed), then every pixel without a single array made
  const m = [0, 1, 2].map((k) => [0, 1, 2].map((j) => V.base[k][j] + cs * V.byCos[k][j] + sn * V.bySin[k][j]));
  const [m00, m01, m02] = m[0], [m10, m11, m12] = m[1], [m20, m21, m22] = m[2], [l0, l1, l2] = V.luma;
  const rows = (from: number, to: number): void => {
    const d = img!.data;
    for (let i = from * w * 4, end = to * w * 4; i < end; i += 4) {
      const pr = d[i], pg = d[i + 1], pb = d[i + 2];
      const o0 = 0 + m00 * pr + m01 * pg + m02 * pb, o1 = 0 + m10 * pr + m11 * pg + m12 * pb, o2 = 0 + m20 * pr + m21 * pg + m22 * pb;
      const grey = o0 * l0 + o1 * l1 + o2 * l2;
      brandInto(Math.max(0, Math.min(255, (grey + (o0 - grey) * s) * b)), Math.max(0, Math.min(255, (grey + (o1 - grey) * s) * b)), Math.max(0, Math.min(255, (grey + (o2 - grey) * s) * b)), d, i);
    }
  };
  const parts = 24 /* not-look: pieces of the picture (8 took 6 ms each on a slow phone: a frame of the field it ran in came late) */, steps: (() => void)[] = [
    () => {
      // the canvas too is made in a step, not as the steps are listed: «Сапёр» lists them in the moment its «КАК ИГРАТЬ» rises (both
      // wait for the win's pictures), and a player quicker than the home's rest had the canvas made under the window (2026-12-24)
      cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      // read back at once: in the main memory, not on the graphics card, where the read waited for the card (the win window's
      // chips bake it in one go when it was not drawn ahead: 7 s in getImageData on CI's software GL, the page frozen)
      c = cv.getContext("2d", { willReadFrequently: true })!;
      c.drawImage(g.source.resource as CanvasImageSource, g.frame.x * r, g.frame.y * r, w, h, 0, 0, w, h);
      img = c.getImageData(0, 0, w, h);
    },
  ];
  for (let i = 0; i < parts; i++) steps.push(() => rows(Math.floor((h * i) / parts), Math.floor((h * (i + 1)) / parts)));
  steps.push(() => {
    c.putImageData(img!, 0, 0);
    violetTex = new Texture({ source: canvasSource(cv) });
  });
  return steps;
}
export function violetGlass(): Texture {
  if (violetTex) return violetTex;
  for (const step of violetGlassSteps()) step();
  return violetTex!;
}
/** The baked pictures of a plain button `w` wide (its green or `violet` glass, its gold frame with the shadow), one a step: made ahead
 *  (core/ahead.ts), the button finds them. The sizes are the constructor's own. */
export function lampBakes(w: number, violet = false): (() => void)[] {
  const h = (w * L.ratio.h) / L.ratio.w, FR = L.frame, fh = h * FR.h;
  const gw = w - 2 * FR.glassX * fh, gh = fh * FR.glassH;
  return [() => void (violet ? smooth(violetGlass(), gw, gh, { end: L.glassEnd }) : smooth("bt_glass", gw, gh)), () => void smooth("bt_frame", w, fh, { shadow: L.shadow })];
}
export class LampButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the glass (other layers go just above it) */
  readonly glass: Sprite;
  /** the running light over the frame, the glass and the word */
  private light = new Sheen();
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
  private flashSp: Sprite | null = null;
  private under: Sprite | null = null;
  /** the glass's size (px) */
  private gw = 0;
  private gh = 0;
  constructor(text: string, w: number, opts: LampOpts = {}) {
    super({ label: "lampButton" });
    this.w = w;
    if (opts.at !== undefined) this.t0 = -opts.at;
    if (opts.choice) {
      this.h = (w * CH.ratio.h) / CH.ratio.w;
      [this.glass, this.word, this.wordOpts] = this.buildChoice(text, opts.choice);
      this.stop = keepSharp(this, this.art, () => this.corner);
      if (opts.onTap) this.tap(opts.onTap, opts, { x: -w / 2, y: -this.h / 2, w, h: this.h });
      return;
    }
    // `h`: a longer button of this height (two buttons of one height side by side, the newbie's chests); smooth() keeps
    // the frame's and the glass's ends in shape and stretches only their middle
    this.h = opts.tall && opts.h ? opts.h : Math.min(opts.h ?? Infinity, (w * L.ratio.h) / L.ratio.w);
    // the gold frame with its stars takes the box's width; the glass lies under it
    const FR = L.frame, fh = this.h * FR.h, y0 = this.h * (L.glass.top + L.glass.h / 2) - this.h / 2;
    this.gw = w - 2 * FR.glassX * fh;
    this.gh = fh * FR.glassH;
    const glassT = this.glassTex(!!opts.violet);
    this.glass = new Sprite(glassT);
    this.glass.anchor.set(0.5);
    this.glass.y = y0;
    const fr = new Sprite(smooth("bt_frame", w, fh, { shadow: L.shadow }));
    fr.anchor.set(0.5);
    fr.y = y0;
    // the coloured light under the button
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
    this.corner = { x: -fr.texture.width / 2, y: y0 - fr.texture.height / 2 };
    // the button's box is its gold frame: the shadow and the light under it are not part of it
    fr.boundsArea = new Rectangle(-w / 2, -fh / 2, w, fh);
    this.under.boundsArea = new Rectangle(0, 0, 0, 0);
    this.addGlints(w / 2 - fh * FR.star.x, y0 + fh * FR.star.y, fh * L.glint.size);
    this.wordOpts = { role: opts.small ? "btnS" : "btn", fit: Math.min(opts.fit ?? Infinity, this.glass.width * FR.word - (opts.spare ?? 0)), letters: true, shown: opts.shown, zoom: opts.zoom } as const;
    this.word = new Sticker({ text, ...this.wordOpts, short: opts.short });
    this.word.y = this.glass.y - 1;
    this.art.addChild(this.glass, fr);
    this.light.box(-w / 2, y0 - fh / 2, w, fh, fh * sheenLook.lampEnd.x, fh * sheenLook.lampEnd.y);
    this.addChild(this.art, this.word, this.light, ...this.glints);
    this.stop = keepSharp(this, this.art, () => this.corner);
    // the zone is the gold frame (the box's rest is its shadow and light: two buttons one above the other would overlap there)
    if (opts.onTap) this.tap(opts.onTap, opts, { x: -w / 2, y: y0 - fh / 2, w, h: fh });
  }

  /** the button catches taps over its box, grown to the touch minimum on the screen (a scaled-down scene shrinks it) */
  private tap(onTap: () => void, { tone, sound, violet, choice }: LampOpts, hit: { x: number; y: number; w: number; h: number }): void {
    pressable(this, onTap, { scale: L.pressScale, hit, tone, sound, surface: choice?.glass ?? (violet ? "violet" : "green") });
    screenHit(this, hit);
  }

  /** the choice variant: rim, glass, medal + icon and the word on the glass's middle line (owner 2026-12-18: no line
   *  under the word), the gold light */
  private buildChoice(text: string, o: ChoiceOpts): [Sprite, Sticker, Omit<StickerOpts, "text">] {
    const w = this.w, h = this.h;
    const gb = CH.glass[o.glass], name = o.glass === "violet" ? "bt_choice_violet" : "bt_choice_blue";
    const cw = w * gb[2], ch = h * gb[3], glassT = smooth(name, cw, ch);
    const glass = new Sprite(glassT);
    glass.anchor.set(0.5);
    glass.position.set(w * (gb[0] + gb[2] / 2) - w / 2, h * (gb[1] + gb[3] / 2) - h / 2);
    const fr = new Sprite(smooth("bt_rim_box", cw * L.rimBox.w, ch * L.rimBox.h, { shadow: L.shadow }));
    fr.anchor.set(0.5);
    fr.position.copyFrom(glass.position);
    const M = CH.medal, medal = pic("bt_medal", w * M.w, 0, 0);
    medal.position.set(w * M.x - w / 2, glass.y - medal.height / 2);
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
    const W = CH.word, bare = w < W.bareUnder;
    medal.visible = icon.visible = !bare;
    const wordOpts = { role: "btnS", fit: w * (bare ? W.bareFit : W.fit), letters: true } as const;
    const word = new Sticker({ text, ...wordOpts, short: o.short });
    word.position.set(bare ? 0 : w * W.x, glass.y);
    this.art.addChild(glass, fr);
    const lh = ch * L.rimBox.h, lw = cw * L.rimBox.w - 2 * lh * sheenLook.choice.side;
    this.light.box(glass.x - lw / 2, glass.y - lh / 2, lw, lh, lh * sheenLook.choice.end);
    this.addChild(this.art, fl, medal, icon, word, this.light, ...this.glints);
    return [glass, word, wordOpts];
  }

  /** choice variant: the card is dragged towards this button, `k` 0..1 (it grows, its light comes up) */
  lean(k: number): void {
    this.scale.set(L.unit.x + k * CH.leanGrow);
    if (this.flashSp) this.flashSp.alpha = k * CH.flash.lean;
  }

  /** choice variant: its side was chosen (a gold flash and a pop) */
  flash(): void {
    const P = L.press;
    if (this.flashSp) gsap.fromTo(this.flashSp, { alpha: P.flash }, { alpha: 0, duration: P.t });
    gsap.fromTo(this.scale, { x: P.from, y: P.from }, { ...L.unit, duration: P.popT, ease: ease.popStrong });
  }


  private dimmed = false;
  /** «off» (old .spin.off, the «УДАЧИ!» state): a dim glass, no light over it */
  setOff(on: boolean): void {
    this.dimmed = on;
    this.glass.tint = on ? palette[uiLook.lampButton.off.tint] : palette.white;
    if (this.under) this.under.visible = !on;
    this.light.visible = !on;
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

  /** `quiet`: no light runs over it now (something greater plays) */
  update(t: number, quiet = false): void {
    const tt = t + this.t0;
    if (quiet) this.light.rest();
    else this.light.tick(tt);
    // the frame's stars catch the light one after the other: a fine four-ray glint opens, turns a little and closes
    const G = L.glint;
    this.glints.forEach((g, i) => {
      const q = ((tt / sheenLook.period - G.at[i]) % 1 + 1) % 1;
      const gk = q < G.span && !this.dimmed ? Math.sin((Math.PI * q) / G.span) : 0;
      g.visible = gk > L.minAlpha;
      g.alpha = gk;
      g.scale.set((gk * this.glintSize) / g.texture.height);
      g.rotation = (G.turn * q) / G.span;
    });
  }
}

/** A button whose words may end with a price («ВЫВЕСТИ 600 ★»): the star is the drawn one, the two together in the glass's middle. */
export function priceLamp(text: string, w: number, opts: LampOpts = {}): LampButton {
  if (!text.endsWith("★")) return new LampButton(text, w, opts);
  const words = text.slice(0, -1).trim(), P = L.price, tail = P.gap + P.star, dir = isRtlText(words) ? -1 : 1;
  const b = new LampButton(words, w, { ...opts, spare: tail });
  if (opts.short && b.word.text !== words) return b; // the shorter wording names no price
  const star = sharpPic("rb_star", P.star);
  b.word.x = (-dir * tail) / 2;
  star.position.set(b.word.x + dir * (b.word.textWidth / 2 + P.gap + P.star / 2), b.word.y);
  b.addChild(star);
  return b;
}
