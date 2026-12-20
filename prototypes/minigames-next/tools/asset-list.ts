// The list of the game's pictures (asset-list.json, written by tools/build-assets.mjs beside public/, not in it) goes into
// the script itself as the module "virtual:lb-assets": the phone no longer waits for one more request before it may ask
// for a picture.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const ID = "virtual:lb-assets";
const FILE = path.resolve(import.meta.dirname, "../asset-list.json");

export interface AssetList { bundles: { name: string; assets: { alias: string | string[]; src: string | string[] }[] }[] }
export const assetList = (): AssetList => JSON.parse(readFileSync(FILE, "utf8")) as AssetList;

/** For a picture of the list: its 1x and 2x files, as the list names them (under assets/). */
export function picFiles(list: AssetList, name: string): [string, string] {
  for (const b of list.bundles)
    for (const a of b.assets) {
      const names = Array.isArray(a.alias) ? a.alias : [a.alias];
      if (!names.includes(name)) continue;
      const src = (Array.isArray(a.src) ? a.src : [a.src]).filter((s) => s.endsWith(".webp"));
      const x2 = src.find((s) => s.includes("@2x")), x1 = src.find((s) => !s.includes("@2x"));
      if (x1 && x2) return [x1, x2];
    }
  throw new Error(`no 1x and 2x WebP of ${name} in ${FILE}`);
}

export function assetListPlugin(): Plugin {
  return {
    name: "lb-asset-list",
    resolveId: (id) => (id === ID ? "\0" + ID : null),
    load(id) {
      if (id !== "\0" + ID) return null;
      this.addWatchFile(FILE);
      return `export default ${JSON.stringify(assetList())};`;
    },
  };
}
