// What is left of the old DOM editor for the owner's tools of «🎞 Пробники» (screens/editor/samples.ts): the round icon button and
// the segmented choice (their look is in ui/dom/editorStyles.ts). The editor itself is drawn in Pixi (screens/editor.ts).
import { haptic } from "../../core/telegram";
import { el } from "../../ui/dom/parts";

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
