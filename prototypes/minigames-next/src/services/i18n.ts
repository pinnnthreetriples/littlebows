// Texts: ICU MessageFormat (its plural part, services/icu.ts) + Intl. Components never hold strings: they ask t("key", values).
// The language: ?lang= → Telegram's language_code → ru. Arabic is right-to-left (dir on <html>, layout mirrors).
import { ru, type Messages } from "../i18n/ru";
import { compile, render, type Compiled } from "./icu";

export const LANGS = ["ru", "en", "uk", "de", "es", "fr", "it", "nl", "pl", "pt", "tr", "ar"] as const;
export type Lang = (typeof LANGS)[number];
export const RTL: ReadonlySet<Lang> = new Set(["ar"]);

const loaders: Record<Lang, () => Promise<{ default: Partial<Messages> }>> = {
  ru: async () => ({ default: ru }),
  en: () => import("../i18n/en"),
  uk: () => import("../i18n/uk"),
  de: () => import("../i18n/de"),
  es: () => import("../i18n/es"),
  fr: () => import("../i18n/fr"),
  it: () => import("../i18n/it"),
  nl: () => import("../i18n/nl"),
  pl: () => import("../i18n/pl"),
  pt: () => import("../i18n/pt"),
  tr: () => import("../i18n/tr"),
  ar: () => import("../i18n/ar"),
};

let lang: Lang = "ru";
let table: Partial<Messages> = ru;
const cache = new Map<string, { parts: Compiled; locale: string }>();
const listeners = new Set<() => void>();
/** Russian texts that came later, with a part of the page not every player gets (the owner's, i18n/owner/ru.ts: the editor is in Russian only) */
let extra: Record<string, string> = {};
export const addTexts = (more: Record<string, string>): void => void (extra = more);

export type Key = keyof Messages;

export function pickLang(code?: string | null): Lang {
  const c = (code ?? "").toLowerCase().slice(0, 2);
  return (LANGS as readonly string[]).includes(c) ? (c as Lang) : c === "be" || c === "kk" ? "ru" : code ? "en" : "ru";
}

export async function setLang(l: Lang): Promise<void> {
  table = (await loaders[l]()).default;
  lang = l;
  cache.clear();
  document.documentElement.lang = l;
  document.documentElement.dir = RTL.has(l) ? "rtl" : "ltr";
  for (const f of listeners) f();
}

export const currentLang = (): Lang => lang;
export const isRtl = (): boolean => RTL.has(lang);
export function onLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A text by key. Missing in this language → Russian (and a test fails, see tests/unit/i18n.test.ts). */
export function t(key: Key, values?: Record<string, string | number>): string {
  const id = lang + ":" + key;
  let f = cache.get(id);
  if (!f) {
    const own = table[key];
    // a text the language lacks is the Russian one, read with Russian plurals
    f = { parts: compile(own ?? ru[key] ?? extra[key] ?? key), locale: own === undefined ? "ru" : lang };
    cache.set(id, f);
  }
  return render(f.parts, f.locale, values);
}

/** Numbers in the player's language (Arabic keeps Western digits, as Telegram does). */
export function num(n: number): string {
  return new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : lang).format(n);
}
/** Cents as a price in dollars: «$2.30», as the language writes it. */
export const usd = (cents: number): string =>
  new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(cents / 100);
const fixedFormats = new Map<string, Intl.NumberFormat>();
/** A number with `digits` after the separator, cut (never rounded up: income shown is never more than there is), in
 *  two parts: the whole one («1 234») and the fraction with its separator («,5678»). */
export function numParts(n: number, digits: number): { whole: string; frac: string } {
  const k = 10 ** digits, cut = Math.floor(n * k) / k, id = lang + digits;
  let f = fixedFormats.get(id);
  if (!f) fixedFormats.set(id, (f = new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  const parts = f.formatToParts(cut);
  let whole = "", frac = "";
  for (const p of parts) (p.type === "decimal" || p.type === "fraction" ? (frac += p.value) : (whole += p.value));
  return { whole, frac };
}
export function time(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
export function date(d: Date): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}
/** A day and its month in words: «8 января». */
export function dayMonth(d: Date): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { day: "numeric", month: "long" }).format(d);
}
