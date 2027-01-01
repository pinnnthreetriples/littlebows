// The picture build (tools/build-assets.mjs) and AssetPack must load ONE sharp. Two versions in one process each bring
// their own libvips-42.dll; Windows keeps the first one loaded for both, and the second sharp then fails on it
// («colourspace: parameter space not set», 2026-12-21, sharp 0.35.6 beside AssetPack's 0.34.5). Linux did not show it.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const requireFromRoot = createRequire(path.join(root, "package.json"));

describe("the picture build", () => {
  it("shares its sharp with AssetPack", () => {
    let assetPackEntry: string;
    try {
      assetPackEntry = requireFromRoot.resolve("@assetpack/core");
    } catch {
      // Skipped when tools/only.mjs removes @assetpack/core on cached-pictures CI runs.
      return;
    }
    const requireFromAssetPack = createRequire(assetPackEntry);
    const rootSharp = fs.realpathSync(requireFromRoot.resolve("sharp"));
    const packerSharp = fs.realpathSync(requireFromAssetPack.resolve("sharp"));
    expect(rootSharp).toBe(packerSharp);
  });
});
