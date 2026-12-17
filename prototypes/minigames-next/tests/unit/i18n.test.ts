// Every language has every key (all twelve), no language has keys Russian does not know,
// and every message parses as ICU with the same placeholders as Russian.
import { describe, expect, it } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import { ru } from "../../src/i18n/ru";
import { owner } from "../../src/i18n/owner";

const files = import.meta.glob("../../src/i18n/*.ts", { eager: true }) as Record<string, { default?: Record<string, string> }>;
const langs = Object.fromEntries(Object.entries(files).map(([p, m]) => [p.match(/(\w+)\.ts$/)![1], (m.default ?? {}) as Record<string, string>]));
langs.ru = ru as unknown as Record<string, string>;
const FINISHED = ["ru", "en", "de", "ar", "uk", "es", "fr", "it", "nl", "pl", "pt", "tr"];
const keys = Object.keys(ru);
type El = { type: number; value?: string; options?: Record<string, { value: El[] }>; children?: El[] };
function names(els: El[], out: Set<string>): Set<string> {
  for (const e of els) {
    if (e.type !== 0 && e.type !== 7 && typeof e.value === "string") out.add(e.value);
    if (e.options) for (const o of Object.values(e.options)) names(o.value, out);
    if (e.children) names(e.children, out);
  }
  return out;
}
const holes = (s: string, l = "ru") => [...names(new IntlMessageFormat(s, l).getAst() as El[], new Set())].sort();

describe("translations", () => {
  it("has all twelve languages", () => {
    expect(Object.keys(langs).sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "nl", "pl", "pt", "ru", "tr", "uk"]);
  });
  for (const [l, m] of Object.entries(langs)) {
    it(`${l}: no unknown keys`, () => expect(Object.keys(m).filter((k) => !(k in ru))).toEqual([]));
    if (FINISHED.includes(l)) it(`${l}: every key`, () => expect(keys.filter((k) => !(k in m))).toEqual([]));
    it(`${l}: messages parse, placeholders match Russian`, () => {
      for (const [k, v] of Object.entries(m)) {
        expect(() => new IntlMessageFormat(v, l), `${l} ${k}`).not.toThrow();
        expect(holes(v, l), `${l} ${k}`).toEqual(holes((ru as Record<string, string>)[k]));
      }
    });
  }
});

// the owner's texts travel in his own file (src/screens/owner.ts): the same rules, and the players' dictionaries hold none of them
describe("the owner's translations", () => {
  const known = Object.keys(owner.ru);
  for (const [l, m] of Object.entries(owner)) {
    it(`${l}: exactly the Russian keys, the same placeholders`, () => {
      expect(Object.keys(m).sort()).toEqual([...known].sort());
      for (const [k, v] of Object.entries(m)) expect(holes(v, l), `${l} ${k}`).toEqual(holes(owner.ru[k]));
    });
  }
  it("are apart from the players'", () => expect(known.filter((k) => k in ru)).toEqual([]));
  it("have every key the owner's screens name, and no other", () => {
    const src = import.meta.glob("../../src/**/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
    const named = new Set(Object.entries(src).filter(([p]) => !p.includes("/i18n/")).flatMap(([, s]) => [...s.matchAll(/"(editor\.\w+)"/g)].map((m) => m[1])));
    expect([...named].sort()).toEqual([...known].sort());
  });
});
