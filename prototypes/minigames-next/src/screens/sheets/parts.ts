// Parts the sheets share (old funnel kit.js small() / bar() / put() / rigHTML(), the lamp button, the star mark, the glint).
import gsap from "gsap";
import { Container, Sprite, Texture, type TextureSource } from "pixi.js";
import type { ArtName } from "../../design/art";
import type { Rig } from "../../design/catalog";
import { sheetsLook } from "../../design/parts/sheets";
import { typeSet } from "../../design/type-set";
import { ease, rgba, touch } from "../../design/tokens";
import { drawRig } from "../../games/wheel/rigs";
import { D2R } from "../../fx/curves";
import { capsule, jelly, Stripes } from "../../ui/pixi/frames";
import { Sheen } from "../../ui/pixi/sheen";
import { sheenLook } from "../../design/parts/sheen";
import { screenHit } from "../../ui/pixi/hit";
import { label, narrowest, pic, pressable, type Label } from "../../ui/pixi/kit";
import { LampButton, violetGlass } from "../../ui/pixi/lampButton";
import { smooth } from "../../ui/pixi/smooth";
import { Price } from "../../ui/pixi/starLine";
import { uiLook } from "../../design/parts/ui";
import { blit, Painter, pixelsOf } from "../../ui/pixi/painter";
import { measure, Sticker } from "../../ui/pixi/sticker";
import { canvasSource } from "../../ui/pixi/canvasSource";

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

/** `keyframes` for a frame's own code: the values go into `out` (kept by the caller), nothing is made. */
export function keyframesInto(out: number[], u: number, frames: readonly (readonly number[])[]): void {
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (u <= b[0]) {
      const k = b[0] === a[0] ? 1 : (u - a[0]) / (b[0] - a[0]);
      for (let j = 1; j < b.length; j++) out[j - 1] = a[j] + (b[j] - a[j]) * k;
      return;
    }
  }
  const last = frames[frames.length - 1];
  for (let j = 1; j < last.length; j++) out[j - 1] = last[j];
}

/** A line of plain text of a sheet, wrapped to `w`; origin: middle of the first line's block. */
export function note(value: string, w: number): Label {
  return label(value, "text", { align: "center", wrap: w });
}

/** A node that moves by the clock. */
export interface Live extends Container {
  tick(t: number): void;
}

/** a glint's size, turn and light at a moment (written every frame, never made anew) */
const GLINT = [1, 0, 0];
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
    keyframesInto(GLINT, u, G.frames);
    s.scale.set(base * GLINT[0]);
    s.rotation = GLINT[1] * D2R;
    s.alpha = GLINT[2];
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
/** The body of a button, one shape in the game (owner 2026-12-16): a glass pill (green, gold, pink, or violet for `cap`) in
 *  the thin gold rim of the big button; the rim's outer edge is the box (w, h). Origin: its top-left. */
