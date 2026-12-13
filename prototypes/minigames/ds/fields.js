// Builders of the editor's components (their look is in ds/components/field.css, segmented.css, tabs.css, meter.css, vchip.css, ibtn.css):
// the number field with steppers, the segmented choice, the tabs, the round icon button, the value chip, the thin meter.
// A builder makes the element and its behaviour; the look is only ever the component's CSS.
import { put, small, sfx } from "../funnel/kit.js";
import { pic } from "./webp.js";

const el = (tag, cls, html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
const ART = "../art/";

/** Reads what a field holds: { n } for a whole number, { n: null, text } when empty or not a whole number. */
const parse = (raw) =>
  /^\d+$/.test(raw.trim()) ? { n: Number(raw) } : { n: null, text: raw.trim() === "" ? "Введите число" : "Только целые числа" };

/** A round icon button: kind "inc" "dec" "up" "down" "rm" "gear"; opts { gold, sm, label }. */
export function iconBtn(kind, { gold = false, sm = false, label = "" } = {}) {
  const b = el("button", `ib ${kind}${gold ? " gold" : ""}${sm ? " sm" : ""}`);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.addEventListener("pointerdown", () => sfx.press());
  return b;
}

/** The number field. { label, hint, min, max, value, placeholder, aria, compact, onInput(n|null, err), onCommit(n) }.
 * onInput runs on every keystroke and step with the number (null when the field is empty or wrong) and the reason; onCommit when the
 * value is settled (the field loses focus, Enter, or a step 0.45 s after the last tap) and is valid. Returns { el, input, get, set, fail, setHint, busy, off }. */
export function numberField({
  label,
  hint = "",
  min = 0,
  max = 100,
  value = null,
  placeholder = "0",
  aria = label,
  compact = false,
  onInput,
  onCommit,
}) {
  const root = el(
    "div",
    compact ? "fld cmp" : "fld",
    `<span class="fld-l"><span class="cap2"></span><span class="fld-h"></span></span><span class="fld-box">` +
      `<button type="button" class="fld-b dec" aria-label="Меньше"></button>` +
      `<input class="fld-in" type="number" inputmode="numeric" enterkeyhint="done" min="${min}" max="${max}" step="1" placeholder="${placeholder}">` +
      `<button type="button" class="fld-b inc" aria-label="Больше"></button></span><p class="fld-e" role="alert" hidden></p>`,
  );
  const q = (s) => root.querySelector(s),
    input = q(".fld-in"),
    note = q(".fld-e");
  q(".cap2").textContent = label;
  q(".fld-h").textContent = hint;
  input.setAttribute("aria-label", aria);
  const verdict = () => {
    const p = parse(input.value);
    if (p.n === null) return { n: null, err: p.text };
    return p.n < min || p.n > max ? { n: null, err: `От ${min} до ${max}` } : { n: p.n, err: "" };
  };
  const show = (err) => {
    root.classList.toggle("err", !!err);
    note.hidden = !err;
    note.textContent = err;
  };
  const edit = () => {
    const v = verdict();
    root.classList.toggle("filled", input.value !== "");
    // an empty field is not scolded while it is being typed into; it is when the value is committed
    show(input.value === "" && document.activeElement === input ? "" : v.err);
    onInput?.(v.n, v.err);
    return v;
  };
  const commit = () => {
    const v = edit();
    if (v.n !== null) onCommit?.(v.n);
  };
  input.addEventListener("input", edit);
  input.addEventListener("change", commit);
  input.addEventListener("blur", edit); // an empty field is scolded once the finger has left it
  input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());
  // a number is never changed by scrolling: a wheel (or a trackpad) over the field lets it go, and the page scrolls on
  input.addEventListener("wheel", () => input.blur(), { passive: true });
  // the steppers: a tap steps once, a hold repeats faster; the value is committed once the finger has rested
  let rest = 0,
    again = 0;
  const step = (d) => {
    const cur = parse(input.value).n;
    input.value = String(Math.max(min, Math.min(max, cur === null ? (d > 0 ? min : max) : cur + d)));
    edit();
    clearTimeout(rest);
    rest = setTimeout(commit, 450);
  };
  const stop = () => clearTimeout(again);
  for (const [b, d] of [
    [q(".dec"), -1],
    [q(".inc"), 1],
  ]) {
    // a tap steps once when the finger lifts (a scroll that starts on the button steps nothing); a hold steps at once and then repeats faster
    let held = false;
    const rep = () => {
      held = true;
      step(d);
      again = setTimeout(rep, 80);
    };
    b.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      held = false;
      sfx.press();
      again = setTimeout(rep, 380);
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
  const f = {
    el: root,
    input,
    get: () => verdict().n,
    set(v) {
      input.value = v === null ? "" : String(v);
      root.classList.toggle("filled", input.value !== "");
      show("");
    },
    /** shows a refusal from outside under the field (the field turns red until it is edited) */
    fail: show,
    setHint: (t) => (q(".fld-h").textContent = t),
    busy: (on) => {
      root.classList.toggle("busy", on);
      input.readOnly = on;
    },
    off: (on) => {
      root.classList.toggle("off", on);
      input.disabled = on;
    },
  };
  if (value !== null) f.set(value);
  return f;
}

/** The segmented choice: options [{ id, label, icon }] (icon = the name of a picture in art/), the chosen id; onChange(id). */
export function segmented({ options, value, aria, compact = false, onChange }) {
  const root = el("div", compact ? "seg cmp" : "seg");
  root.setAttribute("role", "radiogroup");
  root.setAttribute("aria-label", aria);
  const paint = (id) => root.querySelectorAll(".seg-o").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.id === id)));
  for (const o of options) {
    const b = el("button", "seg-o", `${o.icon ? `<img src="${pic(ART, o.icon)}" alt="">` : ""}<span></span>`);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.id = o.id;
    b.querySelector("span").textContent = o.label;
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-checked") === "true") return;
      sfx.press();
      paint(o.id);
      onChange?.(o.id);
    });
    root.appendChild(b);
  }
  paint(value);
  return {
    el: root,
    set: paint,
    value: () => root.querySelector("[aria-checked=true]")?.dataset.id,
    off: (on) => root.classList.toggle("off", on),
    busy: (on) => root.classList.toggle("busy", on),
  };
}

