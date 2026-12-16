// Parts the sheets share (old funnel kit.js small() / bar() / put() / rigHTML(), the lamp button, the star mark, the glint).
import gsap from "gsap";
import { CanvasSource, Container, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import type { Rig, StickerName } from "../../design/catalog";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, rgba, type ColorName } from "../../design/tokens";
import { drawRig } from "../../games/wheel/rigs";
import { D2R } from "../../fx/curves";
import { capsule, Frame, jelly, Sheen } from "../../ui/pixi/frames";
import { t } from "../../services/i18n";
import { label, pic, pressable, type Label } from "../../ui/pixi/kit";
import { LampButton, violetGlass } from "../../ui/pixi/lampButton";
import { smooth } from "../../ui/pixi/smooth";
import { uiLook } from "../../design/parts/ui";
import { blit, Painter } from "../../ui/pixi/painter";
import { Sticker } from "../../ui/pixi/sticker";

const K = sheetsLook;

/** Linear keyframes: frames are [at, ...values] sorted by `at`; returns the values at u (0..1). */
export function keyframes(u: number, frames: readonly (readonly number[])[]): number[] {
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (u <= b[0]) {
      const k = b[0] === a[0] ? 1 : (u - a[0]) / (b[0] - a[0]);
      return b.slice(1).map((v, j) => a[j + 1] + (v - a[j + 1]) * k);
    }
  }
  return frames[frames.length - 1].slice(1) as number[];
}

/** Outline width and depth of a sticker at `size` (old funnel tone(size)). */
export function tone(size: number, extra: { sw?: number; depth?: number } = {}): { size: number; sw: number; depth: number } {
  const T = K.text.tone;
  return { size, sw: extra.sw ?? Math.max(T.swMin, size * T.swK + T.swAdd), depth: extra.depth ?? Math.max(T.depthMin, Math.round(size * T.depthK)) };
}

/** The old sprite letters: a sticker of a style at a size. */
export function text(value: string, style: StickerName, size: number, o: { fit?: number; short?: string; anchor?: number; sw?: number; depth?: number } = {}): Sticker {
  return new Sticker({ text: value, style, tone: tone(size, o), fit: o.fit, short: o.short, anchor: o.anchor });
}

/** A line of plain text under the sheet's note style, wrapped to `w`; origin: middle of the first line's block. */
export function note(value: string, w: number): Label {
  return label(value, "caption", K.text.note.color, { align: "center", wrap: w, size: K.text.note.size, shadow: "ink5" });
}

/** The small gold caption over a number (old .cap2). */
export function cap2(value: string, align: "left" | "center" = "center"): Label {
  return label(value, "label", "gold3", { align, upper: true, track: K.text.cap2.track, size: K.text.cap2.size, shadow: "violet16" });
}

/** A node that moves by the clock. */
export interface Live extends Container {
  tick(t: number): void;
}

/** A twinkling glint (old star-glint), `lag` seconds into its cycle. */
export function glintMark(size: number, lag = 0): Live {
  const c = new Container() as Live;
  const s = pic("fx_glint", size);
  s.blendMode = "add";
  c.addChild(s);
  const base = size / s.texture.width;
  c.tick = (t) => {
    const G = K.glint;
    const u = ((((t + lag) % G.period) + G.period) % G.period) / G.period;
    const [sc, turn, a] = keyframes(u, G.frames);
    s.scale.set(base * sc);
    s.rotation = turn * D2R;
    s.alpha = a;
  };
  return c;
}

/** A prize rig drawn small and alive (old rigHTML), centred on its origin. */
export class RigIcon extends Container {
  private n = new Container();
  private g = new Container();
  private p = new Painter(this.n, this.g);
  constructor(private rig: Rig, private size: number) {
    super({ label: "rigIcon" });
    this.addChild(this.n, this.g);
  }
  tick(t: number): void {
    const P = this.p;
    P.begin();
    P.save();
    P.scale(this.size / K.rig.box);
    drawRig(P, this.rig, K.rig.rest, 1, t);
    P.restore();
    P.end();
  }
}

export interface SmallButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the label (sticker) */
  word: Sticker;
}
/** The body of a button, one shape in the game (owner 2026-12-16): a glass pill (green, gold, or violet for `cap`) in the
 *  thin gold rim of the big button; the rim's outer edge is the box (w, h). Origin: its top-left. */
