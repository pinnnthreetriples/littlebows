// The bricks of the owner's editor, in Pixi (design/parts/editor.ts `px`): a block of the page, a strip of choices, a setting's
// line (its name, the «?», the value's box), the hint that opens under it, the small signs and the refusal's plaque.
import gsap from "gsap";
import { Container, Sprite, type Texture } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, legible, rgba, time } from "../../design/tokens";
import { t as tr, type Key } from "../../services/i18n";
import { atlasPiece } from "../../ui/pixi/atlas";
import { plate } from "../../ui/pixi/frames";
import { screenHit, type HitBox, type Side } from "../../ui/pixi/hit";
import { label, pressable, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { pill, smallButton } from "../sheets/parts";

const E = editorLook.px;

/** The tap zone of a part of a line: at least `touch.min` square on the SCREEN, but never into a neighbour. Vertically it keeps to its own
 *  row (`rowH`: lines are stacked), along the line `x` is how far it may go before and after itself (the gap between two parts is shared). */
function zone(c: Container, onTap: () => void, hit: HitBox, o: { rowH?: number; x?: Side } = {}): void {
  pressable(c, onTap, { hit });
  screenHit(c, hit, { x: o.x ?? E.gap / 2, y: Math.max(0, ((o.rowH ?? E.row.h) - hit.h) / 2) });
}
/** The parts of the «?» column (the «?», a cross) have the values' boxes at their start, `gap` away, and nothing tappable at the end. */
const COLUMN_X: Side = [E.gap, Infinity];

export const tk = (k: string, v?: Record<string, string | number>): string => tr(k as Key, v);

/** A piece of the page: `h` tall, its origin is its top-left. */
export interface Block { root: Container; h: number }
/** A control at the end of a setting's line: `w` wide, its origin is its middle. */
export type Control = Container & { w: number };

/** The tweens of a part and of everything in it end before it is destroyed (a tween that writes to a destroyed part throws on every frame). */
export function stopTree(c: Container): void {
  gsap.killTweensOf(c);
  gsap.killTweensOf(c.scale);
  for (const k of c.children) stopTree(k as Container);
}
/** Takes everything out of `c` for good. What moves `c` itself goes on: a tab drawn again while it still fades in (the server
 *  answered at once) stayed unseen for good when its fade was stopped here (CI 2026-12-24). */
export function clear(c: Container): void {
  for (const k of c.removeChildren()) {
    stopTree(k as Container);
    k.destroy({ children: true });
  }
}
/** What has just opened comes from a little above, fading in. */
export function reveal(c: Container): void {
  gsap.from(c, { y: c.y + E.open.dy, alpha: 0, duration: time.medium1, ease: ease.out });
}

export type Glyph = keyof typeof E.glyph.shape;
const glyphs = new Map<Glyph, Texture>();
/** A small sign (an arrow, the «open» mark) drawn once by the canvas. Origin: its middle. */
export function glyph(kind: Glyph): Sprite {
  const G = E.glyph;
  let t = glyphs.get(kind);
  if (!t) {
    t = atlasPiece(G.size, G.size, (c) => {
      c.strokeStyle = rgba(G.color);
      c.lineWidth = G.line;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      for (const stroke of G.shape[kind]) stroke.forEach(([x, y], i) => (i ? c.lineTo(x * G.size, y * G.size) : c.moveTo(x * G.size, y * G.size)));
      c.stroke();
    });
    glyphs.set(kind, t);
  }
  const s = new Sprite(t);
  s.anchor.set(0.5);
  return s;
}

/** A plain line cut to `room` with «…». */
export function cut(text: string, role: "row" | "line" | "hot", room: number): Label {
  const l = label(text, role);
  let s = text;
  while (l.textWidth > room && s.length > 1) {
    s = s.slice(0, -1);
    l.text = s.trimEnd() + "…";
  }
  return l;
}

/** A strip of choices, `w` wide (`rowH`: the height of its row, its zone does not go past it; none: free): the chosen one stands on the violet glass, a tap on another picks it. Origin: its top-left. */
export function segments<K extends string>(w: number, h: number, items: readonly { id: K; text: string }[], value: K, onPick: (id: K) => void, rowH = Infinity): Block {
  const S = E.seg, root = new Container({ label: "segments" });
  root.addChild(plate(w, h, S.plate));
  const words = items.map((it) => label(it.text, it.id === value ? "cap" : "line", { align: "center" }));
  // of one width while every word has its room; else each as wide as its word, the spare room shared (the words squeezed last)
  const room = w - 2 * S.pad, even = room / items.length, sum = words.reduce((a, l) => a + l.textWidth, 0);
  const fits = words.every((l) => l.textWidth + 2 * S.wordPad <= even);
  const k = Math.min(1, Math.max(legible.squeeze, (room - items.length * 2 * S.wordPad) / sum));
  let x = S.pad;
  items.forEach((it, i) => {
    const on = it.id === value, c = new Container({ label: it.id });
    const sw = fits ? even : words[i].textWidth * k + (room - sum * k) / items.length;
    if (!fits) words[i].scale.x = k;
    if (on) {
      const glass = pill(sw, h - 2 * S.pad, "cap");
      glass.position.set(-sw / 2, -(h - 2 * S.pad) / 2);
      c.addChild(glass);
    }
    c.addChild(words[i]);
    c.position.set(x + sw / 2, h / 2);
    x += sw;
    if (!on) {
      const hit = { x: -sw / 2, y: -h / 2, w: sw, h };
      pressable(c, () => onPick(it.id), { hit });
      // the whole segment of the bar, at least `touch.min` high on the screen: a low bar's zone goes above and below it
      screenHit(c, hit, { x: 0, y: (rowH - h) / 2 });
    }
    root.addChild(c);
  });
  return { root, h };
}

/** The «?» of a setting: lit while its hint is open; `rowH`: the height of its row (its zone does not go past it; none: free). Origin: its middle. */
export function helpMark(on: boolean, onTap: () => void, rowH = Infinity): Container {
  const H = E.help, c = new Container({ label: "help" });
  const p = plate(H.size, H.size, on ? H.on : H.off);
  p.anchor.set(0.5);
  c.addChild(p, label("?", "hot", { align: "center" }));
  const hit = { x: -H.size / 2, y: -H.size / 2, w: H.size, h: H.size };
  pressable(c, onTap, { hit });
  // at least `touch.min` wide on the screen (the values' box stands `gap` before it), but only as high as its own row: the rows are stacked
  screenHit(c, hit, { x: COLUMN_X, y: (rowH - H.size) / 2 });
  return c;
}

/** The hint under a setting. Its text is lines of «Слово: объяснение»: the word stands apart in its own column. */
export function hintBlock(w: number, text: string): Block {
  const H = E.hint, root = new Container({ label: "hint" });
  let y = E.pad;
  for (const line of text.split("\n")) {
    const at = line.indexOf(": ");
    const head = at > 0 ? label(line.slice(0, at), "hot") : null;
    const x = E.pad + (head ? H.headW : 0);
    const body = label(at > 0 ? line.slice(at + 2) : line, "text", { wrap: w - x - E.pad });
    body.position.set(x, y + body.height / 2);
    if (head) {
      // the word stands on the first line of its text
      head.position.set(E.pad, y + head.height / 2);
      root.addChild(head);
    }
    root.addChild(body);
    y += body.height + H.lineGap;
  }
  const h = y - H.lineGap + E.pad;
  root.addChildAt(plate(w, h, H.plate), 0);
  return { root, h: h + H.bottom };
}

/** The box of a value: a number in gold (`mid`: a wider box for a long one), or (`plain`) a name in ordinary letters in the wide box. A tap changes it. */
export function valueBox(text: string, onTap: () => void, kind: "num" | "mid" | "plain" = "num", rowH?: number): Control {
  const V = E.value, plain = kind === "plain", w = plain ? V.wide : kind === "mid" ? V.mid : V.w, c = new Container({ label: "value" }) as Control;
  const p = plate(w, V.h, V.plate);
  p.anchor.set(0.5);
  const word = plain ? cut(text, "row", w - 2 * V.pad) : new Sticker({ text, role: "numS", fit: w - 2 * V.pad });
  if (plain) word.x = -(word as Label).textWidth / 2;
  c.addChild(p, word);
  c.w = w;
  zone(c, onTap, { x: -w / 2, y: -V.h / 2, w, h: V.h }, { rowH });
  return c;
}

/** A switch: green with the knob at the end when on. A tap turns it. Origin: its middle. */
export function toggle(on: boolean, onTap: () => void, rowH?: number): Control {
  const T = E.toggle, c = new Container({ label: "toggle" }) as Control;
  const track = plate(T.w, T.h, on ? T.on : T.off), knob = plate(T.knob, T.knob, on ? T.knobOn : T.knobOff);
  track.anchor.set(0.5);
  knob.anchor.set(0.5);
  knob.x = (on ? 1 : -1) * (T.w - T.h) / 2;
  c.addChild(track, knob);
  c.w = T.w;
  zone(c, onTap, { x: -T.w / 2, y: -T.h / 2, w: T.w, h: T.h }, { rowH });
  return c;
}

/** A button with a word: gold for the main action, violet for the others; `off`: pale, takes no taps; `rowH`: the height of its line (the actions' line: none). Origin: its middle. */
export function textButton(text: string, kind: "gold" | "cap", onTap: () => void, o: { h?: number; w?: number; minW?: number; off?: boolean; rowH?: number } = {}): Control {
  const b = smallButton(text, { kind, h: o.h ?? E.act.rmH, w: o.w, minW: o.minW, fit: o.w ? o.w - 2 * E.pad : undefined, sheen: false });
  b.pivot.set(b.w / 2, b.h / 2);
  if (o.off) b.alpha = E.act.offAlpha;
  else zone(b, onTap, { x: 0, y: 0, w: b.w, h: b.h }, { rowH: o.rowH ?? E.act.h });
  return b as unknown as Control;
}

/** A part whose origin is its middle, in the middle of a line `w` wide and `h` tall. */
export function centred(w: number, b: Container, h: number): Block {
  const root = new Container({ label: "centred" });
  b.position.set(w / 2, h / 2);
  root.addChild(b);
  return { root, h };
}

/** A sign that is a button (remove a sector, a step); `off`: pale, takes no taps. Origin: its middle. */
export function signButton(kind: Glyph, onTap: () => void, off = false, rowH?: number): Container {
  const c = new Container({ label: kind }), H = E.help.size;
  c.addChild(glyph(kind));
  if (off) c.alpha = E.act.offAlpha;
  else zone(c, onTap, { x: -H / 2, y: -H / 2, w: H, h: H }, { rowH, x: COLUMN_X });
  return c;
}

/** A box with a sign (a prize goes up or down; `w`: as wide as a value's box, to add one more); `off`: pale, takes no taps. Origin: its middle. */
export function roundButton(kind: Glyph, onTap: () => void, off = false, w: number = E.act.size, o: { rowH?: number; x?: Side } = {}): Container {
  const A = E.act, c = new Container({ label: kind });
  const p = plate(w, A.size, E.value.plate);
  p.anchor.set(0.5);
  c.addChild(p, glyph(kind));
  if (off) c.alpha = A.offAlpha;
  else zone(c, onTap, { x: -w / 2, y: -A.size / 2, w, h: A.size }, o);
  return c;
}

/** The three lines every setting keeps (from the row's end): the «?» column, the value's box before it, the note before the box. */
export const lines = (w: number): { help: number; boxEnd: number } => ({ help: w - E.help.size / 2, boxEnd: w - E.help.size - E.gap });

/** One setting: its name at the start; at the end of the line a note (a chance), the value's box and the «?», each on its own line of the page. */
export function settingRow(w: number, o: { title: string; help: { on: boolean; tap: () => void }; note?: string; control: Control }): Block {
  const R = E.row, root = new Container({ label: "setting" }), X = lines(w);
  const n = o.note ? label(o.note, "hot", { align: "right" }) : null;
  // the name's room: up to the note (or the box), `gap` before it; a longer name goes onto two lines
  const room = X.boxEnd - o.control.w - E.gap - (n ? n.textWidth + E.gap : 0);
  let name = label(o.title, "row");
  if (name.textWidth > room) {
    name.destroy();
    name = label(o.title, "row", { wrap: room });
    // lines of about one length: the narrowest column that keeps their number
    for (let cw = room - E.gap; cw > room / 2; cw -= E.gap) {
      const even = label(o.title, "row", { wrap: cw });
      if (even.height > name.height) {
        even.destroy();
        break;
      }
      name.destroy();
      name = even;
    }
  }
  const h = Math.max(R.h, name.height + E.gap);
  name.y = h / 2;
  const q = helpMark(o.help.on, o.help.tap, h);
  q.position.set(X.help, h / 2);
  o.control.position.set(X.boxEnd - o.control.w / 2, h / 2);
  root.addChild(name, o.control, q);
  if (n) {
    n.position.set(X.boxEnd - o.control.w - E.gap, h / 2);
    root.addChild(n);
  }
  return { root, h };
}

/** The server's refusal, on the sheets' red plaque, `w` wide. */
export function errorBlock(w: number, text: string): Block {
  const S = sheetsLook.err, root = new Container({ label: "error" });
  const line = label(text, "row", { align: "center", wrap: w - E.pad * 2 });
  const h = line.height + E.err.padY * 2;
  line.position.set(w / 2, h / 2);
  root.addChild(plate(w, h, { r: S.radius, fill: S.fill, alpha: S.fillAlpha, rim: S.rim, rimAlpha: S.rimAlpha, rimW: S.rimW }), line);
  return { root, h };
}

/** The name of a group of settings, on the names' line; its «?» stands in the «?» column. */
export function titleBlock(w: number, text: string, help?: { on: boolean; tap: () => void }): Block {
  const root = new Container({ label: "title" }), X = lines(w - 2 * E.pad);
  const s = new Sticker({ text, role: "head", anchor: 0, fit: X.boxEnd });
  s.position.set(E.pad, E.title.h / 2);
  root.addChild(s);
  if (help) {
    // the name's line has only `gap` before the next block: its zone takes half of it on each side
    const q = helpMark(help.on, help.tap, E.title.h + E.gap);
    q.position.set(E.pad + X.help, E.title.h / 2);
    root.addChild(q);
  }
  return { root, h: E.title.h };
}

/** A line «what: how much»: the name at the start, the value at the end of the line (`warn`: in yellow). */
export function infoRow(w: number, what: string, much: string, warn = false): Block {
  const root = new Container({ label: "info" }), h = E.info.h;
  const l = label(what, "text"), v = label(much, warn ? "hot" : "row", { align: "right" });
  l.y = v.y = h / 2;
  v.x = w;
  root.addChild(l, v);
  return { root, h };
}

/** A paragraph from the names' line, wrapped to `w` (`warn`: in yellow). */
export function noteBlock(w: number, text: string, warn = false): Block {
  const root = new Container({ label: "note" });
  const l = label(text, warn ? "hot" : "text", { wrap: w });
  l.y = E.info.pad + l.height / 2;
  root.addChild(l);
  return { root, h: l.height + 2 * E.info.pad };
}
