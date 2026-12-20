// tools/maps.mjs: the bot build's source maps leave dist-bot (the server never has them), and a shipped script that
// names its map stops the build.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const tool = path.resolve(__dirname, "../../tools/maps.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-maps-"));
const put = (file: string, text: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
const run = (from: string, to: string) => spawnSync(process.execPath, [tool, path.join(dir, from), path.join(dir, to)], { encoding: "utf8" });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("source maps out of the build", () => {
  it("moves every map, keeping its path, and leaves the scripts", () => {
    put("built/assets/main-A.js", "console.log(1)");
    put("built/assets/main-A.js.map", "{}");
    put("built/owner/owner-B.js.map", "{}");
    const r = run("built", "maps");
    expect(r.status).toBe(0);
    expect(fs.existsSync(path.join(dir, "built/assets/main-A.js"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "built/assets/main-A.js.map"))).toBe(false);
    expect(fs.readdirSync(path.join(dir, "maps/assets"))).toEqual(["main-A.js.map"]);
    expect(fs.readdirSync(path.join(dir, "maps/owner"))).toEqual(["owner-B.js.map"]);
  });

  it("a script that names its map stops the build", () => {
    put("named/assets/main-C.js", "console.log(1)\n//# sourceMappingURL=main-C.js.map");
    const r = run("named", "named-maps");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("names its source map");
  });
});
