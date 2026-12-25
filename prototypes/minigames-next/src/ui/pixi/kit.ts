// Small building blocks every Pixi screen uses: a picture at a width, press feedback (SPEC press feedback: a quick press, a slower
// release, a light haptic), plain text in a role of the set (design/type-set.ts).
import gsap from "gsap";
import { BitmapFontManager, BitmapText, Container, Sprite, Text, type ContainerChild, type TextureSource } from "pixi.js";
import { app, textRes } from "../../core/app";
import { onFrame } from "../../core/loop";
import type { ArtName } from "../../design/art";
import { ease, legible, palette, time, touch } from "../../design/tokens";
import { lineOf, typeSet, type PlainRole, type TextLook } from "../../design/type-set";
import { pixiFamilies } from "../../design/fonts";
import { currentLang } from "../../services/i18n";
import { tex } from "../../core/assets";
import { sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { onCancel, onDrag } from "../../core/pointer";
import { scrolling } from "../../core/probe";
import type { Sfx } from "../../audio/engine";
import { uiLook } from "../../design/parts/ui";
import { measureOnlyUsedPairs, type LetterPage } from "./letterPairs";
import { smooth } from "./smooth";

// Words on the pixel grid. A word is sharp only when its letters start on a whole device pixel; half a pixel off smears
// every letter over two. Pixi's own `roundPixels` rounds each letter on its own, on every frame, so a word riding a
// slowly moving parent (a bobbing tile) stepped in whole pixels while the tile glided, and its letters stepped out of
// turn with each other (owner 2026-12-15). Instead the letters keep their fractional place while the parent moves
// (they glide with it, as one piece) and a small offset of the whole word (`face`) sets them on the grid once the
// parent has stood for a few frames; the offset slides in and out, so nothing clicks. The letters inside a word are
// laid out on the grid themselves (sticker.ts, and BitmapText rounds its glyphs), so one offset sets all of them.
interface Snap {
  owner: Container;
  /** holds the letters; its position is the offset */
  face: Container;
  /** the word's first letter corner in the owner's space (any corner of a letter: all share the grid) */
  ref: () => { x: number; y: number };
  a: number; d: number; tx: number; ty: number;
  still: number;
}
const snaps = new Set<Snap>();
/** stepSnaps is on the loop (once: re-added each time the set emptied and filled again, it ran twice and more a frame) */
let snapsHooked = false;
const SN = uiLook.snap;

/** neither it nor anything it stands in is hidden (it has a parent at all) */
function shown(c: Container): boolean {
  if (!c.parent) return false;
  for (let p: Container | null = c; p; p = p.parent) if (!p.visible) return false;
  return true;
}
function stepSnaps(dt: number): void {
  const res = app.renderer.resolution;
  // frozen clock (a keyframe): no time passes, the offset jumps
  const slide = dt > 0 ? (SN.glide * dt) / 1000 : Infinity;
  for (const e of snaps) {
    // a word in a hidden branch (a covered scene, a closed sheet) is not drawn: no transform to read for it
    if (!shown(e.owner)) continue;
    const m = e.owner.worldTransform;
    const moved = Math.abs(m.tx - e.tx) > SN.eps || Math.abs(m.ty - e.ty) > SN.eps || Math.abs(m.a - e.a) > SN.eps || Math.abs(m.d - e.d) > SN.eps;
    e.tx = m.tx; e.ty = m.ty; e.a = m.a; e.d = m.d;
    e.still = moved ? 0 : Math.min(e.still + 1, SN.still);
    let gx = 0, gy = 0;
    if (e.still >= SN.still && Math.abs(m.b) < SN.eps && Math.abs(m.c) < SN.eps && Math.abs(m.a) > SN.eps && Math.abs(m.d) > SN.eps) {
      const r = e.ref();
      const wx = m.tx + m.a * r.x, wy = m.ty + m.d * r.y;
      gx = (Math.round(wx * res) / res - wx) / m.a;
      gy = (Math.round(wy * res) / res - wy) / m.d;
    }
    const f = e.face;
    const dx = gx - f.x, dy = gy - f.y;
    if (dx || dy) f.position.set(f.x + Math.sign(dx) * Math.min(Math.abs(dx), slide), f.y + Math.sign(dy) * Math.min(Math.abs(dy), slide));
  }
}

/** Starts keeping the words of `owner` (their container `face`) sharp when standing, smooth when moving. Returns the stop. */
export function keepSharp(owner: Container, face: Container, ref: () => { x: number; y: number }): () => void {
  if (!snapsHooked) {
    snapsHooked = true;
    onFrame(stepSnaps);
  }
  const e: Snap = { owner, face, ref, a: 0, d: 0, tx: 0, ty: 0, still: 0 };
  snaps.add(e);
  return () => void snaps.delete(e);
}

/** What the sharpness check reads: is the word standing, and how far (device pixels) is its first letter from the grid.
 *  null when the word cannot be set on the grid (turned or sheared by its parents). */
export function sharpness(owner: Container, face: Container, ref: { x: number; y: number }): { still: boolean; off: number } | null {
  const m = owner.worldTransform;
  if (Math.abs(m.b) > SN.eps || Math.abs(m.c) > SN.eps) return null;
  const res = app.renderer.resolution;
  const wx = (m.tx + m.a * (ref.x + face.x)) * res, wy = (m.ty + m.d * (ref.y + face.y)) * res;
  return { still: [...snaps].some((e) => e.owner === owner && e.still >= SN.still), off: Math.max(Math.abs(wx - Math.round(wx)), Math.abs(wy - Math.round(wy))) };
}

/** A small picture that stands still at one size (a round button, its cross or arrow), drawn once at that size
 *  (ui/pixi/smooth.ts): its scale is 1. For a picture that keeps changing size use `pic`. */
export function sharpPic(name: ArtName, w: number, ax = 0.5, ay = 0.5): Sprite {
  const t = tex(name);
  const s = new Sprite(smooth(name, w, (w * t.height) / t.width, { end: 0 }));
  s.anchor.set(ax, ay);
  return s;
}

/** A picture `w` CSS px wide (height keeps the art's proportions), anchored at (ax, ay). A small one shown at half its
 *  art or less is drawn at that size first (ui/pixi/smooth.ts, uiLook.smooth.icon); its scale stays relative to its texture. */
export function pic(name: ArtName, w: number, ax = 0.5, ay = 0.5): Sprite {
  const t = tex(name), h = (w * t.height) / t.width;
  const small = Math.max(w, h) <= uiLook.smooth.icon && t.width >= 2 * w;
  const s = new Sprite(small ? smooth(name, w, h, { end: 0 }) : t);
  s.anchor.set(ax, ay);
  s.scale.set(w / s.texture.width);
  return s;
}

/** `shown`: the scale its part is drawn at on the screen; the letters grow back to legible.px under 1, and their page is
 *  drawn at the size they have on the screen (the label's own scale undoes it): a page drawn for a 390 px stage and
 *  shown on a stage 0.92 or 1.03 times that was stretched, every letter soft (owner 2026-12-20: «текст размытый») */
type LabelOpts = { align?: "left" | "center" | "right"; wrap?: number; shown?: number; fit?: number };

// One letter page per family+weight+size for every label in the game (letters drawn white, coloured by tint), so
// labels of any colour batch together with the art. The letters are drawn at the size they are shown, at the screen's
// own pixel density: Pixi's default draws them at 100 px and squeezes them 8–10× down, which smeared every small
// line. Arabic needs joined letters: it stays canvas text.
const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/;
const fontNames = new Set<string>();
/** the letter pages by name: a page draws a letter the first time a word asks for it */
const pages = new Map<string, { ensureCharacters?: (c: string) => void }>();
/** Pixi's letter layout breaks lines at every `\s`, the no-break space too («60 | дней»): a letter label shows it as this
 *  sign instead, which each letter page holds as a copy of its space (as wide, drawn as nothing) and never breaks at. */
const GLUE = "\uE000", NBSP_RE = /\u00A0/g;
function letterFont(family: string[], weight: string, size: number): string {
  const name = `lb ${family[0]} ${weight} ${size} @${textRes}`;
  if (!fontNames.has(name)) {
    fontNames.add(name);
    // only the digits ahead (a counter shows them all in turn): Pixi's default is the whole Latin alphabet too,
    // and most pages never show a letter of it
    const font = BitmapFontManager.install({ name, chars: "0123456789 ", style: { fontFamily: family, fontWeight: weight as "800", fontSize: size, fill: palette.white }, resolution: textRes, padding: uiLook.kit.fontPadding });
    const dyn = font as unknown as { ensureCharacters?: (c: string) => void; _currentChars?: string[] };
    dyn.ensureCharacters?.(" ");
    font.chars[GLUE] = font.chars[" "];
    dyn._currentChars?.push(GLUE);
    measureOnlyUsedPairs(font as unknown as LetterPage, { [GLUE]: " " });
    pages.set(name, dyn);
  }
  return name;
}

/** Makes the letter page of a role ahead of its first label (a page's first drawing took 15 ms): a scene that draws ahead calls it. */
export function warmLetters(role: PlainRole, shown?: number): void {
  const r = typeSet[role];
  letterFont(pixiFamilies(r.face), String(r.weight), pagePx(Math.max(r.size, legible.px / (shown ?? 1)), bakeOf(shown)));
}
/** The pictures `root` draws, into `into`: its sprites' and meshes' own, and the pages of its letters (a label has no texture of its
 *  own to find: its page was missed by every walk that looked for one, was parked with what a scene does not draw, and went back to
 *  the graphics card in the first frame of the window that shows the label). */
export function sourcesOf(root: Container, into: Set<TextureSource>): void {
  const src = (root as { texture?: { source?: TextureSource } }).texture?.source;
  if (src) into.add(src);
  if (root instanceof BitmapText) for (const p of BitmapFontManager.getFont(root.text, root.style).pages) into.add(p.texture.source);
  for (const k of root.children) sourcesOf(k as Container, into);
}

/** Draws the letters of `text` on a role's page ahead of the label that shows them: a page draws a new letter and measures it
 *  against all it holds in the frame the word is first made (5 lines of new words: 170 ms on a slow phone). A step of work ahead
 *  (core/ahead.ts) calls it with a word at a time. Arabic is canvas text and has no page. */
export function warmWord(role: PlainRole, text: string, shown?: number): void {
  if (RTL_RE.test(text)) return;
  const r = typeSet[role];
  const name = letterFont(pixiFamilies(r.face), String(r.weight), pagePx(Math.max(r.size, legible.px / (shown ?? 1)), bakeOf(shown)));
  pages.get(name)?.ensureCharacters?.((r.caps ? text.toLocaleUpperCase(currentLang()) : text).replace(NBSP_RE, " "));
}
/** how many times bigger than a label's own units its letters' page is drawn: the scale the label is shown at */
const bakeOf = (shown?: number): number => (shown && shown > 0 ? shown : 1);
/** the size of the letters on their page (to a hundredth of a px: one page per size) */
const pagePx = (size: number, k: number): number => Math.round(size * k * 100) / 100; // not-look: rounding to 0.01

/** The narrowest width (not under half of `w`) at which a paragraph still `keeps` its number of lines. */
export function narrowest(w: number, keeps: (x: number) => boolean): number {
  let lo = w / 2, hi = w;
  while (hi - lo > 2) {
    const x = (lo + hi) / 2;
    if (keeps(x)) hi = x;
    else lo = x;
  }
  return hi;
}

/** Plain text in a role of the set (names, lines, captions). Origin: vertical middle, `align` horizontally. */
export class Label extends Container {
  private main!: BitmapText | Text;
  /** the letters' size in its own units (the overflow check multiplies it by the world scale) */
  get fontPx(): number {
    return Math.max(typeSet[this.role].size, legible.px / (this.opts.shown ?? 1));
  }
  private under: BitmapText | Text | null = null;
  private value = "";
  /** the letters' page is drawn this many times bigger than the label's own units (`shown`; 1 for canvas text) */
  private bake = 1;
  /** the letters live here; `keepSharp` slides it onto the pixel grid while the label stands */
  readonly face = new Container({ label: "face" });
  private corner: { x: number; y: number } | null = null;
  private stop: () => void;
  constructor(text: string, private role: PlainRole, private opts: LabelOpts = {}) {
    super({ label: "label" });
    this.addChild(this.face);
    this.stop = keepSharp(this, this.face, () => this.letterCorner());
    this.text = text;
  }
  /** the first letter's corner (its fraction is every letter's: the glyphs are laid out on whole units) */
  letterCorner(): { x: number; y: number } {
    if (!this.corner) {
      const b = this.main.getLocalBounds();
      this.corner = { x: b.minX / this.bake, y: b.minY / this.bake };
    }
    return this.corner;
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.stop();
    super.destroy(options);
  }
  get text(): string {
    return this.value;
  }
  set text(v: string) {
    if (typeSet[this.role].caps) v = v.toLocaleUpperCase(currentLang());
    if (v === this.value && this.main) return;
    this.value = v;
    const rtl = RTL_RE.test(v);
    if (!this.main || rtl !== this.main instanceof Text) this.make(rtl);
    const shown = rtl ? v : v.replace(NBSP_RE, GLUE);
    this.main.text = shown;
    if (this.under) this.under.text = shown;
    if (this.opts.wrap && this.opts.align === "center") this.balance(this.opts.wrap);
    if (this.opts.fit) this.applyFit();
    this.corner = null;
  }
  setFit(fit: number): void {
    if (fit === this.opts.fit) return;
    this.opts = { ...this.opts, fit };
    if (this.main) this.applyFit();
  }
  /** keeps single-line plain text inside `fit` without allocating another bitmap-font page */
  private applyFit(): void {
    const undo = 1 / this.bake; // not-look: undoes the page's scale
    this.main.scale.set(undo);
    if (this.under) this.under.scale.set(undo);
    const fit = this.opts.fit;
    if (!fit || this.main.width <= fit) return;
    const k = Math.max(legible.squeeze, fit / this.main.width);
    this.main.scale.set(undo * k);
    if (this.under) this.under.scale.set(undo * k);
    this.corner = null;
  }
  /** Centred lines of about one length: the narrowest column that keeps their number, so no word is left alone under them. */
  private balance(wrap: number): void {
    const k = this.bake;
    const set = (w: number): number => {
      this.main.style.wordWrapWidth = w * k;
      return this.main.height;
    };
    const h = set(wrap);
    const w = Math.round((h * k) / this.main.style.lineHeight) < 2 ? wrap : narrowest(wrap, (x) => set(x) <= h + 0.5);
    set(w);
    if (this.under) this.under.style.wordWrapWidth = w * k;
  }
  /** how far the letters stand under the label's middle: a line centred in a plate is put this much higher */
  get drop(): number {
    return this.fontPx * uiLook.kit.capDrop;
  }
  /** width of the letters (CSS px) */
  get textWidth(): number {
    return this.main.width;
  }
  private make(rtl: boolean): void {
    this.main?.destroy();
    this.under?.destroy();
    const r: TextLook = typeSet[this.role];
    const o = this.opts;
    const family = pixiFamilies(r.face), weight = String(r.weight) as "800";
    // canvas text (Arabic) is drawn finer than the screen already
    const k = (this.bake = rtl ? 1 : bakeOf(o.shown)), size = pagePx(this.fontPx, k);
    const color = palette[r.fill[0]];
    const undo = 1 / k; // not-look: undoes the page's scale
    const style = {
      fontFamily: rtl ? family : letterFont(family, weight, size),
      fontSize: size,
      fontWeight: weight,
      lineHeight: (size * lineOf(r.size)) / r.size,
      fill: rtl ? color : palette.white,
      align: o.align ?? "left",
      letterSpacing: r.track * k,
      wordWrap: !!o.wrap,
      wordWrapWidth: (o.wrap ?? 0) * k,
    } as const;
    const mk = (fill: number): BitmapText | Text => {
      const t = rtl ? new Text({ text: "", style: { ...style, fill }, resolution: Math.min(2, devicePixelRatio || 1) * uiLook.sticker.dprBoost }) : new BitmapText({ text: "", style });
      if (!rtl) t.tint = fill;
      t.anchor.set(o.align === "center" ? 0.5 : o.align === "right" ? 1 : 0, 0.5);
      t.scale.set(undo);
      return t;
    };
    this.under = mk(palette[r.shade]);
    this.under.y = uiLook.kit.shadowDy;
    this.main = mk(color);
    this.face.addChild(this.under, this.main);
    this.corner = null;
  }
}

export function label(text: string, role: PlainRole, opts: LabelOpts = {}): Label {
  return new Label(text, role, opts);
}

/** `c` lies on a page the finger scrolls: only the lift tells a press on it from a scroll. */
function onScroll(c: Container): boolean {
  for (let p: Container | null = c; p; p = p.parent) if (scrolling.has(p)) return true;
  return false;
}

/** Makes a container a button: hit area at least 48×48, press scale and haptic, tap → fn. A finger that drags over it does not tap it.
 *  Its sound comes under the finger, with the haptic (on a page that scrolls, at the lift). `sound`, `tone`: which and how high (0: `fn`
 *  has its own). */
export function pressable(c: Container, fn: () => void, { scale = touch.pressScale, hit, tone = 1, sound = "tap" }: { scale?: number; tone?: number; sound?: Sfx; hit?: { x: number; y: number; w: number; h: number } } = {}): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  if (hit) {
    const w = Math.max(touch.min, hit.w), h = Math.max(touch.min, hit.h);
    c.hitArea = { contains: (x: number, y: number) => x >= hit.x - (w - hit.w) / 2 && x <= hit.x + hit.w + (w - hit.w) / 2 && y >= hit.y - (h - hit.h) / 2 && y <= hit.y + hit.h + (h - hit.h) / 2 };
  }
  const base = { x: c.scale.x, y: c.scale.y };
  let down = false, dragged = false;
  c.on("pointerdown", (e) => {
    down = true;
    dragged = false;
    onCancel(e.pointerId, up);
    onDrag(e, touch.slop, () => {
      dragged = true;
      up();
    });
    haptic("press");
    if (tone && !onScroll(c)) sfx(sound, 0, 1, tone);
    gsap.to(c.scale, { x: base.x * scale, y: base.y * scale, duration: time.pressDown, ease: ease.out, overwrite: true });
  });
  const up = () => {
    if (!down) return;
    down = false;
    gsap.to(c.scale, { x: base.x, y: base.y, duration: time.pressUp, ease: ease.pop, overwrite: true });
  };
  c.on("pointerup", up);
  c.on("pointerupoutside", up);
  c.on("pointertap", () => {
    if (dragged) return;
    if (tone && onScroll(c)) sfx(sound, 0, 1, tone);
    fn();
  });
}

/** Adds children and returns the parent (for terse building). */
export function group(label: string, ...kids: ContainerChild[]): Container {
  const c = new Container({ label });
  if (kids.length) c.addChild(...kids);
  return c;
}
