// The on/off choice and the text field of the owner's tools of «🎞 Пробники» (screens/editor/samples.ts). Their look is in
// ui/dom/editorStyles.ts.
import { el, tk } from "../../ui/dom/parts";
import { segmented, type Segmented } from "./fields";

type Side = "on" | "off";
export interface Switch {
  el: HTMLElement;
  set(on: boolean): void;
}
export function onOff(o: { aria: string; value: boolean; onChange(on: boolean): void }): Switch {
  const side = (on: boolean): Side => (on ? "on" : "off");
  const s: Segmented<Side> = segmented<Side>({
    aria: o.aria,
    value: side(o.value),
    options: [{ id: "on", label: tk("editor.on") }, { id: "off", label: tk("editor.off") }],
    onChange: (v) => o.onChange(v === "on"),
  });
  s.el.classList.add("ed-two");
  return { el: s.el, set: (on) => s.set(side(on)) };
}

export interface TextField {
  el: HTMLElement;
  input: HTMLInputElement | HTMLTextAreaElement;
}
export function textField(o: { label: string; value: string; max?: number; lines?: number; aria?: string; onInput?(v: string): void; onCommit?(v: string): void }): TextField {
  const root = el("label", "ed-fld");
  const cap = el("span", "ed-fl");
  cap.append(el("span", "", o.label));
  const box = el("span", "ed-box");
  const input = o.lines ? el("textarea", "ed-tx") : el("input", "ed-tx");
  if (input instanceof HTMLTextAreaElement) input.rows = o.lines!;
  else input.enterKeyHint = "done";
  if (o.max) input.maxLength = o.max;
  input.value = o.value;
  input.autocomplete = "off";
  input.setAttribute("aria-label", o.aria ?? o.label);
  input.addEventListener("input", () => o.onInput?.(input.value));
  input.addEventListener("change", () => o.onCommit?.(input.value.trim()));
  if (!o.lines) input.addEventListener("keydown", (e) => (e as KeyboardEvent).key === "Enter" && input.blur());
  box.append(input);
  root.append(cap, box);
  return { el: root, input };
}
