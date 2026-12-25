import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error a plain .mjs tool without types
import { measure, START_BUNDLES } from "../../tools/size-budget.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-size-"));
const put = (file: string, bytes: number): void => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), "x".repeat(bytes));
};
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("size budget", () => {
  // a build: the entry imports a chunk, the page preloads the renderer (which imports a helper), a lazy piece is apart
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"),
    '<script type="module" crossorigin src="./assets/main-A.js"></script><link rel="modulepreload" crossorigin href="./assets/gl-B.js">');
  fs.writeFileSync(path.join(dir, "assets/main-A.js"), 'import{a}from"./rt-C.js";const l=()=>import("./lazy-D.js");');
  put("assets/main-A.js.br", 1024);
  fs.writeFileSync(path.join(dir, "assets/gl-B.js"), 'import"./help-E.js";');
  put("assets/rt-C.js", 2048);
  put("assets/help-E.js", 512);
  put("assets/lazy-D.js", 100_000);
  for (const b of START_BUNDLES) {
    put(`assets/${b}/${b}-aaaaaaaaaa.webp`, 1024); // 1x: not counted, the 2x one is
    put(`assets/${b}/${b}-bbbbbbbbbb@2x.webp`, 2048);
    put(`assets/${b}/solo-cccccccccc.webp`, 1024); // only one file: counted
  }
  put("assets/room/room-dddddddddd@2x.webp", 100_000); // a later bundle: not counted

  it("counts the entry, its static imports and the preloads, not the lazy pieces", () => {
    const got = measure(dir);
    expect(got.main).toBe(1);
    expect(got.scripts).toEqual(["gl-B.js", "help-E.js", "main-A.js", "rt-C.js"]);
    expect(got.js).toBe(Math.round(((1024 + 20 + 2048 + 512) / 1024) * 10) / 10);
  });

  it("counts the start's pictures at 2x, each picture once", () => {
    expect(measure(dir).pictures).toBe(START_BUNDLES.length * 3);
  });

  it("counts what every sheet takes unpacked, at its sharpest", () => {
    const sheet = (file: string, w: number, h: number) => fs.writeFileSync(path.join(dir, "assets", file), JSON.stringify({ meta: { size: { w, h } } }));
    sheet("room/room-0-dddddddddd@2x.webp.json", 1024, 512);
    sheet("room/room-1-eeeeeeeeee@2x.webp.json", 512, 512);
    sheet("room/room-0-ffffffffff.webp.json", 512, 256); // the 1x one is another phone's
    expect(measure(dir).sheets).toBe(3);
  });
});
