// The editor's components (their look is in ui/dom/editorStyles.ts): the number field with steppers, the segmented choice, the tabs,
// the round icon button, the value chip and the thin meter. A builder makes the element and its behaviour; the look is only the CSS.
import { haptic } from "../../core/telegram";
import { editorLook } from "../../design/parts/editor";
import { el, tk } from "../../ui/dom/parts";

const F = editorLook.field;
const svg = (path: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const ICONS = {
  inc: "M12 5v14M5 12h14",
  dec: "M5 12h14",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  rm: "M6 6l12 12M18 6L6 18",
  edit: "M5 19l1-4L15 6l3 3-9 9z",
} as const;
export type IconKind = keyof typeof ICONS;

/** A round icon button: kind inc dec up down rm; opts { gold, label }. */
export function iconBtn(kind: IconKind, o: { gold?: boolean; label?: string } = {}): HTMLButtonElement {
  const b = el("button", `dm-icon${o.gold ? " gold" : ""}`);
  b.type = "button";
  b.setAttribute("aria-label", o.label ?? "");
  b.innerHTML = svg(ICONS[kind]);
  b.addEventListener("pointerdown", () => haptic("press"));
  return b;
}

/** The back button: an empty tap place; the game's one back arrow (ui/pixi/back.ts) is drawn under it on the canvas
 *  (ui/dom/pageHead.ts), so the editor goes back with the same arrow as every other screen. */
export function backBtn(label: string): HTMLButtonElement {
  const b = el("button", "dm-back");
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.addEventListener("pointerdown", () => haptic("press"));
  return b;
}

/** Reads what a field holds: { n } for a whole number, { n: null, text } when empty or not a whole number. */
function parse(raw: string): { n: number | null; text?: string } {
  const s = raw.trim();
  return /^\d+$/.test(s) ? { n: Number(s) } : { n: null, text: s === "" ? tk("editor.enter") : tk("editor.whole") };
}

export interface NumberFieldOptions {
  label: string;
  hint?: string;
  min?: number;
  max?: number;
  value?: number | null;
  placeholder?: string;
  aria?: string;
  /** every keystroke and step: the number (null when the field is empty or wrong) and the reason */
  onInput?: (n: number | null, err: string) => void;
  /** the value is settled (the field loses focus, Enter, or a step a moment after the last tap) and is valid */
  onCommit?: (n: number) => void;
}
export interface NumberField {
  el: HTMLElement;
  input: HTMLInputElement;
  get(): number | null;
  set(v: number | null): void;
  /** shows a refusal from outside under the field (the field turns red until it is edited) */
  fail(text: string): void;
  setHint(t: string): void;
  /** what the field holds is not yet set or committed (a step waiting for the finger to rest, a number being typed) */
  dirty(): boolean;
}

export function numberField(o: NumberFieldOptions): NumberField {
  const min = o.min ?? 0;
  const max = o.max ?? 100;
  const root = el("div", "ed-fld");
  const cap = el("span", "ed-fl");
  const label = el("span", "", o.label);
  const hint = el("span", "h", o.hint ?? "");
  cap.append(label, hint);
  const box = el("span", "ed-box");
  const dec = iconBtn("dec", { label: tk("editor.less") });
  const inc = iconBtn("inc", { label: tk("editor.more") });
  dec.className = inc.className = "ed-fb";
  const input = el("input", "ed-in dm-num");
  input.type = "number";
  input.inputMode = "numeric";
  input.enterKeyHint = "done";
  input.min = String(min);
  input.max = String(max);
  input.step = "1";
  input.placeholder = o.placeholder ?? "0";
  input.setAttribute("aria-label", o.aria ?? o.label);
  box.append(dec, input, inc);
  const note = el("p", "ed-fe");
  note.setAttribute("role", "alert");
  note.hidden = true;
  root.append(cap, box, note);

  const verdict = (): { n: number | null; err: string } => {
    const p = parse(input.value);
    if (p.n === null) return { n: null, err: p.text ?? "" };
    return p.n < min || p.n > max ? { n: null, err: tk("editor.range", { min, max }) } : { n: p.n, err: "" };
  };
  const show = (err: string): void => {
    root.classList.toggle("err", !!err);
    note.hidden = !err;
    note.textContent = err;
  };
  const edit = (): { n: number | null; err: string } => {
    const v = verdict();
    root.classList.toggle("filled", input.value !== "");
    // an empty field is not scolded while it is being typed into; it is when the value is committed
    show(input.value === "" && document.activeElement === input ? "" : v.err);
    o.onInput?.(v.n, v.err);
    return v;
  };
  // the last value set from outside or committed: a step against the end of the range (or retyping the same number) saves nothing
  let last: number | null = null;
  const commit = (): void => {
    const v = edit();
    if (v.n === null || v.n === last) return;
    last = v.n;
    o.onCommit?.(v.n);
  };
  input.addEventListener("input", edit);
  input.addEventListener("change", commit);
  input.addEventListener("blur", edit); // an empty field is scolded once the finger has left it
  input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());
  // a number is never changed by scrolling: a wheel (or a trackpad) over the field lets it go, and the page scrolls on
  input.addEventListener("wheel", () => input.blur(), { passive: true });

  // the steppers: a tap steps once, a hold repeats faster; the value is committed once the finger has rested
  let rest = 0;
  let again = 0;
  const step = (d: number): void => {
    const cur = parse(input.value).n;
    input.value = String(Math.max(min, Math.min(max, cur === null ? (d > 0 ? min : max) : cur + d)));
    edit();
    clearTimeout(rest);
    rest = window.setTimeout(commit, F.restMs);
  };
  const stop = (): void => clearTimeout(again);
  for (const [b, d] of [[dec, -1], [inc, 1]] as const) {
    // a tap steps once when the finger lifts (a scroll that starts on the button steps nothing); a hold steps at once and then repeats
    let held = false;
    const rep = (): void => {
      held = true;
      step(d);
      again = window.setTimeout(rep, F.repeatMs);
    };
    b.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      held = false;
      again = window.setTimeout(rep, F.holdMs);
    });
    b.addEventListener("pointerup", () => {
      stop();
      if (!held) step(d);
      held = true;
    });
    for (const ev of ["pointerleave", "pointercancel"]) b.addEventListener(ev, stop);
    b.addEventListener("click", (e) => e.detail === 0 && step(d)); // the keyboard
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  const f: NumberField = {
    el: root,
    input,
    get: () => verdict().n,
    set(v) {
      last = v;
      input.value = v === null ? "" : String(v);
      root.classList.toggle("filled", input.value !== "");
      show("");
    },
    fail: show,
    setHint: (t) => (hint.textContent = t),
    dirty: () => verdict().n !== last,
  };
  if (o.value != null) f.set(o.value);
  return f;
}

