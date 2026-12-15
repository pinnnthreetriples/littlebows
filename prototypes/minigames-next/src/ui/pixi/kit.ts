// Small building blocks every Pixi screen uses: a picture at a width, press feedback (SPEC press feedback: a quick press, a slower
// release, a light haptic), plain text in a type role.
import gsap from "gsap";
import { BitmapFontManager, BitmapText, Container, Sprite, Text, type ContainerChild } from "pixi.js";
import { textRes } from "../../core/app";
import type { ArtName } from "../../design/art";
import { ease, legible, palette, time, touch, type as T, type ColorName, type TypeRole } from "../../design/tokens";
import { pixiFamilies, type FontSlot } from "../../design/fonts";
import { tex } from "../../core/assets";
import { haptic } from "../../core/telegram";
import { onCancel } from "../../core/pointer";
import { uiLook } from "../../design/parts/ui";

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
  constructor(text: string, private role: TypeRole, private color: ColorName, private opts: LabelOpts = {}) {
    super({ label: "label" });
    this.text = text;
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
      // on whole screen pixels, as the stickers
      t.roundPixels = true;
      t.anchor.set(o.align === "center" ? 0.5 : o.align === "right" ? 1 : 0, 0.5);
      return t;
    };
    this.under = o.shadow ? mk(palette[o.shadow]) : null;
    if (this.under) this.under.y = uiLook.kit.shadowDy;
    this.main = mk(palette[this.color]);
    if (this.under) this.addChild(this.under);
    this.addChild(this.main);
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
