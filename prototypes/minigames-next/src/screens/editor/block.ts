// The text field of the owner's «НАБОР ЦЕЛИКОМ» (screens/editor/set.ts). Its look is in ui/dom/editorStyles.ts.
import { el } from "../../ui/dom/parts";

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
