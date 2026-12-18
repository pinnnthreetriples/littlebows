// Small DOM building blocks shared by the DOM pages («🎞 Пробники» with the owner's tools, the "down" screen).
import { t as tr, type Key } from "../../services/i18n";

export const tk = (k: string, v?: Record<string, string | number>) => tr(k as Key, v);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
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
