// What the editor asks the owner, on the game's own sheets (screens/sheets/base.ts): a number (our keys, no phone keyboard),
// «are you sure», and a name (the phone's keyboard, in a field that stands exactly over the value's box).
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { sheetsLook } from "../../design/parts/sheets";
import { plate } from "../../ui/pixi/frames";
import { label, pressable } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { ui } from "../../ui/dom/sheet";
import { Sheet } from "../sheets/base";
import { note, smallButton, type SmallButton } from "../sheets/parts";
import { glyph, tk } from "./kit";

const E = editorLook.px, B = sheetsLook.layout.border;
/** as the owner writes a fraction */
const COMMA = ",";

/** a small button that is pressed about its middle, at (x, y) of its top-left */
function key(b: SmallButton, x: number, y: number, onTap: () => void): SmallButton {
  b.pivot.set(b.w / 2, b.h / 2);
  b.position.set(x + b.w / 2, y + b.h / 2);
  pressable(b, onTap, { hit: { x: 0, y: 0, w: b.w, h: b.h } });
  return b;
}

/** What is told under the value while it is typed: a line at once and, in its own time, a longer word (`warn`: in yellow). `ask` is
 *  called for every new value (null: nothing is typed) and may say more than once. */
export interface Live { ask(n: number | null, say: (line: string, word: string, warn?: boolean) => void): void }

/** Asks for a number from `min` to `max`, whole or (`digits`) with up to so many figures after the comma; null: the owner closed the sheet. */
export async function askNumber(o: { title: string; value: number; min: number; max: number; digits?: number; live?: Live }): Promise<number | null> {
  const P = E.keys, s = await Sheet.open({ title: o.title, tone: "epic" });
  const cx = s.bw / 2, cw = s.inner, rows: Container[] = [], digits = o.digits ?? 0;
  let text = String(o.value).replace(".", COMMA), fresh = true, out: number | null = null, over = false;
  let y = s.top;

  const show = new Container({ label: "value" });
  const box = plate(P.show.w, P.show.h, P.show.plate);
  box.anchor.set(0.5);
  const word = new Sticker({ text, role: "big", fit: P.show.w - 2 * E.value.pad });
  show.addChild(box, word);
  show.position.set(cx, y + P.show.h / 2);
  y += P.show.h + E.gap;
  const value = (): number | null => (text ? Number(text.replace(COMMA, ".")) : null);
  // the range, or in its place what is told while the value is typed
  const tell = o.live && liveLines(cx, cw, y), range = note(tk("editor.range", { min: o.min, max: o.max }), cw), under = tell?.root ?? range;
  range.position.set(cx, y + P.noteH / 2);
  y += (tell ? P.liveH : P.noteH) + E.group;
  s.content.addChild(show, under);
  rows.push(show, under);

  const kw = (cw - 2 * E.gap) / 3;
  const grid = new Container({ label: "keys" });
  const ok = smallButton(tk("editor.done"), { kind: "gold", w: cw, h: P.keyH, sheen: false });
  s.errorSlot(y, [grid, ok]);
  const listen = (): void => o.live?.ask(value(), (line, more, warn) => void (!over && tell?.say(line, more, !!warn)));
  const paint = (): void => {
    word.text = text || " ";
    listen();
  };
  const digit = (d: string): void => {
    s.showError(null);
    const at = text.indexOf(COMMA), room = at < 0 ? text.length < String(o.max).length : text.length - at <= digits;
    text = fresh || text === "0" ? d : room ? text + d : text;
    fresh = false;
    paint();
  };
  const comma = (): void => {
    s.showError(null);
    text = fresh || !text ? `0${COMMA}` : text.includes(COMMA) ? text : text + COMMA;
    fresh = false;
    paint();
  };
  const erase = (): void => {
    s.showError(null);
    text = fresh ? "" : text.slice(0, -1);
    fresh = false;
    paint();
  };
  const done = (): void => {
    const n = value();
    if (n === null) return s.showError(tk("editor.enter"));
    if (n < o.min || n > o.max) return s.showError(tk("editor.range", { min: o.min, max: o.max }));
    out = n;
    s.close();
  };
  const cell = (i: number): [number, number] => [B + (i % 3) * (kw + E.gap), y + Math.floor(i / 3) * (P.keyH + E.gap)];
  const cap = (value: string): SmallButton => smallButton(value, { kind: "cap", role: "num", w: kw, h: P.keyH, sheen: false });
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ...(digits ? [COMMA] : [])].forEach((d, i) => {
    const b = key(cap(d), ...cell(i), d === COMMA ? comma : d ? () => digit(d) : erase);
    if (!d) {
      const sign = glyph("erase");
      sign.position.set(kw / 2, P.keyH / 2);
      b.addChild(sign);
    }
    grid.addChild(b);
  });
  y += 4 * P.keyH + 3 * E.gap + E.group;
  key(ok, B, y, done);
  y += P.keyH + P.bottom;
  s.content.addChild(grid, ok);
  rows.push(grid, ok);

  // a keyboard, where there is one, types into the same value
  const onKey = (e: KeyboardEvent): void => {
    if (/^\d$/.test(e.key)) digit(e.key);
    else if (digits && /^[.,]$/.test(e.key)) comma();
    else if (e.key === "Backspace") erase();
    else if (e.key === "Enter") done();
  };
  document.addEventListener("keydown", onKey);
  s.present(y + B, rows);
  listen();
  await s.done;
  over = true;
  document.removeEventListener("keydown", onKey);
  return out;
}