export function pill(w: number, h: number, kind: "jelly" | "gold" | "pink" | "cap"): Container {
  const R = uiLook.lampButton.rimSmall, gh = h * R.glass, e = (h - gh) / 2, rh = h * R.art, o2 = (rh - h) / 2;
  const L = uiLook.lampButton, gw = w - 2 * e;
  const glass = new Sprite(kind === "cap" ? smooth(violetGlass(), gw, gh, { end: L.glassEnd }) : smooth(kind === "gold" ? "gl_gold" : kind === "pink" ? "gl_pink" : "bt_glass", gw, gh));
  glass.position.set(e, e);
  const rim = new Sprite(smooth("bt_rim", w + 2 * o2, rh));
  rim.position.set(-o2, -o2);
  const c = new Container({ label: "pill" });
  c.addChild(rim, glass);
  return c;
}
export type SmallOpts = { kind: "jelly" | "gold" | "pink" | "cap"; role?: "btnS" | "num" | "numS"; shown?: number; h?: number; w?: number; minW?: number; fit?: number; icon?: { art: ArtName; w: number }; after?: { art: ArtName; w: number }; sheen?: boolean; tight?: boolean };
/** the parts of a small button laid out in a row, and the width they need, before the pill under them exists */
interface Prepared { value: string; o: SmallOpts; h: number; word: Sticker; icon: Sprite | null; after: Sprite | null; content: number; need: number }
function prepare(value: string, o: SmallOpts): Prepared {
  const S = K.small, h = o.h ?? S.h;
  const word = new Sticker({ text: value, role: o.role ?? "btnS", shown: o.shown, fit: o.fit });
  const icon = o.icon ? pic(o.icon.art, o.icon.w) : null;
  const after = o.after ? pic(o.after.art, o.after.w) : null;
  const parts = [icon, value ? word : null, after].filter(Boolean).length;
  const content = (icon ? o.icon!.w : 0) + word.textWidth + (after ? o.after!.w : 0) + S.gap * (parts - 1);
  return { value, o, h, word, icon, after, content, need: o.w ?? Math.max(o.minW ?? 0, content + (o.tight ? uiLook.tag.pad : S.pad) * 2) };
}
function assemble(p: Prepared, w: number): SmallButton {
  const { o, h, word, icon, after, content, value } = p, S = K.small;
  const c = new Container({ label: "smallButton" }) as SmallButton;
  c.addChild(pill(w, h, o.kind));
  let x = (w - content) / 2;
  const put = (n: Container, nw: number): void => {
    n.position.set(x + nw / 2, h / 2);
    c.addChild(n);
    x += nw + S.gap;
  };
  if (icon) put(icon, o.icon!.w);
  if (value) put(word, word.textWidth);
  if (after) put(after, o.after!.w);
  if (o.sheen !== false) {
    const sh = new Sheen(Math.random() * sheenLook.period).box(0, 0, w, h);
    c.addChild(sh);
    (c as unknown as { sheen: Sheen }).sheen = sh;
  }
  Object.assign(c, { w, h, word });
  return c;
}
/**
 * The small button (old .sb): a jelly (green or gold) or a capsule with a word or a number (`role`) and an optional picture before
 * or after it. `w` stays the content's width plus the padding (`tight`: a tag's) unless a minimum or a fixed width is given. Origin: its top-left.
 */
export function smallButton(value: string, o: SmallOpts): SmallButton {
  const p = prepare(value, o);
  return assemble(p, p.need);
}
/** Buttons of one width, the widest one's: every word is laid out once and every glass is drawn once, at that width. */
export function smallButtons(items: readonly (readonly [string, SmallOpts])[]): SmallButton[] {
  const ps = items.map(([v, o]) => prepare(v, o)), w = Math.max(...ps.map((p) => p.need));
  return ps.map((p) => assemble(p, w));
}
/** Advances the sheen of a small button (`t`: seconds of the clock). */
export function tickSmall(b: SmallButton, t: number): void {
  (b as unknown as { sheen?: Sheen }).sheen?.tick(t);
}

/** The percent on a button's corner (owner 2026-12-17: «−50 на кнопке сделай интереснее красивее»): the small button's
 *  pink glass in its gold rim, the number in gold, leaning a little; it breathes, a light band passes over it and a glint
 *  twinkles on its end (`tick`). Origin: its middle. */
export class PriceTag extends Container {
  readonly h: number;
  readonly w: number;
  private body = new Container();
  private sheen: Sheen;
  private glint: Live;
  constructor(value: string) {
    super({ label: "priceTag" });
    const T = K.tag.corner;
    this.h = T.h;
    const num = new Sticker({ text: value, role: "numS" });
    this.w = T.pad * 2 + num.textWidth;
    const frame = pill(this.w, this.h, "pink");
    this.sheen = new Sheen(Math.random() * sheenLook.period).box(-this.w / 2, -this.h / 2, this.w, this.h);
    frame.position.set(-this.w / 2, -this.h / 2);
    this.glint = glintMark(T.glint.size, T.glint.lag);
    this.glint.position.set(this.w / 2 - T.glint.in, -this.h / 2 + T.glint.in);
    this.body.addChild(frame, num, this.sheen, this.glint);
    this.body.rotation = T.turn * D2R;
    this.addChild(this.body);
  }
  tick(t: number): void {
    const P = K.tag.corner.pulse;
    this.body.scale.set(P.base + P.amp * (0.5 - 0.5 * Math.cos((t / P.period) * Math.PI * 2)));
    this.sheen.tick(t);
    this.glint.tick(t);
  }
}

