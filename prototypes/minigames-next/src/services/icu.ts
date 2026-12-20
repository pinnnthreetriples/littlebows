// The part of ICU MessageFormat the texts use: {name} and {name, plural, =N {…} one {…} few {…} other {…}} with # inside
// (the number in the language's digits). It replaces intl-messageformat in the page: that library brings a full ICU parser
// (≈34 KB) for these two forms. tests/unit/icu.test.ts checks every text of every language against intl-messageformat;
// a text with another form (select, number, quotes) fails there and here (compile throws), not on a phone.

type Part = string | { arg: string } | { hash: true } | { arg: string; plural: Record<string, Part[]> };
export type Compiled = Part[];

export function compile(src: string): Compiled {
  let i = 0;
  const fail = (why: string): never => {
    throw new Error(`icu: ${why} at ${i} in «${src}»`);
  };
  const ws = (): void => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const word = (stop: RegExp): string => {
    const at = i;
    while (i < src.length && !stop.test(src[i])) i++;
    return src.slice(at, i).trim();
  };
  function message(nested: boolean, inPlural: boolean): Part[] {
    const out: Part[] = [];
    let text = "";
    const flush = (): void => {
      if (text) out.push(text);
      text = "";
    };
    while (i < src.length) {
      const c = src[i];
      if (c === "}") {
        if (!nested) fail("a } with no {");
        break;
      }
      if (c === "{") {
        flush();
        i++;
        out.push(argument());
      } else if (c === "#" && inPlural) {
        flush();
        out.push({ hash: true });
        i++;
      } else {
        if (c === "'" && /['{}#|]/.test(src[i + 1] ?? "")) fail("ICU quotes are not supported");
        text += c;
        i++;
      }
    }
    if (nested && src[i] !== "}") fail("a { left open");
    flush();
    return out;
  }
  function argument(): Part {
    const arg = word(/[,}]/);
    if (!arg) fail("an empty {}");
    if (src[i] === "}") {
      i++;
      return { arg };
    }
    i++;
    const kind = word(/[,}]/);
    if (kind !== "plural" || src[i] !== ",") fail(`«${kind}» is not supported (only plural)`);
    i++;
    const plural: Record<string, Part[]> = {};
    for (;;) {
      ws();
      if (src[i] === "}") break;
      const key = word(/[\s{}]/);
      ws();
      if (!key || src[i] !== "{") fail("a plural case without its {…}");
      if (key.startsWith("offset:")) fail("offset is not supported");
      i++;
      plural[key] = message(true, true);
      i++;
    }
    if (!plural.other) fail("a plural without «other»");
    i++;
    return { arg, plural };
  }
  const out = message(false, false);
  return out;
}

const rules = new Map<string, Intl.PluralRules>();
const numbers = new Map<string, Intl.NumberFormat>();
const pluralOf = (l: string): Intl.PluralRules => rules.get(l) ?? (rules.set(l, new Intl.PluralRules(l)), rules.get(l)!);
const numberOf = (l: string): Intl.NumberFormat => numbers.get(l) ?? (numbers.set(l, new Intl.NumberFormat(l)), numbers.get(l)!);

/** The text with its values in: an argument as String(value), # as the number in the language's digits (as intl-messageformat does). */
export function render(parts: Compiled, locale: string, values: Record<string, string | number> = {}): string {
  const take = (arg: string): string | number => {
    const v = values[arg];
    if (v === undefined) throw new Error(`icu: no value for «${arg}»`);
    return v;
  };
  const walk = (ps: Part[], n: number | null): string => {
    let s = "";
    for (const p of ps) {
      if (typeof p === "string") s += p;
      else if ("hash" in p) s += n === null ? "#" : numberOf(locale).format(n);
      else if ("plural" in p) {
        const v = Number(take(p.arg));
        const pick = p.plural[`=${v}`] ?? p.plural[pluralOf(locale).select(v)] ?? p.plural.other;
        s += walk(pick, v);
      } else s += String(take(p.arg));
    }
    return s;
  };
  return walk(parts, null);
}
