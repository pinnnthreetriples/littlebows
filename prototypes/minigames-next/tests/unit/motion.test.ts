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
