// Sticker text: the game's display lettering (old ds/text.js recipe) baked by the browser's own text engine into ONE
// texture per label (cells for letters, a second row for the glowing "hot" twin), so a label is one batch and every
// script works (Cyrillic, Latin, Arabic with joined letters). Latin/Cyrillic can be split into one sprite per letter
// for the stamp/glint/live letter motions; Arabic stays one piece (its letters join).
import { CanvasSource, Container, Rectangle, Sprite, Texture, type RenderLayer } from "pixi.js";
import { typeSet, type TextLook, type TextRole } from "../../design/type-set";
import { hex, legible, rgba, type ColorName } from "../../design/tokens";
import { fonts } from "../../design/fonts";
import { ATLAS_RES, atlasFits, atlasPiece } from "./atlas";
import { textRes } from "../../core/app";
import { keepSharp } from "./kit";
import { uiLook } from "../../design/parts/ui";
import { currentLang } from "../../services/i18n";
import { canvasSource } from "./canvasSource";

const S = uiLook.sticker;

// labels that keep their text live in the shared atlas (one batch with the art); a label whose text keeps changing
// (timers, count-ups) gets its own small canvas after a few changes, so the atlas does not fill with old values
const shared = new Map<string, Texture>();
/** Words too wide for a page of the atlas (a win's number on a sharp screen is 1370 px), each with a canvas of its own, kept while somebody
 *  holds them: drawn ahead they were thrown away, and drawn again in the frame that shows them. `uses`: the stickers that show one now. */
const wide = new Map<string, { src: CanvasSource; uses: number }>();
let held = 0;
const dropWide = (): void => {
  if (held) return;
  for (const [key, w] of wide) if (!w.uses) {
    w.src.destroy();
    wide.delete(key);
  }
};
/** From now on the wide words drawn are kept, till the answer is called (the last one of those who hold them) */
export function holdWide(): () => void {
  held++;
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    held--;
    dropWide();
  };
}
/** the pictures of the words kept now (to put them on the graphics card ahead) */
export const wideSources = (): CanvasSource[] => [...wide.values()].map((w) => w.src);
const LIVE_AFTER = 2;

const RTL_RE = /[֐-ࣿיִ-ﻼ]/;
export const isRtlText = (s: string): boolean => RTL_RE.test(s);
const DPR = () => Math.min(2, Math.max(1, devicePixelRatio || 1)) * S.dprBoost;
const FAMILY = `${fonts.display}, ${fonts.arabic}, sans-serif`;
const TEXT_FAMILY = `${fonts.text}, ${fonts.arabic}, sans-serif`;
const SPACE_RE = /[ \u00A0]/, GLYPH_RE = /[\u2212+\u00D7%:]/, DIGIT_RE = /\d/;
const hasGlyph = (t: string): boolean => t.length > 1 && GLYPH_RE.test(t);
/** the words as a role writes them: in capitals where it has only capitals (by the language's own rule: Turkish «i» → «İ») */
export const inCase = (text: string, caps: boolean): string => (caps ? text.toLocaleUpperCase(currentLang()) : text);

interface GlyphAdj { scale: number; dy: number; gapBefore: number; gapAfter: number }
const PLAIN_GLYPH: GlyphAdj = { scale: 1, dy: 0, gapBefore: 0, gapAfter: 0 };
/** Optical adjustments for «−», «+», «×», «%» and «:» in display lettering (design/parts/ui.ts `sticker.glyph`). */
function glyphOf(ch: string, prev: string, next: string, size: number): GlyphAdj {
  const G = S.glyph, p = DIGIT_RE.test(prev) ? size : 0, n = DIGIT_RE.test(next) ? size : 0;
  return ch === "%" ? { scale: G.percentScale, dy: -G.percentLift * size, gapBefore: G.pctGap * p, gapAfter: 0 }
    : ch === "\u00D7" ? { scale: G.timesScale, dy: -G.timesLift * size, gapBefore: G.timesGap * p, gapAfter: G.timesGap * n }
    : ch === "\u2212" || ch === "+" ? { scale: 1, dy: ch === "+" ? 0 : -G.minusLift * size, gapBefore: 0, gapAfter: G.signGap * n }
    : ch === ":" ? { scale: 1, dy: -G.colonLift * size, gapBefore: 0, gapAfter: 0 }
    : PLAIN_GLYPH;
}

