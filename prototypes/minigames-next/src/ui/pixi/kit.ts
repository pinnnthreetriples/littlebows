// Small building blocks every Pixi screen uses: a picture at a width, press feedback (SPEC press feedback: a quick press, a slower
// release, a light haptic), plain text in a type role.
import gsap from "gsap";
import { BitmapFontManager, BitmapText, Container, Sprite, Text, type ContainerChild } from "pixi.js";
import { app, textRes } from "../../core/app";
import { onFrame } from "../../core/loop";
import type { ArtName } from "../../design/art";
import { ease, legible, palette, time, touch, type as T, type ColorName, type TypeRole } from "../../design/tokens";
import { pixiFamilies, type FontSlot } from "../../design/fonts";
import { tex } from "../../core/assets";
import { haptic } from "../../core/telegram";
import { onCancel } from "../../core/pointer";
import { uiLook } from "../../design/parts/ui";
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
const SN = uiLook.snap;

function stepSnaps(dt: number): void {
  const res = app.renderer.resolution;
  // frozen clock (a keyframe): no time passes, the offset jumps
  const slide = dt > 0 ? (SN.glide * dt) / 1000 : Infinity;
  for (const e of snaps) {
    if (!e.owner.visible) continue;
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
  if (!snaps.size) onFrame(stepSnaps);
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

/** A picture `w` CSS px wide (height keeps the art's proportions), anchored at (ax, ay). */
export function pic(name: ArtName, w: number, ax = 0.5, ay = 0.5): Sprite {
  const s = new Sprite(tex(name));
  s.anchor.set(ax, ay);
  s.scale.set(w / s.texture.width);
  return s;
}

type LabelOpts = { align?: "left" | "center" | "right"; wrap?: number; upper?: boolean; track?: number; shadow?: ColorName; family?: FontSlot; size?: number };

// One letter page per family+weight+size for every label in the game (letters drawn white, coloured by tint), so
// labels of any colour batch together with the art. The letters are drawn at the size they are shown, at the screen's
// own pixel density: Pixi's default draws them at 100 px and squeezes them 8–10× down, which smeared every small
// line. Arabic needs joined letters: it stays canvas text.
const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/;
const fontNames = new Set<string>();
function letterFont(family: string[], weight: string, size: number): string {
  const name = `lb ${family[0]} ${weight} ${size} @${textRes}`;
  if (!fontNames.has(name)) {
    fontNames.add(name);
    BitmapFontManager.install({ name, style: { fontFamily: family, fontWeight: weight as "800", fontSize: size, fill: palette.white }, resolution: textRes, padding: uiLook.kit.fontPadding });
  }
  return name;
}

/** Plain text in a type role (DOM-like text: names, lines, captions). Origin: vertical middle, `align` horizontally. */
export class Label extends Container {
  private main!: BitmapText | Text;
  /** the letters' size in its own units (the overflow check multiplies it by the world scale) */
  get fontPx(): number {
    return this.opts.size ?? T[this.role].size;
  }
  private under: BitmapText | Text | null = null;
  private value = "";
  /** the letters live here; `keepSharp` slides it onto the pixel grid while the label stands */
  readonly face = new Container({ label: "face" });
  private corner: { x: number; y: number } | null = null;
  private stop: () => void;
  constructor(text: string, private role: TypeRole, private color: ColorName, private opts: LabelOpts = {}) {
    super({ label: "label" });
    this.addChild(this.face);
    this.stop = keepSharp(this, this.face, () => this.letterCorner());
    this.text = text;
  }
  /** the first letter's corner (its fraction is every letter's: the glyphs are laid out on whole units) */
  letterCorner(): { x: number; y: number } {
    if (!this.corner) {
      const b = this.main.getLocalBounds();
      this.corner = { x: b.minX, y: b.minY };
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
    if (this.opts.upper) v = v.toUpperCase();
    if (v === this.value && this.main) return;
    this.value = v;
    const rtl = RTL_RE.test(v);
    if (!this.main || rtl !== this.main instanceof Text) this.make(rtl);
    this.main.text = v;
    if (this.under) this.under.text = v;
    this.corner = null;
  }
  /** width of the letters (CSS px) */
  get textWidth(): number {
    return this.main.width;
  }
  private make(rtl: boolean): void {
    this.main?.destroy();
    this.under?.destroy();
    const r = T[this.role];
    const o = this.opts;
    const family = pixiFamilies(o.family ?? (r.family as FontSlot)), size = o.size ?? r.size, weight = String(r.weight) as "800";
    const style = {
      fontFamily: rtl ? family : letterFont(family, weight, size),
      fontSize: size,
      fontWeight: weight,
      lineHeight: o.size ? o.size * (r.line / r.size) : r.line,
      fill: rtl ? palette[this.color] : palette.white,
      align: o.align ?? "left",
      letterSpacing: o.track ?? 0,
      wordWrap: !!o.wrap,
      wordWrapWidth: o.wrap ?? 0,
    } as const;
    const mk = (fill: number): BitmapText | Text => {
      const t = rtl ? new Text({ text: "", style: { ...style, fill }, resolution: Math.min(2, devicePixelRatio || 1) * uiLook.sticker.dprBoost }) : new BitmapText({ text: "", style });
      if (!rtl) t.tint = fill;
      t.anchor.set(o.align === "center" ? 0.5 : o.align === "right" ? 1 : 0, 0.5);
      return t;
    };
    this.under = o.shadow ? mk(palette[o.shadow]) : null;
    if (this.under) this.under.y = uiLook.kit.shadowDy;
    this.main = mk(palette[this.color]);
    if (this.under) this.face.addChild(this.under);
    this.face.addChild(this.main);
    this.corner = null;
  }
}

export function label(text: string, role: TypeRole, color: ColorName, opts: LabelOpts = {}): Label {
  return new Label(text, role, color, opts);
}

/** The letter size, in a part's own units, that shows at least `legible.px` on the screen when the part is drawn at
 *  `scale` (under 1 on a small window); `size` itself when that is enough. */
export const legibleSize = (size: number, scale: number): number => Math.max(size, legible.px / scale);
/** The scale for a part whose smallest letters are `size` (own units): `scale`, or more if its letters would show under
 *  `legible.px` (the part grows past its share on a small window). */
export const legibleScale = (scale: number, size: number): number => (size * scale < legible.px ? legible.px / size : scale);

/** Makes a container a button: hit area at least 48×48, press scale and haptic, tap → fn. */
export function pressable(c: Container, fn: () => void, { scale = touch.pressScale, hit }: { scale?: number; hit?: { x: number; y: number; w: number; h: number } } = {}): void {
  c.eventMode = "static";
  c.cursor = "pointer";
  if (hit) {
    const w = Math.max(touch.min, hit.w), h = Math.max(touch.min, hit.h);
    c.hitArea = { contains: (x: number, y: number) => x >= hit.x - (w - hit.w) / 2 && x <= hit.x + hit.w + (w - hit.w) / 2 && y >= hit.y - (h - hit.h) / 2 && y <= hit.y + hit.h + (h - hit.h) / 2 };
  }
  const base = { x: c.scale.x, y: c.scale.y };
  let down = false;
  c.on("pointerdown", (e) => {
    down = true;
    onCancel(e.pointerId, up);
    haptic("press");
    gsap.to(c.scale, { x: base.x * scale, y: base.y * scale, duration: time.pressDown, ease: ease.out, overwrite: true });
  });
  const up = () => {
    if (!down) return;
    down = false;
    gsap.to(c.scale, { x: base.x, y: base.y, duration: time.pressUp, ease: ease.pop, overwrite: true });
  };
  c.on("pointerup", up);
  c.on("pointerupoutside", up);
  c.on("pointertap", fn);
}

/** Adds children and returns the parent (for terse building). */
export function group(label: string, ...kids: ContainerChild[]): Container {
  const c = new Container({ label });
  if (kids.length) c.addChild(...kids);
  return c;
}
