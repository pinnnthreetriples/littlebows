// The texts of the twelve languages for the checks (Playwright loads the files as they are).
import ar from "../../src/i18n/ar";
import de from "../../src/i18n/de";
import en from "../../src/i18n/en";
import es from "../../src/i18n/es";
import fr from "../../src/i18n/fr";
import it from "../../src/i18n/it";
import nl from "../../src/i18n/nl";
import pl from "../../src/i18n/pl";
import pt from "../../src/i18n/pt";
import { ru } from "../../src/i18n/ru";
import tr from "../../src/i18n/tr";
import uk from "../../src/i18n/uk";

export const MESSAGES = { ru, en, uk, de, es, fr, it, nl, pl, pt, tr, ar } as unknown as Record<"ru" | "en" | "uk" | "de" | "es" | "fr" | "it" | "nl" | "pl" | "pt" | "tr" | "ar", Record<string, string>>;
export type Lang = keyof typeof MESSAGES;
