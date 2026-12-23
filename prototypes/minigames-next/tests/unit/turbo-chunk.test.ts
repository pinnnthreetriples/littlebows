// The turbo (its button, its salute, their look) is a piece of its own that comes with its pictures, after the start
// (games/wheel/turboPiece.ts). One plain import of it from what the start runs puts 40 KB back into the start script, which stands
// at its size budget (tools/size-budget.mjs). Read from the sources: what `main.ts` reaches without an `import(…)`.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { stripComments } from "./source";

const SRC = join(__dirname, "../../src");
const PIECE = [
  "design/parts/turbo.ts", "fx/repaint.ts", "fx/repaintPixels.ts",
  "games/wheel/burst.ts", "games/wheel/tapFx.ts", "games/wheel/turbo.ts", "games/wheel/turboButton.ts",
];
/** `import … from "./x"`, `import "./x"`, `export … from "./x"`; a type leaves nothing in the script, a `?url` is not code */
const STATIC = /^\s*(?:import|export)\s+(?!type\s)(?:[\w$*{}\s,]+?\s+from\s+)?"(\.[^"?]+)"/gm;

/** every file the start runs, with the file that brought it in */
function start(): Map<string, string> {
  const by = new Map<string, string>();
  const visit = (file: string, from: string): void => {
    const name = relative(SRC, file).replace(/\\/g, "/");
    if (by.has(name)) return;
    by.set(name, from);
    for (const m of stripComments(readFileSync(file, "utf8")).matchAll(STATIC)) visit(join(dirname(file), m[1].replace(/\.ts$/, "") + ".ts"), name);
  };
  visit(join(SRC, "main.ts"), "");
  return by;
}

describe("the turbo's code", () => {
  it("is not in the start", () => {
    const by = start();
    expect(by.has("scenes/home.ts") && by.has("games/wheel/view.ts"), "the walk reaches the home and its wheel").toBe(true);
    expect(PIECE.filter((f) => by.has(f)).map((f) => `${f} (from ${by.get(f)})`)).toEqual([]);
    expect(PIECE.filter((f) => !existsSync(join(SRC, f))), "a file of the turbo that is gone: name the new one here").toEqual([]);
  });
});
