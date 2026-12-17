// Small DOM building blocks shared by the profile and the sheets.
import { num, t as tr, type Key } from "../../services/i18n";

export const tk = (k: string, v?: Record<string, string | number>) => tr(k as Key, v);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const STAR = '<svg class="dm-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.5 6 20.9l1.3-6.7-5-4.7 6.8-.8z"/></svg>';
export const starIcon = (): string => STAR;

/** "125 ★" with the number kept left-to-right inside right-to-left text. */
export function stars(n: number): HTMLElement {
  const s = el("span", "dm-num");
  s.innerHTML = STAR;
  s.prepend(document.createTextNode(`${num(n)} `));
  return s;
}
export function amount(n: number, cls = ""): HTMLElement {
  const b = el("bdi", `dm-num ${cls}`.trim(), num(n));
  return b;
}

/** The "what / price / balance" block shown next to every paid button. Rows are [label, value node]. */
export function summary(rows: [string, Node, string?][]): { root: HTMLElement; set(i: number, v: Node): void } {
  const root = el("div", "dm-pay");
  root.setAttribute("role", "group");
  const cells: HTMLElement[] = [];
  for (const [label, v, cls] of rows) {
    const row = el("div", cls ?? "");
    const b = el("b");
    b.appendChild(v);
    cells.push(b);
    row.append(el("span", "", label), b);
    root.appendChild(row);
  }
  return { root, set: (i, v) => cells[i].replaceChildren(v) };
}

export function errBox(): { root: HTMLElement; show(m: string | null): void } {
  const root = el("p", "dm-err");
  root.setAttribute("role", "alert");
  root.hidden = true;
  return {
    root,
    show(m) {
      root.hidden = !m;
      root.textContent = m ?? "";
    },
  };
}
