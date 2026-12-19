// One set of lettering for the whole game (src/design/type-set.ts; owner 2026-12-16: «написано везде по разному, нет единого
// стиля»). A text outside the set fails here, so the mess cannot come back. What is checked:
//   - the set stays as small as the owner chose it: 8 styles, 6 sizes, 2 faces, 2 weights;
//   - every text the game draws names a role and nothing of its own (no size, colour, outline, weight);
//   - nothing draws letters past Sticker and Label;
//   - the few exceptions are the ones listed here, each with its reason and used only in its own place.
import { describe, expect, it } from "vitest";
import { ownRoles, setRoles, typeSet, type TextLook } from "../../src/design/type-set";
import { stripComments } from "./source";

const all = import.meta.glob("../../src/**/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
/** the game's own code: not the values (design/) and not the developer's page (lab/) */
const game = Object.entries(all)
  .map(([p, s]) => [p.replace("../../", ""), stripComments(s.replace(/\r\n/g, "\n"))] as const)
  .filter(([p]) => !p.startsWith("src/design/") && !p.startsWith("src/lab/"));

/** Lettering outside the set: where it may be used and why. */
const OWN: Record<string, { files: string[]; why: string }> = {
  nightBtn: { files: [], why: "ночная комната, свой стиль под колесо, решение владельца 2026-12-16" },
  nightTurbo: { files: ["src/games/wheel/turbo.ts"], why: "ночная комната, свой стиль под колесо, решение владельца 2026-12-16" },
  sumIn: { files: ["src/screens/profile/cards.ts"], why: "суммы в истории профиля владелец оставил как были, 2026-12-16" },
  sumOut: { files: ["src/screens/profile/cards.ts"], why: "суммы в истории профиля владелец оставил как были, 2026-12-16" },
};
/** Files that draw letters themselves, past Sticker and Label. */
const DRAWS: Record<string, string> = {
  "src/ui/pixi/sticker.ts": "рисует стили набора",
  "src/ui/pixi/kit.ts": "рисует стили набора",
  "src/games/wheel/view.ts": "цифры на секторах колеса: владелец просил их не трогать",
};
/** Files that set type in HTML. */
const HTML: Record<string, string> = {
  "src/ui/dom/down.ts": "«Загрузка» и «Нет связи»: решение 2 владелец не выбрал",
  "src/ui/dom/toast.ts": "всплывающая строка: стиль 7 набора через переменные CSS (проверяется ниже)",
  "src/ui/dom/editorStyles.ts": "правка пробников: инструмент владельца на странице «Пробники», не экран игры",
  "src/ui/dom/amountField.ts": "своя сумма вклада в стейкинге: её набирают цифровой клавиатурой телефона, ей нужно настоящее поле ввода; буквы — стилем набора через переменные CSS",
  "src/screens/editor/ask.ts": "поле названия в редакторе владельца: название набирают клавиатурой телефона, ей нужно настоящее поле ввода; буквы — стилем набора через переменные CSS",
  "src/screens/sheets/topupOwn.ts": "невидимое поле «Своей суммы» в «Пополнить»: число набирают цифровой клавиатурой телефона, ей нужно настоящее поле; его не видно, число рисует сама кнопка, а размер букв набора нужен, чтобы iOS не приближал страницу",
  "src/ui/dom/samplesStyles.ts": "страница «Пробники»: живой текст владельца (названия и описания) стилями набора через переменные CSS",
  "src/ui/dom/styles.ts": "страницы «Нет связи» и «Пробники»",
  "src/core/telemetry.ts": "панель разработчика с частотой кадров, игрок её не видит",
};

/** the arguments of every call that starts with `head`, e.g. "new Sticker(" */
function calls(code: string, head: RegExp): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(head)) {
    let depth = 1, i = m.index + m[0].length;
    const from = i;
    for (; i < code.length && depth; i++) depth += "([{".includes(code[i]) ? 1 : ")]}".includes(code[i]) ? -1 : 0;
    out.push(code.slice(from, i - 1));
  }
  return out;
}
const looks = setRoles.map((r) => typeSet[r] as TextLook);
const count = <T>(v: T[]): number => new Set(v).size;

describe("the set of lettering", () => {
  it("is as small as the owner chose it", () => {
    expect([...new Set(looks.map((l) => l.style))].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...new Set(looks.map((l) => l.size))].sort((a, b) => b - a)).toEqual([46, 28, 20, 16, 14, 12]);
    expect(count(looks.map((l) => l.face))).toBe(2);
    expect(count(looks.map((l) => l.weight))).toBe(2);
    expect(count(looks.map((l) => l.fill.join()))).toBeLessThanOrEqual(7);
  });
  it("sets every number and every word on a button in the same gold", () => {
    const gold = typeSet.num;
    for (const r of ["win", "big", "head", "btn", "btnS", "numS"] as const) {
      const { fill, stroke, under } = typeSet[r];
      expect({ r, fill, stroke, under }).toEqual({ r, fill: gold.fill, stroke: gold.stroke, under: gold.under });
    }
  });
  it("has no exception without a reason", () => expect([...ownRoles].sort()).toEqual(Object.keys(OWN).sort()));
});

describe("every text of the game is of the set", () => {
  it("found the texts", () => {
    const n = game.flatMap(([, s]) => [...calls(s, /new Sticker\(/g), ...calls(s, /(?<![\w.])label\(/g)]).length;
    expect(n).toBeGreaterThan(50);
  });
  it("a text names its role and no look of its own", () => {
    const bad: string[] = [];
    for (const [p, s] of game) {
      for (const a of calls(s, /new (?:Sticker|LampButton|StarLine|Price|DigitClock|ValueChip|Label)\(|(?<![\w.])(?:label|smallButton)\(/g))
        if (/\b(?:style|tone|size|color|fill|stroke|weight|track|sw|depth|family|font)\s*:/.test(a.replace(/choice: \{[^}]*\}/g, ""))) bad.push(`${p}: ${a.slice(0, 120)}`);
      for (const a of calls(s, /new Sticker\(/g)) if (!/\brole\b/.test(a) && !/\.\.\.\w/.test(a)) bad.push(`${p}: no role: ${a.slice(0, 120)}`);
    }
    expect(bad).toEqual([]);
  });
  it("an exception stays in its own place", () => {
    const bad = game.flatMap(([p, s]) => Object.entries(OWN).filter(([r, o]) => new RegExp(`["']${r}["']`).test(s) && !o.files.includes(p)).map(([r]) => `${p}: ${r}`));
    expect(bad).toEqual([]);
  });
  it("nothing draws letters past Sticker and Label", () => {
    const bad = game.filter(([p, s]) => !(p in DRAWS) && /\b(?:fillText|strokeText)\(|new (?:Bitmap|HTML|SplitBitmap|Split)?Text\(|\bfontSize\b/.test(s)).map(([p]) => p);
    expect(bad).toEqual([]);
  });
  it("no new lettering in HTML", () => {
    const bad = game.filter(([p, s]) => !(p in HTML) && /\bfont(?:-size|-family|-weight)?:|--f[sfw]-|\.font(?:Size|Family|Weight)\b/.test(s)).map(([p]) => p);
    expect(bad).toEqual([]);
    const toast = game.find(([p]) => p === "src/ui/dom/toast.ts")![1];
    expect(toast).toContain("font:var(--fw-caption) var(--fs-caption)/var(--lh-caption) var(--ff-text)");
  });
});
