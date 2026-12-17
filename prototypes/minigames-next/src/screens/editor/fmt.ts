// Numbers as the owner reads them, in the player's language: 0.123 → «12,3 %», 31.4 → «31,4».
import { currentLang } from "../../services/i18n";
import { el, tk } from "../../ui/dom/parts";

const loc = (): string => (currentLang() === "ar" ? "ar-u-nu-latn" : currentLang());
export const pct = (x: number): string => new Intl.NumberFormat(loc(), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
export const one = (x: number): string => new Intl.NumberFormat(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** An average as the owner compares them: 0.456 → «0,46». */
export const two = (x: number): string => new Intl.NumberFormat(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
export const dollars = (cents: number): string => new Intl.NumberFormat(loc(), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(cents / 100);

const OPEN = "\u0001";
const CLOSE = "\u0002";
/** Fills `target` with a text in which the `bold` values stand in <b> wherever the language puts them. */
export function richText(target: HTMLElement, key: string, bold: Record<string, string | number>, plain: Record<string, string | number> = {}): void {
  const values: Record<string, string | number> = { ...plain };
  for (const [k, v] of Object.entries(bold)) values[k] = `${OPEN}${v}${CLOSE}`;
  const parts = tk(key, values).split(/[\u0001\u0002]/);
  target.replaceChildren(...parts.map((p, i) => (i % 2 ? el("b", "dm-num", p) : document.createTextNode(p))));
}
