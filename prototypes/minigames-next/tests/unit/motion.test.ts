// The game moves the same for everybody: the owner ruled out the system's «reduce motion» setting (2026-12-13, 2026-12-22).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../../src");

it("no code or style asks for the «reduce motion» setting", () => {
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|js|css|html)$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((f) => readFileSync(join(SRC, f), "utf8").includes("prefers-reduced-motion"))).toEqual([]);
});

// The quality level changes the resolution and the number of particles, never whether something moves (docs/CODE-RULES.md «Quality
// levels», owner 2026-12-22). Who asks for the level by its name can switch an animation off, so these files are listed; the
// numbers of `settings()` are free to use.
it("only these files ask which quality level it is", () => {
  const MAY = [
    "core/app.ts", "core/assets.ts", // the resolution
    "fx/textures.ts", "games/wheel/view.ts", // the size of drawn pictures, the wheel's blur copies
    "fx/portal.ts", // how many stars the tunnel has
    "lab/main.ts", "main.ts", "services/events.ts", "services/sentry.ts", // the lab, the reports
  ];
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => f.replaceAll("\\", "/"));
  const asks = files.filter((f) => /import \{[^}]*\bcurrent\b[^}]*\} from "[^"]*core\/quality"|import \{[^}]*\bcurrent\b[^}]*\} from "\.\/quality"/.test(readFileSync(join(SRC, f), "utf8")));
  expect(asks.sort()).toEqual(MAY.sort());
});