/** Tabs: items [{ id, text }], the open id; onChange(id). The open one is the gold jelly, the others violet capsules. */
export function tabs({ items, value, onChange }) {
  const root = el("div", "tabs");
  root.setAttribute("role", "tablist");
  const buttons = new Map();
  const paint = (id) => {
    for (const [k, b] of buttons) {
      const on = k === id,
        t = items.find((i) => i.id === k).text;
      b.className = on ? "sb jel gold on" : "sb cap";
      b.setAttribute("aria-selected", String(on));
      put(b.querySelector(".t"), t, on ? "btnGreen" : "btnViolet", 14);
    }
  };
  for (const it of items) {
    const b = small(it.text, { kind: "cap", size: 14 });
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-selected") === "true") return;
      paint(it.id);
      onChange?.(it.id);
    });
    buttons.set(it.id, b);
    root.appendChild(b);
  }
  paint(value);
  return { el: root, set: paint };
}

/** A value chip with a star and a remove button: onRemove(). */
export function chip(n, onRemove) {
  const c = el("span", "vchip", `<span class="n"></span><img src="${pic(ART, "rb_star")}" alt="">`);
  c.querySelector(".n").textContent = String(n);
  const x = iconBtn("rm", { sm: true, label: `Убрать ${n}` });
  x.addEventListener("click", onRemove);
  c.appendChild(x);
  return c;
}

/** The thin meter: set(share 0..1). */
export function meter(p = 0) {
  const m = el("div", "mtr", "<i></i>");
  m.setAttribute("role", "presentation");
  m.set = (v) => {
    const s = Math.max(0, Math.min(1, v));
    m.style.setProperty("--p", s);
    m.classList.toggle("zero", s === 0);
    m.classList.toggle("full", s >= 1);
  };
  m.set(p);
  return m;
}
