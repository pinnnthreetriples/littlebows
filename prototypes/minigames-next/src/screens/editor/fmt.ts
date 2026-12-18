// Numbers as the owner reads them, in the player's language: 0.123 → «12,3 %», 31.4 → «31,4».
import { currentLang } from "../../services/i18n";

const loc = (): string => (currentLang() === "ar" ? "ar-u-nu-latn" : currentLang());
export const pct = (x: number): string => new Intl.NumberFormat(loc(), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
export const one = (x: number): string => new Intl.NumberFormat(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** An average as the owner compares them: 0.456 → «0,46». */
export const two = (x: number): string => new Intl.NumberFormat(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
export const dollars = (cents: number): string => new Intl.NumberFormat(loc(), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(cents / 100);
