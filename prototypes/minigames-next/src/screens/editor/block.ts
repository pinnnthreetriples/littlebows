// The editor's blocks that the newer tabs are made of: a card with a title, a line of words and a red line for a refusal; the on/off
// choice; the text field. Their look is in ui/dom/editorStyles.ts.
import { el, errBox, tk } from "../../ui/dom/parts";
import { segmented, type Segmented } from "./fields";

export interface Block {
  el: HTMLElement;
  /** a refusal of the server under the card's content (null: none) */
  fail(text: string | null): void;
  /** the card waits for the server */
  busy(on: boolean): void;
}
export function block(title: string, ...content: HTMLElement[]): Block {
  const card = el("section", "dm-card ed-block");
  const err = errBox();
  card.append(el("h2", "dm-h ed-hd", title), ...content, err.root);
  return { el: card, fail: err.show, busy: (on) => card.classList.toggle("ed-busy", on) };
}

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