/** A lamp button with the percent on its top right corner (owner 2026-12-17: «скидку −50 перенеси на кнопку»): the tag's
 *  middle on the gold frame's top edge, its right end over the glass's end, so the word keeps its full size and the stars at
 *  the ends stay free. `above`: how far the tag rises over the button's box. */
export interface TaggedLamp extends LampButton {
  readonly tag: PriceTag;
  readonly above: number;
}
export function taggedLamp(value: string, w: number, o: { short?: string; tag: string; onTap?: () => void }): TaggedLamp {
  const b = new LampButton(value, w, { short: o.short, onTap: o.onTap }) as TaggedLamp;
  const tag = new PriceTag(o.tag), F = uiLook.lampButton.frame, fh = b.h * F.h;
  tag.position.set(b.w / 2 - fh * F.glassX - tag.w / 2, -fh / 2);
  b.addChild(tag);
  Object.defineProperties(b, { tag: { value: tag }, above: { value: Math.max(0, tag.h / 2 - (b.h - fh) / 2) } });
  return b;
}

/** The progress bar (old .bar in the almost rows): a dark capsule and a gold jelly that grows to `p` after a moment, the
 *  game's running stripes over it (frames.ts Stripes, as on the home cards); `tick` runs them. */
export class Bar extends Container {
  private fill;
  private flow = new Stripes("gold", K.bar.fillH);
  private v = { p: 0 };
  constructor(private w: number) {
    super({ label: "bar" });
    const B = K.bar;
    this.addChild(capsule(w, B.h));
    this.fill = jelly(B.fillGrow, B.fillH, "gold");
    this.fill.position.set(B.fillInset, B.fillInset);
    this.addChild(this.fill, this.flow);
    this.set(0);
  }
  private set(p: number): void {
    // (a full one ends at the frame's inner edge)
    const B = K.bar, w = Math.min(this.w - 2 * B.fillInset, Math.max(B.fillGrow, (this.w - B.edge + B.fillGrow) * p));
    this.fill.resize(w, B.fillH);
    this.flow.fit(B.fillInset, B.fillInset, w, B.fillH);
  }
  tick(t: number): void {
    this.flow.tick(t);
  }
  /** stands at p (0..1) at once (a slider's track follows the finger) */
  jump(p: number): void {
    gsap.killTweensOf(this.v);
    this.v.p = p;
    this.set(p);
  }
  /** filled up to the point `x` of the bar, at once (a slider's track ends under its thumb) */
  fillTo(x: number): void {
    const B = K.bar, w = Math.min(this.w - 2 * B.fillInset, Math.max(B.fillGrow, x - B.fillInset));
    gsap.killTweensOf(this.v);
    this.fill.resize(w, B.fillH);
    this.flow.fit(B.fillInset, B.fillInset, w, B.fillH);
  }
  /** grows to p (0..1) after the old half-second */
  grow(p: number): gsap.core.Tween {
    return gsap.to(this.v, { p, duration: K.bar.duration, delay: K.bar.at, ease: ease.outStrong, onUpdate: () => this.set(this.v.p) });
  }
  /** the growth ends with the bar (a tween that writes to a destroyed bar throws on every frame) */
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    gsap.killTweensOf(this.v);
    super.destroy(options);
  }
}