/** a role of the set (design/type-set.ts) as it is drawn: at its size after fitting, its outline and side in px */
export interface StickerStyle extends Omit<TextLook, "style" | "caps" | "hand"> { sw: number; depth: number; soft: boolean }
/** Every outline and side is the same share of the letters' size: 2-3 px on a small word closed its counters, and a soft
 *  dark halo smeared an 18-20 px one (owner 2026-12-16: «сам текст какой-то замыленный»), so the shadow is tight. */
function dress(look: TextLook, size: number, ink?: RibbonInk): StickerStyle {
  const D = S.dressed, h = look.hand;
  return {
    face: look.face, weight: look.weight, size, fill: look.fill, shade: look.shade,
    track: look.track * (size / look.size),
    stroke: ink?.stroke ?? look.stroke, under: ink?.under ?? look.under,
    sw: h?.sw ?? (look.stroke ? Math.max(D.minSw, size * D.sw) : 0), depth: h?.depth ?? (look.stroke ? Math.max(1, Math.round(size * D.depth)) : 0), soft: !!h,
  };
}

/** a ribbon's title takes its outline from the ribbon's cloth (design/catalog.ts ribbonTone) */
export interface RibbonInk { stroke: ColorName; under: ColorName }
export interface StickerOpts {
  text: string;
  /** what it is in the game (design/type-set.ts): its face, size, colours and outline follow */
  role: TextRole;
  /** the outline and the side in the colour of what it lies on: a ribbon's title, the words of the reels' clockwork */
  ink?: RibbonInk;
  /** shrink the size until the whole text is at most this wide (CSS px) */
  fit?: number;
  /** a shorter wording of the same text (its `*.short` key): drawn when the full one would break the game's rule for
   *  letters in `fit` (design/tokens.ts `legible`: under 12 px on the screen, or squeezed too hard) */
  short?: string;
  /** the letters of the full wording may shrink to this share of their size before the short one comes (`legible.squeeze`) */
  least?: number;
  /** the scale its part is drawn at on the screen (under 1 on a small window): for that rule, and the letters grow back
   *  to it when their role's own size would show smaller. The letters are drawn at the size they have there (as a label's,
   *  ui/pixi/kit.ts): drawn for a 390 px stage and stretched to a bigger window, they were soft (owner 2026-12-22) */
  shown?: number;
  /** drawn this many times bigger than its own units where that is not `shown` (a part that grows on its way) */
  bake?: number;
  /** the letters grow by it: a ribbon's title (its part is drawn smaller than 1 by design), a sign on a grown button */
  zoom?: number;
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
type Face = Pick<TextLook, "face" | "weight">;
const font = (size: number, f: Face) => `${f.weight} ${size}px ${f.face === "text" ? TEXT_FAMILY : FAMILY}`;

interface Run { str: string; x: number; scale: number; dy: number }
interface Line { readonly out: readonly Run[]; readonly width: number }
/** Lines measured already: a label asks for the same words several times over (fitting, its cells, its place), and the start of the
 *  game asked 509 times for 199 of them. Dropped when it grows past MEASURED (clocks) and when a font comes (other widths). */
const measured = new Map<string, Line>();
const MEASURED = 600; // not-look: how many lines are remembered
if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", () => measured.clear());
/** A line in whole words (or individual glyphs when it holds «−», «+» or «%»): where each starts and the line's width. A space
 *  is never narrower than `S.wordGap` of the size; right-to-left text is one piece. */
function runs(text: string, size: number, track: number, face: Face): Line {
  const key = `${size}|${track}|${face.weight}|${face.face}|${text}`, had = measured.get(key);
  if (had) return had;
  if (measured.size >= MEASURED) measured.clear();
  const line = measureLine(text, size, track, face);
  measured.set(key, line);
  return line;
}
function measureLine(text: string, size: number, track: number, face: Face): Line {
  const c = ctx2d();
  c.font = font(size, face);
  const rtl = isRtlText(text);
  if (rtl) return { out: [{ str: text, x: 0, scale: 1, dy: 0 }], width: c.measureText(text).width + Math.max(0, [...text].length - 1) * track };
  const chars = [...text];
  const glyph = hasGlyph(text);
  if (!SPACE_RE.test(text) && !glyph) return { out: [{ str: text, x: 0, scale: 1, dy: 0 }], width: c.measureText(text).width + Math.max(0, chars.length - 1) * track };
  const gap = Math.max(c.measureText(" ").width, S.wordGap * size);
  const out: Run[] = [];
  let x = 0;
  if (glyph) {
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (SPACE_RE.test(ch)) {
        x += gap + track;
        continue;
      }
      const g = glyphOf(ch, chars[i - 1] ?? "", chars[i + 1] ?? "", size);
      x += g.gapBefore;
      c.font = font(size * g.scale, face);
      out.push({ str: ch, x, scale: g.scale, dy: g.dy });
      x += c.measureText(ch).width + g.gapAfter + (i + 1 < chars.length ? track : 0);
    }
    return { out, width: x };
  }
  for (const part of text.split(/([ \u00A0]+)/)) {
    if (!part) continue;
    if (SPACE_RE.test(part[0])) x += part.length * (gap + track);
    else {
      out.push({ str: part, x, scale: 1, dy: 0 });
      x += c.measureText(part).width + [...part].length * track;
    }
  }
  return { out, width: x - track };
}
const width = (text: string, size: number, track: number, face: Face): number => runs(text, size, track, face).width;
/** the width of a line in a role of the set, at its size or at `size` */
export function measure(text: string, role: TextRole, size: number = typeSet[role].size): number {
  const L: TextLook = typeSet[role];
  return width(inCase(text, L.caps), size, L.track, L);
}
/** a role's letters on a part drawn at the scale `shown`: its size, or what still shows `legible.px` on the screen */
export const letterSize = (role: TextRole, shown = 1): number => Math.max(typeSet[role].size, legible.px / shown);
/** THE rule for a text that does not fit, the same for every role: half a pixel smaller until it does, not under the smallest */
function fitSize(text: string, size: number, L: TextLook, fit: number): number {
  while (size > S.minSize && width(text, size, L.track * (size / L.size), L) > fit) size = Math.floor((size - 0.5) * 10) / 10;
  return size;
}

