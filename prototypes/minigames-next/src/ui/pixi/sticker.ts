// Sticker text: the game's display lettering (old ds/text.js recipe) baked by the browser's own text engine into ONE
// texture per label (cells for letters, a second row for the glowing "hot" twin), so a label is one batch and every
// script works (Cyrillic, Latin, Arabic with joined letters). Latin/Cyrillic can be split into one sprite per letter
// for the stamp/glint/live letter motions; Arabic stays one piece (its letters join).
import { CanvasSource, Container, Rectangle, Sprite, Texture, type RenderLayer } from "pixi.js";
import { sticker as STYLES, type StickerName, type StickerStyle } from "../../design/catalog";
import { hex, rgba, type ColorName } from "../../design/tokens";
import { fonts } from "../../design/fonts";
import { ATLAS_RES, atlasFits, atlasPiece } from "./atlas";
import { textRes } from "../../core/app";
import { keepSharp } from "./kit";
import { uiLook } from "../../design/parts/ui";

const S = uiLook.sticker;

// labels that keep their text live in the shared atlas (one batch with the art); a label whose text keeps changing
// (timers, count-ups) gets its own small canvas after a few changes, so the atlas does not fill with old values
const shared = new Map<string, Texture>();
const LIVE_AFTER = 2;

const RTL_RE = /[֐-ࣿיִ-ﻼ]/;
export const isRtlText = (s: string): boolean => RTL_RE.test(s);
const DPR = () => Math.min(2, Math.max(1, devicePixelRatio || 1)) * S.dprBoost;
const FAMILY = `${fonts.display}, ${fonts.arabic}, sans-serif`;

export interface StickerOpts {
  text: string;
  style: StickerName;
  /** overrides of the style (a smaller size, a thinner outline, another tone) */
  tone?: Partial<StickerStyle>;
  /** shrink the size until the whole text is at most this wide (CSS px) */
  fit?: number;
  /** one sprite per letter (ignored for right-to-left scripts) */
  letters?: boolean;
  /** also bake the glowing twin for flashes */
  hot?: boolean;
  /** horizontal anchor 0..1 (0.5 = centred) */
  anchor?: number;
  /** a layer that draws all glowing twins of a screen together (so they do not split the screen's batches) */
  layer?: RenderLayer;
  /** its own canvas, never the shared atlas: for a big label shown now and then (the turbo's word), so the atlas
   * does not grow a page for it; `gpuSource` lets its owner take it off the GPU while it is hidden */
  own?: boolean;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function ctx2d(): CanvasRenderingContext2D {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d")!;
  return measureCtx;
}
const font = (size: number) => `${S.weight} ${size}px ${FAMILY}`;
export function measure(text: string, size: number, track: number): number {
  const c = ctx2d();
  c.font = font(size);
  return c.measureText(text).width + Math.max(0, [...text].length - 1) * track;
}
export function fitSize(text: string, s: StickerStyle, fit: number): number {
  let size = s.size;
  while (size > S.minSize && measure(text, size, s.track) > fit) size = Math.floor((size - 0.5) * 10) / 10;
  return size;
}

function paint(c: CanvasRenderingContext2D, text: string, s: StickerStyle, x: number, by: number, hot: boolean, rtl: boolean): void {
  c.font = font(s.size);
  c.textBaseline = "alphabetic";
  c.lineJoin = "round";
  c.direction = rtl ? "rtl" : "ltr";
  c.textAlign = rtl ? "right" : "left";
  if ("letterSpacing" in c) (c as unknown as { letterSpacing: string }).letterSpacing = `${s.track}px`;
  c.save();
  // shadow blur and offset ignore the canvas scale: multiply by it, as the old ds/text.js did with DPR
  const k = c.getTransform().d;
  if (hot) {
    c.shadowColor = rgba("gold3", S.hot.glowAlpha);
    c.shadowBlur = S.hot.blur * k;
    c.lineWidth = s.sw * S.hot.stroke;
    c.strokeStyle = hex("gold3");
    c.strokeText(text, x, by);
    c.shadowBlur = 0;
    c.fillStyle = hex("white");
    c.fillText(text, x, by);
    c.restore();
    return;
  }
  c.lineWidth = s.sw;
  c.strokeStyle = hex(s.under);
  c.fillStyle = hex(s.under);
  c.shadowColor = rgba("ink6", S.shadow.alpha);
  c.shadowBlur = S.shadow.blur * k;
  c.shadowOffsetY = S.shadow.dy * k;
  c.strokeText(text, x, by + s.depth);
  c.shadowColor = "transparent";
  for (let d = s.depth; d >= 1; d--) {
    c.strokeText(text, x, by + d);
    c.fillText(text, x, by + d);
  }
  c.strokeStyle = hex(s.stroke);
  c.strokeText(text, x, by);
  const g = c.createLinearGradient(0, by - s.size * S.fillTop, 0, by + s.size * S.fillBottom);
  s.fill.forEach((f: ColorName, i: number) => g.addColorStop(s.fill.length === 1 ? 0 : i / (s.fill.length - 1), hex(f)));
  c.fillStyle = g;
  c.fillText(text, x, by);
  c.restore();
}

/** A sticker label. Its local origin is the middle of its letters (vertically) and `anchor` of its width. */
export class Sticker extends Container {
  private opts: StickerOpts;
  style!: StickerStyle;
  /** whole-text sprite, or the letter sprites */
  parts: Sprite[] = [];
  /** glowing twins (hidden until an effect shows them), drawn after all parts so they batch together */
  hots: Sprite[] = [];
  textWidth = 0;
  textHeight = 0;
  private source: CanvasSource | null = null;
  /** its own canvas (`own`), null in the shared atlas */
  get gpuSource(): CanvasSource | null {
    return this.source;
  }
  private changes = 0;
  private textures: Texture[] = [];
  /** the letters live here; `keepSharp` slides it onto the pixel grid while the sticker stands */
  readonly face = new Container({ label: "face" });
  /** the first letter's corner in the sticker's space (every letter's corner has the same fraction of a pixel) */
  corner = { x: 0, y: 0 };
  private stop: () => void;