/** A centred line made of words, some of them set apart (`hot`), wrapped to `w`; returns its height. */
export function richLine(segments: readonly (readonly [string, boolean])[], w: number): { node: Container; h: number } {
  const node = new Container({ label: "rich" });
  const words: Label[] = [];
  for (const [part, hot] of segments)
    for (const wd of part.split(/ +/).filter(Boolean)) words.push(label(wd, hot ? "hot" : "text"));
  const sp = typeSet.text.size * K.text.word.space;
  const split = (max: number): Label[][] => {
    const out: Label[][] = [[]];
    let used = 0;
    for (const l of words) {
      const ww = l.textWidth;
      if (used > 0 && used + sp + ww > max) {
        out.push([]);
        used = 0;
      }
      out[out.length - 1].push(l);
      used += (used > 0 ? sp : 0) + ww;
    }
    return out;
  };
  // lines of about one length, as every centred text (kit.ts Label)
  const count = split(w).length, lines = split(count > 1 ? narrowest(w, (x) => split(x).length === count) : w);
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

// the ray picture is square: its corners fade out once (old: a radial mask, solid to the first stop, clear at the second)
const rayCache = new Map<string, Texture>();
export function roundRays(name: ArtName): Texture {
  let t = rayCache.get(name);
  if (t) return t;
  // never finer than the picture itself (Low and Lite load it at 1x): the pixels over that were only memory
  const S = Math.min(K.rays.tex, pixelsOf(name)), R = K.rays;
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
  t = new Texture({ source: canvasSource(cv) });
  rayCache.set(name, t);
  return t;
}
/** The light behind the sheets' hero, once it is made: a scene keeps it off the graphics card while something else covers the screen */
export function heroLight(): TextureSource[] {
  const t = rayCache.get("winrays");
  return t ? [t.source] : [];
}

/** One row of the pay window: a glass pill with the method's picture and its word (left-aligned, so the two rows read as a
 * column). Origin: its centre. */
export interface PayRow extends Container { word: Sticker }
/** What the row's way takes, at its end: dollars as they are read, or a number with the star. */
export interface RowSum { text: string; star?: boolean }
/** `size`: draw the word no bigger than this (the other row's word had to shrink: both words of the window stand at one size); `tight`: the
 *  narrow row */
export interface RowOpts { sum?: RowSum; size?: number; tight?: boolean }
export function payRow(art: ArtName, word: string, w: number, onTap: () => void, { sum, size, tight }: RowOpts = {}): PayRow {
  const R = tight ? { ...K.payChoice.row, ...K.payChoice.tight } : K.payChoice.row, row = new Container({ label: "payRow" }) as PayRow;
  const price = !sum ? null : sum.star ? new Price(sum.text, R.sum) : new Sticker({ text: sum.text, role: R.sum });
  const room = w - 2 * R.pad - R.icon - R.wordGap - R.slack - (price ? price.textWidth + R.sumGap : 0);
  const label = new Sticker({ text: word, role: "btn", fit: size ? Math.min(room, measure(word, "btn", size) + R.eps) : room, anchor: 0 });
  row.word = label;
  const icon = pic(art, R.icon);
  icon.position.set(R.pad + R.icon / 2, R.h / 2);
  label.position.set(R.pad + R.icon + R.wordGap, R.h / 2);
  row.addChild(pill(w, R.h, "cap"), icon, label);
  if (price) {
    // the word is at its smallest and still too long (a phone 320 wide): the sum gives it the last pixels
    const k = 1 - label.over / price.textWidth;
    price.scale.set(k);
    price.position.set(w - R.pad - (price.textWidth * k) / 2, R.h / 2);
    row.addChild(price);
  }
  row.pivot.set(w / 2, R.h / 2);
  pressable(row, onTap, { scale: R.press, hit: { x: 0, y: 0, w, h: R.h } });
  screenHit(row, { x: 0, y: 0, w, h: R.h }, { y: touch.gap / 2 });
  return row;
}