export function pill(w: number, h: number, kind: "jelly" | "gold" | "cap"): Container {
  const R = uiLook.lampButton.rimSmall, gh = h * R.glass, e = (h - gh) / 2, rh = h * R.art, o2 = (rh - h) / 2;
  const L = uiLook.lampButton, gw = w - 2 * e;
  const glass = new Sprite(kind === "cap" ? smooth(violetGlass(), gw, gh, { end: L.glassEnd }) : smooth(kind === "gold" ? "gl_gold" : "bt_glass", gw, gh));
  glass.position.set(e, e);
  const rim = new Sprite(smooth("bt_rim", w + 2 * o2, rh));
  rim.position.set(-o2, -o2);
  const c = new Container({ label: "pill" });
  c.addChild(rim, glass);
  return c;
}
/**
 * The small button (old .sb): a jelly (green or gold) or a capsule with a sticker label and an optional picture before
 * it. `w` stays the content's width plus the padding (`tight`: the small one, for tags and plates) unless a minimum or a fixed width is given. Origin: its top-left.
 */
export function smallButton(
  value: string,
  o: { kind: "jelly" | "gold" | "cap"; size: number; style?: StickerName; h?: number; w?: number; minW?: number; icon?: { art: ArtName; w: number }; after?: { art: ArtName; w: number }; sheen?: boolean; shift?: number; tight?: boolean },
): SmallButton {
  const S = K.small, h = o.h ?? S.h;
  const style: StickerName = o.style ?? (o.kind === "cap" ? "btnViolet" : "btnGreen");
  const word = text(value, style, o.size);
  const icon = o.icon ? pic(o.icon.art, o.icon.w) : null;
  const after = o.after ? pic(o.after.art, o.after.w) : null;
  const parts = [icon, value ? word : null, after].filter(Boolean).length;
  const content = (icon ? o.icon!.w : 0) + word.textWidth + (after ? o.after!.w : 0) + S.gap * (parts - 1);
  const w = o.w ?? Math.max(o.minW ?? 0, content + (o.tight ? S.padTight : S.pad) * 2);
  const c = new Container({ label: "smallButton" }) as SmallButton;
  c.addChild(pill(w, h, o.kind));
  let x = (w - content) / 2 - (o.shift ?? 0);
  const put = (n: Container, nw: number): void => {
    n.position.set(x + nw / 2, h / 2);
    c.addChild(n);
    x += nw + S.gap;
  };
  if (icon) put(icon, o.icon!.w);
  if (value) put(word, word.textWidth);
  if (after) put(after, o.after!.w);
  if (o.sheen !== false) {
    const sh = new Sheen(w, h, S.sheen.period, Math.random() * S.sheen.delay, S.sheen.alpha);
    c.addChild(sh);
    (c as unknown as { sheen: Sheen }).sheen = sh;
  }
  Object.assign(c, { w, h, word });
  return c;
}
/** Advances the sheen of a small button. */
export function tickSmall(b: SmallButton, now: number): void {
  (b as unknown as { sheen?: Sheen }).sheen?.tick(now);
}

/** The lamp button with the old label (btnGreen, or btnViolet on the violet one) at its own size. Origin: its centre. */
export function lamp(value: string, w: number, o: { size: number; fit: number; short?: string; violet?: boolean; onTap?: () => void }): LampButton {
  const b = new LampButton(value, w, { violet: o.violet, onTap: o.onTap });
  const old = b.word;
  const word = new Sticker({ text: value, style: o.violet ? "btnViolet" : "btnGreen", tone: tone(o.size), fit: w * o.fit, short: o.short, dressed: true, letters: true, hot: true });
  word.position.copyFrom(old.position);
  const i = b.getChildIndex(old);
  b.removeChild(old);
  old.destroy();
  b.addChildAt(word, i);
  b.word = word;
  return b;
}

/** The tag on a pay button's lower edge: a dark capsule with the price (a star before it) or a percent in gold letters. */
export class PriceTag extends Container {
  readonly h: number = K.tag.h;
  private frame: Frame = capsule(K.tag.h, K.tag.h);
  private num: Sticker;
  private star: Sprite | null;
  constructor(value: string, star = false) {
    super({ label: "priceTag" });
    this.num = text(value, "gold", K.tag.size);
    this.star = star ? pic("rb_star", K.tag.star) : null;
    this.addChild(this.frame, ...(this.star ? [this.star] : []), this.num);
    this.set(value);
  }
  /** a new value: the tag grows or shrinks around its middle */
  set(value: string): void {
    const T = K.tag;
    this.num.text = value;
    const w = T.pad * 2 + (this.star ? T.star + T.gap : 0) + this.num.textWidth;
    this.frame.resize(w, T.h);
    this.frame.position.set(-w / 2, -T.h / 2);
    let x = -w / 2 + T.pad;
    if (this.star) {
      this.star.position.set(x + T.star / 2, 0);
      x += T.star + T.gap;
    }
    this.num.position.set(x + this.num.textWidth / 2, 0);
  }
}

