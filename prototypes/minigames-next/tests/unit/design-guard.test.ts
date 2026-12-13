// The design system is the single source (SPEC §3): colours, font names and timings live in src/design/ only.
// Any other file that writes a colour or a font family by hand fails here.
import { describe, expect, it } from "vitest";

const src = import.meta.glob("../../src/**/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const outside = Object.entries(src).filter(([p]) => !p.includes("/src/design/"));
const strip = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

describe("design system guard", () => {
  it("found the sources", () => expect(outside.length).toBeGreaterThan(20));
  it("no colour literals outside design/", () => {
    const bad: string[] = [];
    for (const [p, s] of outside) {
      const code = strip(s);
      for (const m of code.matchAll(/0x[0-9a-fA-F]{6}\b|["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(\s*\d/g)) bad.push(`${p}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
  it("no font names outside design/", () => {
    const bad: string[] = [];
    for (const [p, s] of outside) for (const m of strip(s).matchAll(/Unbounded|Manrope|Cairo/g)) bad.push(`${p}: ${m[0]}`);
    expect(bad).toEqual([]);
  });
});
