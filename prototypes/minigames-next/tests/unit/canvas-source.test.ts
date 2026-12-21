// A canvas drawn before its texture source is made keeps what was drawn at any resolution (src/ui/pixi/canvasSource.ts),
// and no other code makes a CanvasSource of its own: the size Pixi sets on it wipes the canvas at a resolution like 1.875.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { canvasSource } from "../../src/ui/pixi/canvasSource";

const SRC = join(__dirname, "../../src");
// pages drawn only after their source is made, and the one place that makes the rest
const ALLOWED = new Set(["ui/pixi/canvasSource.ts", "ui/pixi/atlas.ts", "ui/intro/lit.ts"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

describe("canvas sources", () => {
  it("leave the canvas's size alone at a fractional resolution", () => {
    let sets = 0;
    const cv = { width: 1000, height: 192 } as unknown as HTMLCanvasElement;
    const watched = new Proxy(cv, { set: (t, k, v) => ((sets += k === "width" || k === "height" ? 1 : 0), Reflect.set(t, k, v)) });
    const s = canvasSource(watched, 1.875);
    expect(sets).toBe(0);
    expect([s.pixelWidth, s.pixelHeight, s.resolution]).toEqual([1000, 192, 1.875]);
    expect(s.width).toBeCloseTo(1000 / 1.875);
  });

  it("are made only by canvasSource", () => {
    const bad = walk(SRC)
      .map((p) => relative(SRC, p).replaceAll("\\", "/"))
      .filter((p) => !ALLOWED.has(p) && /new CanvasSource\(/.test(readFileSync(join(SRC, p), "utf8")));
    expect(bad).toEqual([]);
  });
});