  constructor(opts: StickerOpts) {
    super({ label: "sticker" });
    this.opts = opts;
    this.addChild(this.face);
    this.stop = keepSharp(this, this.face, () => this.corner);
    this.build();
  }

  get text(): string {
    return this.opts.text;
  }
  set text(v: string) {
    if (v === this.opts.text) return;
    this.opts = { ...this.opts, text: v };
    this.changes++;
    this.build();
  }
  setFit(fit: number): void {
    if (fit === this.opts.fit) return;
    this.opts = { ...this.opts, fit };
    this.build();
  }

  /** draws the letters at `size` at most (fitting may still shrink them) */
  setLetterSize(size: number): void {
    if (size === this.style.size) return;
    this.opts = { ...this.opts, tone: { ...this.opts.tone, size } };
    this.build();
  }

  /** how much fitting shrank the letters (1 = not at all); the overflow check flags texts squeezed too far */
  squeeze = 1;

  private build(): void {
    this.clear();
    const base = STYLES[this.opts.style] as StickerStyle;
    let s: StickerStyle = { ...base, ...this.opts.tone };
    const text = this.opts.text;
    if (this.opts.fit) s = { ...s, size: fitSize(text, s, this.opts.fit) };
    this.squeeze = s.size / ({ ...base, ...this.opts.tone }.size || 1);
    this.style = s;
    const anchor = this.opts.anchor ?? 0.5;
    const rtl = isRtlText(text);
    const split = !!this.opts.letters && !rtl && [...text].length > 1;
    const cells = split ? [...text] : [text];
    const pad = Math.ceil(s.sw + s.depth + S.padExtra);
    const h = Math.ceil(s.size * S.heightK + pad * 2);
    const by = pad + s.size * S.baselineK;
    const widths = cells.map((ch) => Math.ceil(measure(ch, s.size, split ? 0 : s.track)) + pad * 2);
    const W = widths.reduce((a, b) => a + b, 0);
    const rows = this.opts.hot ? 2 : 1;
    const draw = (c: CanvasRenderingContext2D) => {
      let x0 = 0;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].trim()) {
          const x = rtl ? x0 + widths[i] - pad : x0 + pad;
          paint(c, cells[i], s, x, by, false, rtl);
          if (rows === 2) paint(c, cells[i], s, x, by + h, true, rtl);
        }
        x0 += widths[i];
      }
    };
    let src: CanvasSource;
    let ox = 0, oy = 0;
    const key = `${text}|${JSON.stringify(s)}|${split}|${rows}`;
    // already in the atlas (drawn before, or warmed up ahead with warmStickers) → free; else atlas while the text is
    // still settling, own canvas once it keeps changing
    // letters at least as fine as the screen (on Low the art's pages are coarser than the screen)
    const res = Math.max(ATLAS_RES, textRes);
    if (!this.opts.own && (shared.has(key) || (this.changes < LIVE_AFTER && atlasFits(W, h * rows, res)))) {
      let piece = shared.get(key);
      if (!piece) {
        piece = atlasPiece(W, h * rows, draw, res);
        shared.set(key, piece);
      }
      src = piece.source as CanvasSource;
      ox = piece.frame.x;
      oy = piece.frame.y;
    } else {
      const dpr = DPR();
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.ceil(W * dpr));
      cv.height = Math.ceil(h * rows * dpr);
      const c = cv.getContext("2d")!;
      c.scale(dpr, dpr);
      draw(c);
      src = this.source = new CanvasSource({ resource: cv, resolution: dpr });
    }
    let cx = 0;
    const total = measure(text, s.size, s.track);
    // every letter's top-left corner on a whole device pixel of the sticker's own space: the sticker as a whole is then
    // set on the screen grid by `keepSharp`, and all its letters are on it
    const grid = (v: number) => Math.round(v * textRes) / textRes;
    const yMid = grid(s.size * S.midK - by) + h / 2;
    let first = true;
    const hots: Sprite[] = [];
    for (let i = 0; i < cells.length; i++) {
      const w = widths[i];
      if (cells[i].trim()) {
        const t = new Texture({ source: src, frame: new Rectangle(ox + cx, oy, w, h) });
        this.textures.push(t);
        const sp = new Sprite({ texture: t });
        const ax = split ? 0.5 : anchor;
        sp.anchor.set(ax, 0.5);
        if (split) {
          const adv = measure(cells.slice(0, i).join(""), s.size, 0) + i * s.track;
          sp.x = -total * anchor + adv + measure(cells[i], s.size, 0) / 2;
        }
        sp.x = grid(sp.x - ax * w) + ax * w;
        sp.y = yMid;
        if (first) this.corner = { x: sp.x - ax * w, y: sp.y - h / 2 };
        first = false;
        this.parts.push(sp);
        this.face.addChild(sp);
        if (rows === 2) {
          const ht = new Texture({ source: src, frame: new Rectangle(ox + cx, oy + h, w, h) });
          this.textures.push(ht);
          const hs = new Sprite({ texture: ht });
          hs.anchor.copyFrom(sp.anchor);
          hs.position.copyFrom(sp.position);
          hs.alpha = 0;
          hs.visible = false;
          hots.push(hs);
        }
      }
      cx += w;
    }
    for (const hs of hots) this.face.addChild(hs);
    if (hots.length && this.opts.layer) this.opts.layer.attach(...hots);
    this.hots = hots;
    this.textWidth = total;
    this.textHeight = s.size;
  }

  /** Shows the glowing twin at alpha a (hidden at 0, so it costs nothing at rest). */
  setHot(i: number, a: number): void {
    const hs = this.hots[i];
    if (!hs) return;
    // the old twin was a canvas inside the letter's box: drawn over it normally (not added), fading with the letter
    const p = this.parts[i];
    const pa = p ? p.alpha : 1;
    hs.alpha = a * pa;
    hs.visible = hs.alpha > S.minHot;
    if (p) {
      hs.position.copyFrom(p.position);
      hs.pivot.copyFrom(p.pivot);
      hs.scale.copyFrom(p.scale);
      hs.rotation = p.rotation;
    }
  }

  private clear(): void {
    if (this.hots.length && this.opts.layer) this.opts.layer.detach(...this.hots);
    this.face.removeChildren();
    for (const p of [...this.parts, ...this.hots]) p.destroy();
    for (const t of this.textures) t.destroy(false);
    this.source?.destroy();
    this.source = null;
    this.textures = [];
    this.parts = [];
    this.hots = [];
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.stop();
    this.clear();
    super.destroy(options);
  }
}

/**
 * Draws the given texts of a sticker into the shared atlas ahead of time, one per frame, so a later count-up
 * (+1, +2 … +10) only swaps textures instead of drawing letters while the effect plays. Returns a stop function.
 */
export function warmStickers(opts: Omit<StickerOpts, "text">, texts: string[], each: (fn: () => void) => () => void): () => void {
  const list = [...texts];
  const stop = each(() => {
    const t = list.shift();
    if (t === undefined) return stop();
    new Sticker({ ...opts, text: t }).destroy();
  });
  return stop;
}

/** Words side by side (two buttons of one row) drawn at one size: the size the tightest of them fits at. */
export function sameSize(words: Sticker[]): void {
  const size = Math.min(...words.map((w) => w.style.size));
  for (const w of words) w.setLetterSize(size);
}
