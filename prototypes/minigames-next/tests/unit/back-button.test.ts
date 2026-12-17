// The game has one back button (owner 2026-12-14): the gold arrow `bt_back` made by ui/pixi/back.ts. A screen that
// draws its own (a chevron of lines, a "‹", a circle with a glyph, a DOM arrow) fails here.
import { describe, expect, it } from "vitest";

const src = import.meta.glob("../../src/**/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const HOME = "/src/ui/pixi/back.ts";
const game = Object.entries(src).filter(([p]) => !p.includes("/src/lab/") && !p.endsWith("/src/design/art.ts"));
const code = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const where = (re: RegExp): string[] => game.filter(([p, s]) => !p.endsWith(HOME) && re.test(code(s))).map(([p]) => p.replace(/^.*\/src\//, "src/"));

describe("one back button", () => {
  it("found the sources", () => expect(game.length).toBeGreaterThan(20));
  it("the arrow picture is used only by ui/pixi/back.ts", () => expect(where(/["'`]bt_back["'`]/)).toEqual([]));
  it("no other container is the back button", () => expect(where(/label:\s*["'`]back["'`]/)).toEqual([]));
  it("no button goes back by itself (it is backArrow(() => back()))", () => expect(where(/pressable\([^;]*\bback\(\)/)).toEqual([]));
  it("no drawn back chevrons", () => expect(where(/‹|&lsaquo;|M15 5l-7 7 7 7|\bchev:\s*\{\s*w:/)).toEqual([]));
});