/** the size a role's letters get in `fit` */
export const sizeIn = (text: string, role: TextRole, fit: number): number => fitSize(inCase(text, typeSet[role].caps), typeSet[role].size, typeSet[role], fit);

/** does the whole text stand in `fit` by the game's rule for letters (design/tokens.ts `legible`), no smaller than `least` of their size? */
function fits(text: string, full: number, L: TextLook, fit: number, shown: number, least: number): boolean {
  const size = fitSize(text, full, L, fit);
  return size * shown >= legible.px && size >= full * least && width(text, size, L.track * (size / L.size), L) <= fit;
}

/** fills or strokes the line word by word (or per adjusted glyph) */
function put(c: CanvasRenderingContext2D, fn: "fillText" | "strokeText", text: string, s: StickerStyle, x: number, y: number, rtl: boolean): void {
  if (rtl || (!SPACE_RE.test(text) && !hasGlyph(text))) return c[fn](text, x, y);
  const baseW = c.lineWidth;
  for (const r of runs(text, s.size, s.track, s).out) {
    if (r.scale !== 1) {
      c.font = font(s.size * r.scale, s);
      if (fn === "strokeText") c.lineWidth = baseW * r.scale;
    }
    c[fn](r.str, x + r.x, y + r.dy);
    if (r.scale !== 1) {
      c.font = font(s.size, s);
      c.lineWidth = baseW;
    }
  }
}

