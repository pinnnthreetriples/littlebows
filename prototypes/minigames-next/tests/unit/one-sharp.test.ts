// The picture build (tools/build-assets.mjs) and AssetPack must load ONE sharp. Two versions in one process each bring
// their own libvips-42.dll; Windows keeps the first one loaded for both, and the second sharp then fails on it
// («colourspace: parameter space not set», 2026-12-21, sharp 0.35.6 beside AssetPack's 0.34.5). Linux did not show it.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const versionOf = (dir: string): string => JSON.parse(fs.readFileSync(path.join(root, dir, "package.json"), "utf8")).version;

describe("the picture build", () => {
  it("shares its sharp with AssetPack", () => {
    const own = path.join("node_modules", "@assetpack", "core", "node_modules", "sharp");
    const packers = fs.existsSync(path.join(root, own)) ? versionOf(own) : versionOf(path.join("node_modules", "sharp"));
    expect(versionOf(path.join("node_modules", "sharp"))).toBe(packers);
  });
});
