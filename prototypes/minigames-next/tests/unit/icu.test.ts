// services/icu.ts against intl-messageformat (the library it replaces in the page): every text of every language, and the
// owner's, gives the same string for a row of numbers that walks every plural form (0, 1, 2–4, 5–20, 21, 1.5…).
import { describe, expect, it } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import { compile, render } from "../../src/services/icu";
import { ru } from "../../src/i18n/ru";
import { ru as owner } from "../../src/i18n/owner/ru";

const files = import.meta.glob("../../src/i18n/*.ts", { eager: true }) as Record<string, { default?: Record<string, string> }>;
const langs: [string, Record<string, string>][] = Object.entries(files).map(([p, m]) => [p.match(/(\w+)\.ts$/)![1], (m.default ?? {}) as Record<string, string>]);
langs.push(["ru", ru as unknown as Record<string, string>], ["ru", owner as unknown as Record<string, string>]);
const NUMBERS = [0, 1, 2, 3, 4, 5, 7, 11, 12, 14, 21, 22, 25, 100, 101, 102, 111, 1000, 1.5];

type El = { type: number; value?: string; options?: Record<string, { value: El[] }> };
const argsOf = (els: El[], out = new Set<string>()): Set<string> => {
  for (const e of els) {
    if (e.type !== 0 && e.type !== 7 && typeof e.value === "string") out.add(e.value);
    if (e.options) for (const o of Object.values(e.options)) argsOf(o.value, out);
  }
  return out;
};

describe("icu: the same strings as intl-messageformat", () => {
  for (const [l, m] of langs) {
    it(`${l}: ${Object.keys(m).length} texts`, () => {
      const bad: string[] = [];
      for (const [key, src] of Object.entries(m)) {
        const lib = new IntlMessageFormat(src, l);
        const mine = compile(src);
        const args = [...argsOf(lib.getAst() as El[])];
        for (const n of NUMBERS) {
          const v = Object.fromEntries(args.map((a) => [a, n]));
          const want = String(lib.format(v)), got = render(mine, l, v);
          if (want !== got) bad.push(`${key} n=${n}: «${got}» ≠ «${want}»`);
        }
        if (args.length) {
          const v = Object.fromEntries(args.map((a) => [a, "Аня"]));
          const want = String(lib.format(v)), got = render(mine, l, v);
          if (want !== got) bad.push(`${key} text: «${got}» ≠ «${want}»`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
  it("refuses what it does not read, instead of showing it wrong", () => {
    expect(() => compile("{g, select, a {x} other {y}}")).toThrow();
    expect(() => compile("{n, number}")).toThrow();
    expect(() => compile("a '{' b")).toThrow();
    expect(() => compile("{n, plural, one {x}}")).toThrow();
    expect(() => compile("{n")).toThrow();
  });
  it("a missing value fails as in the library", () => {
    expect(() => render(compile("{n} дней"), "ru", {})).toThrow();
  });
});
