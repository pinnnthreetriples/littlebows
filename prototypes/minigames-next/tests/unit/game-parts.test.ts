// services/game.ts is the only door to the game's data. Its parts (services/game/*.ts) are imported by it and by one another alone, one
// way: none imports the door back, and there is no circle, types included.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { stripComments } from "./source";

const SRC = join(__dirname, "../../src"), DOOR = "services/game.ts", PARTS = "services/game/";
/** what a file of src/ imports or exports from, or asks for with `import(…)`, as paths in src/ */
function from(file: string): string[] {
  const code = stripComments(readFileSync(join(SRC, file), "utf8"));
  return [...code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.[^"?]+)"/g)].map((m) => relative(SRC, join(SRC, dirname(file), m[1].replace(/\.ts$/, "") + ".ts")).replace(/\\/g, "/"));
}
const files = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/")).filter((f) => f.endsWith(".ts"));
const parts = files.filter((f) => f.startsWith(PARTS));

describe("the parts of services/game.ts", () => {
  it("are imported through it", () => {
    expect(parts.length, "the parts are found").toBeGreaterThan(0);
    expect(files.filter((f) => f !== DOOR && !parts.includes(f) && from(f).some((x) => x.startsWith(PARTS))), "import it from services/game").toEqual([]);
  });

  it("hold all of it: the door has nothing of its own", () => {
    const own = stripComments(readFileSync(join(SRC, DOOR), "utf8")).split("\n").filter((l) => l.trim() && !/^export \{ [^}]+ \} from "\.\/game\/\w+";$/.test(l.trim()));
    expect(own, "put it into a part of services/game/").toEqual([]);
  });

  it("import one another one way", () => {
    const circles: string[] = [], done = new Set<string>();
    const visit = (f: string, path: string[]): void => {
      if (path.includes(f)) circles.push([...path.slice(path.indexOf(f)), f].join(" → "));
      if (path.includes(f) || done.has(f)) return;
      for (const x of from(f)) if (x === DOOR || parts.includes(x)) visit(x, [...path, f]);
      done.add(f);
    };
    [DOOR, ...parts].forEach((f) => visit(f, []));
    expect(circles).toEqual([]);
  });

  // the demo and the owner's practice play for nothing: what they do is counted on the page alone
  it("have no way to the server where the money is made up", () => {
    for (const f of ["demo", "madeUp"]) {
      const code = stripComments(readFileSync(join(SRC, PARTS, f + ".ts"), "utf8"));
      expect(from(PARTS + f + ".ts"), `${f}.ts pays for something`).not.toContain(PARTS + "requests.ts");
      const api = [...code.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"\.\.\/api"/g)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(" as ")[0]));
      expect(api.length, `the imports of ${f}.ts are read`).toBeGreaterThan(0);
      expect(api.filter((x) => ["call", "once", "photo", "apiUrl"].includes(x)), `${f}.ts asks the server`).toEqual([]);
      expect(code.match(/import \*|\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\b/g) ?? [], `${f}.ts asks the server past api.ts`).toEqual([]);
    }
  });
});