/** The place of what is told while the value is typed: a line, and under it a word of up to a few lines, `keys.liveH` in all. */
function liveLines(cx: number, w: number, top: number): { root: Container; say(line: string, word: string, warn: boolean): void } {
  const P = E.keys, root = new Container({ label: "live" });
  const line = label("", "row", { align: "center" }), calm = note("", w), warned = label("", "hot", { align: "center", wrap: w });
  line.position.set(cx, top + P.liveLineY);
  root.addChild(line, calm, warned);
  return {
    root,
    say(text, word, warn) {
      line.text = text;
      const on = warn ? warned : calm;
      (warn ? calm : warned).text = "";
      on.text = word;
      on.position.set(cx, top + P.liveWordY + on.height / 2);
    },
  };
}

/** «Are you sure»: true when the owner chose `yes`. */
export async function askSure(o: { title: string; text: string; no: string; yes: string }): Promise<boolean> {
  const A = E.ask, s = await Sheet.open({ title: o.title, tone: "epic" });
  const cx = s.bw / 2, cw = s.inner;
  let y = s.top, sure = false;
  const line = note(o.text, cw);
  line.position.set(cx, y + line.height / 2);
  y += line.height + E.group;
  const bw = (cw - E.gap) / 2;
  const no = key(smallButton(o.no, { kind: "cap", w: bw, h: A.btnH, fit: bw - 2 * E.gap, sheen: false }), B, y, () => s.close());
  const yes = key(smallButton(o.yes, { kind: "gold", w: bw, h: A.btnH, fit: bw - 2 * E.gap, sheen: false }), B + bw + E.gap, y, () => {
    sure = true;
    s.close();
  });
  y += A.btnH + A.bottom;
  s.content.addChild(line, no, yes);
  s.present(y + B, [line, no, yes]);
  await s.done;
  return sure;
}

/** A name typed with the phone's keyboard, in a field over `box` (screen px); null: nothing changed. Leaving the field or
 *  Enter takes the name, Escape drops it. */
export function askText(box: { x: number; y: number; width: number; height: number }, value: string, max: number): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "text";
    input.value = value;
    input.maxLength = max;
    input.enterKeyHint = "done";
    input.autocomplete = "off";
    // 16 px letters: a smaller field makes iOS zoom the page in
    input.style.cssText =
      `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;box-sizing:border-box;margin:0;` +
      `padding:0 var(--sp-2);border:${E.entry.rim}px solid var(--c-gold5);border-radius:var(--r-sm);outline:none;` +
      "background:var(--c-ink6);color:var(--c-white);text-align:center;z-index:var(--z-modal);" +
      "font:var(--fw-body) var(--fs-body)/1 var(--ff-body)";
    let over = false;
    const end = (keep: boolean): void => {
      if (over) return;
      over = true;
      removeEventListener("pointerdown", outside, true);
      const next = input.value.trim();
      input.remove();
      resolve(keep && next !== value ? next : null);
    };
    const outside = (e: Event): void => void (e.target !== input && end(true));
    input.addEventListener("blur", () => end(true));
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") end(true);
      else if (e.key === "Escape") end(false);
    });
    ui().append(input);
    input.focus();
    input.select();
    addEventListener("pointerdown", outside, true);
  });
}