/** Paints dressed lettering onto an arbitrary 2D canvas using a role of the set (shared by Sticker and wheel numbers). */
export function paintRole(c: CanvasRenderingContext2D, text: string, role: TextRole, size: number, x: number, by: number, minSw: number = S.dressed.minSw): void {
  const s = dress(typeSet[role], size);
  if (s.sw) s.sw = Math.max(minSw, size * S.dressed.sw);
  paint(c, text, s, x, by, false, isRtlText(text));
}

function paint(c: CanvasRenderingContext2D, text: string, s: StickerStyle, x: number, by: number, hot: boolean, rtl: boolean): void {
  c.font = font(s.size, s);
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
    if (s.sw) put(c, "strokeText", text, s, x, by, rtl);
    c.shadowBlur = 0;
    c.fillStyle = hex("white");
    put(c, "fillText", text, s, x, by, rtl);
    c.restore();
    return;
  }
  if (!s.stroke || !s.under) {
    // plain letters: one colour, one fine shadow
    c.fillStyle = hex(s.fill[0]);
    c.shadowColor = hex(s.shade);
    c.shadowOffsetY = uiLook.kit.shadowDy * k;
    put(c, "fillText", text, s, x, by, rtl);
    c.restore();
    return;
  }
  c.lineWidth = s.sw;
  c.strokeStyle = hex(s.under);
  c.fillStyle = hex(s.under);
  const ds = S.dressed.shadow;
  c.shadowColor = rgba("ink6", s.soft ? S.shadow.alpha : ds.alpha);
  c.shadowBlur = (s.soft ? S.shadow.blur : s.size * ds.blurK) * k;
  c.shadowOffsetY = (s.soft ? S.shadow.dy : s.size * ds.dyK) * k;
  put(c, "strokeText", text, s, x, by + s.depth, rtl);
  c.shadowColor = "transparent";
  for (let d = s.depth; d >= 1; d--) {
    put(c, "strokeText", text, s, x, by + d, rtl);
    put(c, "fillText", text, s, x, by + d, rtl);
  }
  c.strokeStyle = hex(s.stroke);
  put(c, "strokeText", text, s, x, by, rtl);
  const g = c.createLinearGradient(0, by - s.size * S.fillTop, 0, by + s.size * S.fillBottom);
  s.fill.forEach((f: ColorName, i: number) => g.addColorStop(s.fill.length === 1 ? 0 : i / (s.fill.length - 1), hex(f)));
  c.fillStyle = g;
  put(c, "fillText", text, s, x, by, rtl);
  const gl = S.dressed.gloss;
  if (gl.alpha > 0 && s.fill.length > 1) {
    const hg = c.createLinearGradient(0, by - s.size * S.fillTop, 0, by - s.size * gl.bottom);
    hg.addColorStop(0, rgba("white", gl.alpha));
    hg.addColorStop(1, rgba("white", 0));
    c.fillStyle = hg;
    put(c, "fillText", text, s, x, by, rtl);
  }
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
  /** the running light over the letters (ui/pixi/sheen.ts `word`): cut to these very letters, it goes with them */
  light: Container | null = null;
  textWidth = 0;
  textHeight = 0;
  /** where the middle of every letter stands */
  lettersY = 0;
  private source: CanvasSource | null = null;
  /** the kept picture it shows (`holdWide`), not its own to destroy */
  private kept: { uses: number } | null = null;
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

  /** the words as drawn (the short wording where the full one does not fit) */
  get text(): string {
    return this.drawn;
  }
  set text(v: string) {
    this.say(v);
  }
  private drawn = "";
  /** new words, with their shorter wording if they have one; `hot`: with the glowing twin or without it from now on */
  say(text: string, short?: string, hot = this.opts.hot): void {
    if (text === this.opts.text && short === this.opts.short && hot === this.opts.hot) return;
    this.opts = { ...this.opts, text, short, hot };
    this.changes++;
    this.build();
  }
  setFit(fit: number, least = this.opts.least): void {
    if (fit === this.opts.fit && least === this.opts.least) return;
    this.opts = { ...this.opts, fit, least };
    this.build();
  }

  /** the letters are at most this big: words side by side share the size of the tightest (`sameSize`); null: their own */
  private cap: number | null = null;
  shrinkTo(size: number | null): void {
    if (size === this.cap) return;
    this.cap = size;
    this.build();
  }

  /** how much fitting shrank the letters (1 = not at all); the overflow check flags texts squeezed too far */
  squeeze = 1;
  /** how far (its own px) the letters stick out of `fit` at the smallest size: 0 = they stand in it (for the checks) */
  get over(): number {
    return this.opts.fit ? Math.max(0, this.textWidth - this.opts.fit) : 0;
  }
  /** the letters' own box, without the room their picture keeps for outline and shadow (for the checks) */
  get letters(): Rectangle {
    return new Rectangle(-this.textWidth * (this.opts.anchor ?? 0.5), -this.textHeight * S.midK, this.textWidth, this.textHeight * S.midK * 2);
  }

  private build(): void {
    this.clear();
    const look: TextLook = typeSet[this.opts.role];
    const { fit, shown = 1, zoom = 1, least = legible.squeeze } = this.opts;
    const full = letterSize(this.opts.role, shown) * zoom, max = Math.min(full, this.cap ?? full);
    const long = inCase(this.opts.text, look.caps), short = this.opts.short && inCase(this.opts.short, look.caps);
    const text = (this.drawn = short && fit && !fits(long, full, look, fit, shown, least) ? short : long);
    const s = (this.style = dress(look, fit ? fitSize(text, max, look, fit) : max, this.opts.ink));
    this.squeeze = s.size / full;
    const anchor = this.opts.anchor ?? 0.5;
    const rtl = isRtlText(text);
    const split = !!this.opts.letters && !rtl && [...text].length > 1;
    const cells = split ? [...text] : [text];
    // letters at least as fine as the screen (on Low the art's pages are coarser than the screen)
    const res = Math.max(ATLAS_RES, textRes);
    // `b` px of its picture in one of its own; its pieces are whole pixels of the picture
    const b = this.opts.bake ?? shown, q = b === 1 ? 1 : b * res;
    const pad = Math.ceil(s.sw + s.depth + S.padExtra);
    const h = Math.ceil((s.size * S.heightK + pad * 2) * q) / q;
    const by = pad + s.size * S.baselineK;
    const adj = split ? cells.map((ch, i) => glyphOf(ch, cells[i - 1] ?? "", cells[i + 1] ?? "", s.size)) : [];
    const cellStyle = (i: number): StickerStyle => {
      if (!split || adj[i].scale === 1) return s;
      const sc = adj[i].scale;
      return { ...s, size: s.size * sc, sw: s.sw * sc, depth: Math.max(1, Math.round(s.depth * sc)), track: 0 };
    };
    const widths = cells.map((ch, i) => Math.ceil((width(ch, split ? s.size * adj[i].scale : s.size, split ? 0 : s.track, s) + pad * 2) * q) / q);
    const W = widths.reduce((a, b) => a + b, 0);
    const rows = this.opts.hot ? 2 : 1;
    const draw = (c: CanvasRenderingContext2D) => {
      c.scale(b, b);
      let x0 = 0;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].trim()) {
          const cs = cellStyle(i), dy = split ? adj[i].dy : 0;
          const x = rtl ? x0 + widths[i] - pad : x0 + pad;
          paint(c, cells[i], cs, x, by + dy, false, rtl);
          if (rows === 2) paint(c, cells[i], cs, x, by + dy + h, true, rtl);
        }
        x0 += widths[i];
      }
    };
    let src: CanvasSource;
    let ox = 0, oy = 0;
    const key = `${text}|${JSON.stringify(s)}|${split}|${rows}|${b}`;
    // already in the atlas (drawn before, or warmed up ahead with warmStickers) → free; else atlas while the text is
    // still settling, own canvas once it keeps changing
    if (!this.opts.own && (shared.has(key) || (this.changes < LIVE_AFTER && atlasFits(W * b, h * b * rows, res)))) {
      let piece = shared.get(key);
      if (!piece) {
        piece = atlasPiece(W * b, h * b * rows, draw, res);
        shared.set(key, piece);
      }
      src = piece.source as CanvasSource;
      ox = piece.frame.x;
      oy = piece.frame.y;
    } else {
      const dpr = DPR(), keep = held > 0 && !this.opts.own && !atlasFits(W * b, h * b * rows, res), id = `${key}|${dpr}`;
      let had = keep ? wide.get(id) : undefined;
      if (had) src = had.src;
      else {
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.ceil(W * b * dpr));
        cv.height = Math.ceil(h * b * rows * dpr);
        const c = cv.getContext("2d")!;
        c.scale(dpr, dpr);
        draw(c);
        src = canvasSource(cv, dpr);
        if (keep) wide.set(id, (had = { src, uses: 0 }));
        else this.source = src;
      }
      if (had) {
        had.uses++;
        this.kept = had;
      }
    }
    let cx = 0;
    const total = width(text, s.size, s.track, s);
    // every letter's top-left corner on a whole device pixel of the sticker's own space: the sticker as a whole is then
    // set on the screen grid by `keepSharp`, and all its letters are on it
    const grid = (v: number) => Math.round(v * textRes * b) / (textRes * b);
    const midK = look.caps || text === text.toLocaleUpperCase(currentLang()) ? S.midK : S.midLowerK;
    const yMid = (this.lettersY = grid(s.size * midK - by) + h / 2);
    let first = true;
    const orig = b === 1 ? undefined : (w: number) => new Rectangle(0, 0, w, h);
    const hots: Sprite[] = [];
    let adv = 0;
    for (let i = 0; i < cells.length; i++) {
      const w = widths[i], cw = split ? width(cells[i], s.size * adj[i].scale, 0, s) : 0;
      if (split) adv += adj[i].gapBefore;
      if (cells[i].trim()) {
        const t = new Texture({ source: src, frame: new Rectangle(ox + cx * b, oy, w * b, h * b), orig: orig?.(w) });
        this.textures.push(t);
        const sp = new Sprite({ texture: t });
        const ax = split ? 0.5 : anchor;
        sp.anchor.set(ax, 0.5);
        // the letters' edge stands on the origin, not their picture's, which has room for the outline (anchor 0 or 1)
        sp.x = split ? -total * anchor + adv + cw / 2 : (ax - 0.5) * 2 * pad;
        sp.x = grid(sp.x - ax * w) + ax * w;
        sp.y = yMid;
        if (first) this.corner = { x: sp.x - ax * w, y: sp.y - h / 2 };
        first = false;
        this.parts.push(sp);
        this.face.addChild(sp);
        if (rows === 2) {
          const ht = new Texture({ source: src, frame: new Rectangle(ox + cx * b, oy + h * b, w * b, h * b), orig: orig?.(w) });
          this.textures.push(ht);
          const hs = new Sprite({ texture: ht });
          hs.anchor.copyFrom(sp.anchor);
          hs.position.copyFrom(sp.position);
          hs.alpha = 0;
          hs.visible = false;
          hots.push(hs);
        }
      }
      if (split) adv += cw + adj[i].gapAfter + s.track;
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
    this.light?.destroy();
    this.light = null;
    if (this.hots.length && this.opts.layer) this.opts.layer.detach(...this.hots);
    this.face.removeChildren();
    for (const p of [...this.parts, ...this.hots]) p.destroy();
    for (const t of this.textures) t.destroy(false);
    this.source?.destroy();
    this.source = null;
    if (this.kept) {
      this.kept.uses--;
      this.kept = null;
      dropWide();
    }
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
export function warmStickers(opts: Omit<StickerOpts, "text">, texts: Pick<StickerOpts, "text" | "hot">[], each: (fn: () => void) => () => void): () => void {
  const list = [...texts];
  const stop = each(() => {
    const t = list.shift();
    if (t === undefined) return stop();
    new Sticker({ ...opts, ...t }).destroy();
  });
  return stop;
}

/** Words side by side (two buttons of one row) drawn at one size: the size the tightest of them fits at. */
export function sameSize(words: Sticker[]): void {
  const size = Math.min(...words.map((w) => w.style.size));
  for (const w of words) w.shrinkTo(size);
}