/** A lamp button with a tag on its lower edge: the word is the verb («ОПЛАТИТЬ»), the price or percent is the tag, so
 *  the word keeps its full size. */
export interface TaggedLamp extends LampButton {
  readonly tag: PriceTag;
}
export function taggedLamp(value: string, w: number, o: { size: number; fit: number; short?: string; tag: string; star?: boolean; onTap?: () => void }): TaggedLamp {
  const b = lamp(value, w, o) as TaggedLamp;
  const tag = new PriceTag(o.tag, o.star);
  tag.position.set(0, b.h / 2 + K.tag.dy);
  b.addChild(tag);
  Object.defineProperty(b, "tag", { value: tag });
  return b;
}

/** The progress bar (old .bar in the almost rows): a dark capsule and a gold jelly that grows to `p` after a moment. */
export class Bar extends Container {
  private fill;
  private v = { p: 0 };
  constructor(private w: number) {
    super({ label: "bar" });
    const B = K.bar;
    this.addChild(capsule(w, B.h));
    this.fill = jelly(B.fillGrow, B.fillH, "gold");
    this.fill.position.set(B.fillInset, B.fillInset);
    this.addChild(this.fill);
    this.set(0);
  }
  private set(p: number): void {
    const B = K.bar;
    this.fill.resize(Math.max(B.fillGrow, (this.w - B.edge + B.fillGrow) * p), B.fillH);
  }
  /** grows to p (0..1) after the old half-second */
  grow(p: number): gsap.core.Tween {
    return gsap.to(this.v, { p, duration: K.bar.duration, delay: K.bar.at, ease: ease.outStrong, onUpdate: () => this.set(this.v.p) });
  }
}

/** A centred line made of words, some of them set apart (`hot`), wrapped to `w`; returns its height. */
export function richLine(segments: readonly (readonly [string, boolean])[], w: number, size: number, plain: ColorName, bold: ColorName): { node: Container; h: number } {
  const node = new Container({ label: "rich" });
  const words: Label[] = [];
  for (const [part, hot] of segments)
    for (const wd of part.split(/ +/).filter(Boolean)) words.push(label(wd, "caption", hot ? bold : plain, { size, shadow: "ink5", align: "left" }));
  const sp = size * K.text.word.space;
  const lines: Label[][] = [[]];
  let used = 0;
  for (const l of words) {
    const ww = l.textWidth;
    if (used > 0 && used + sp + ww > w) {
      lines.push([]);
      used = 0;
    }
    lines[lines.length - 1].push(l);
    used += (used > 0 ? sp : 0) + ww;
  }
  const lh = words[0]?.height ?? 0;
  lines.forEach((ln, i) => {
    const total = ln.reduce((a, l, j) => a + l.textWidth + (j ? sp : 0), 0);
    let x = (w - total) / 2;
    for (const l of ln) {
      l.position.set(x, lh * i + lh / 2);
      node.addChild(l);
      x += l.textWidth + sp;
    }
  });
  return { node, h: lh * lines.length };
}

/** The round tick of a chosen pack (old .ok / .tick). */
export const check = (w: number): Sprite => pic("ui_check", w);

/** A picture `h` px high (width keeps its proportions), centred. */
export function picH(name: ArtName, h: number): Sprite {
  const s = pic(name, 1);
  s.scale.set(h / s.texture.height);
  return s;
}

// the ray picture is square: its corners fade out once (old: a radial mask, solid to the first stop, clear at the second)
const rayCache = new Map<string, Texture>();
export function roundRays(name: ArtName): Texture {
  let t = rayCache.get(name);
  if (t) return t;
  const S = K.rays.tex, R = K.rays;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  blit(c, name, 0, 0, S, S);
  c.globalCompositeOperation = "destination-in";
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba("black", 1));
  g.addColorStop(R.solid, rgba("black", 1));
  g.addColorStop(R.clear, rgba("black", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  t = new Texture({ source: new CanvasSource({ resource: cv }) });
  rayCache.set(name, t);
  return t;
}

/** The «КРИПТОЙ» capsule under the pay button of the shop and of the top-up (no sum on it: the Mini App shows stars
 * only). Origin: its centre. */
export function cryptoCap(onTap: () => void): Container {
  const C = K.shop.crypto, cap = new Container({ label: "payCrypto" });
  const word = text(t("sheets.cryptoCap"), "btnViolet", C.size, { fit: C.fit });
  word.position.set(C.w / 2, C.h / 2);
  cap.addChild(pill(C.w, C.h, "cap"), word);
  cap.pivot.set(C.w / 2, C.h / 2);
  pressable(cap, onTap, { scale: C.press, hit: { x: 0, y: 0, w: C.w, h: C.h } });
  return cap;
}