export interface Segmented<K extends string> {
  el: HTMLElement;
  set(id: K): void;
  off(on: boolean): void;
}
/** The segmented choice: options [{ id, label }], the chosen id; onChange(id). */
export function segmented<K extends string>(o: { options: { id: K; label: string }[]; value: K; aria: string; onChange?: (id: K) => void }): Segmented<K> {
  const root = el("div", "ed-seg");
  root.setAttribute("role", "radiogroup");
  root.setAttribute("aria-label", o.aria);
  const paint = (id: string): void => root.querySelectorAll<HTMLElement>(".ed-so").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.id === id)));
  for (const opt of o.options) {
    const b = el("button", "ed-so", opt.label);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.id = opt.id;
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-checked") === "true") return;
      haptic("press");
      paint(opt.id);
      o.onChange?.(opt.id);
    });
    root.appendChild(b);
  }
  paint(o.value);
  return { el: root, set: paint, off: (on) => root.classList.toggle("off", on) };
}

/** Tabs: items [{ id, text }], the open id; onChange(id). The open one is gold, the others violet. */
export function tabs<K extends string>(o: { items: { id: K; text: string }[]; value: K; aria: string; onChange: (id: K) => void }): { el: HTMLElement; set(id: K): void } {
  const root = el("div", "ed-tabs");
  root.setAttribute("role", "tablist");
  root.setAttribute("aria-label", o.aria);
  const buttons = new Map<K, HTMLButtonElement>();
  const paint = (id: K): void => {
    for (const [k, b] of buttons) {
      b.className = `dm-btn ${k === id ? "gold" : "violet"}`;
      b.setAttribute("aria-selected", String(k === id));
    }
  };
  for (const it of o.items) {
    const b = el("button", "dm-btn", it.text);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-selected") === "true") return;
      paint(it.id);
      o.onChange(it.id);
    });
    buttons.set(it.id, b);
    root.appendChild(b);
  }
  paint(o.value);
  return { el: root, set: paint };
}

const STAR = '<svg class="dm-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.5 6 20.9l1.3-6.7-5-4.7 6.8-.8z"/></svg>';
/** A value chip with a star and a remove button: onRemove(). */
export function chip(n: number, onRemove: () => void): HTMLElement {
  const c = el("span", "ed-chip");
  const v = el("span", "dm-num", String(n));
  const star = el("span");
  star.innerHTML = STAR;
  const x = iconBtn("rm", { label: tk("editor.packRemove", { n }) });
  x.className = "ed-x";
  x.addEventListener("click", onRemove);
  c.append(v, star, x);
  return c;
}

/** The thin meter: set(share 0..1). */
export function meter(p = 0): HTMLElement & { set(v: number): void } {
  const m = el("div", "dm-bar") as unknown as HTMLElement & { set(v: number): void };
  m.appendChild(el("i"));
  m.setAttribute("role", "presentation");
  m.set = (v) => m.style.setProperty("--p", String(Math.max(0, Math.min(1, v))));
  m.set(p);
  return m;
}
