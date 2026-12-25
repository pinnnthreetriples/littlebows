// The list of the game's pictures (asset-list.json, written by tools/build-assets.mjs beside public/, not in it) goes into
// the script itself as the module "virtual:lb-assets": the phone no longer waits for one more request before it may ask
// for a picture.
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";

const ID = "virtual:lb-assets";
/** Bundles of a scene the start knows nothing of: their list is a piece of its own ("virtual:lb-assets-lazy", core/assets.ts `lazyBundles`),
 *  and the bot's build, which does not open the scene yet, has neither the list nor the pictures (vite.config.ts). */
const LAZY_ID = "virtual:lb-assets-lazy";
export const LAZY = ["reels", "reelsTile"];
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

const PUBLIC = path.resolve(import.meta.dirname, "../public/assets");
/** Every file the bundles make the game fetch, as [1x, 2x] under assets/: the single pictures, and of each spritesheet
 * its WebP's JSON, the picture that JSON names and the same of its other pages. */
export function bundleFiles(list: AssetList, names: string[]): [string, string][] {
  const sheet = (file: string): string[] => {
    const { meta } = JSON.parse(readFileSync(path.join(PUBLIC, file), "utf8")) as { meta: { image: string; related_multi_packs?: string[] } };
    const beside = (name: string): string => path.posix.join(path.posix.dirname(file), name);
    return [file, beside(meta.image), ...(meta.related_multi_packs ?? []).flatMap((p) => sheet(beside(p)))];
  };
  const files = (src: string): string[] => (src.endsWith(".json") ? sheet(src) : [src]);
  return list.bundles.filter((b) => names.includes(b.name)).flatMap((b) => b.assets).flatMap((a) => {
    const src = (Array.isArray(a.src) ? a.src : [a.src]).filter((s) => s.includes(".webp"));
    const x2 = src.find((s) => s.includes("@2x")), x1 = src.find((s) => !s.includes("@2x"));
    if (!x1 || !x2) throw new Error(`no 1x and 2x WebP of ${[a.alias].flat()[0]} in ${FILE}`);
    const big = files(x2);
    return files(x1).map((f, i): [string, string] => [f, big[i]]);
  });
}

/** `bot`: the bot's build, whose folder leaves the lazy bundles' pictures out. */
export function assetListPlugin(bot = false): Plugin {
  let out = "";
  return {
    name: "lb-asset-list",
    configResolved: (c) => void (out = path.resolve(c.root, c.build.outDir)),
    resolveId: (id) => (id === ID || id === LAZY_ID ? "\0" + id : null),
    load(id) {
      if (id !== "\0" + ID && id !== "\0" + LAZY_ID) return null;
      this.addWatchFile(FILE);
      const lazy = id.endsWith(LAZY_ID);
      return `export default ${JSON.stringify({ bundles: assetList().bundles.filter((b) => LAZY.includes(b.name) === lazy) })};`;
    },
    async closeBundle() {
      // (not rmSync: on Windows Node 24 leaves a folder whose path has Russian letters, without a word)
      if (bot) for (const b of LAZY) await rm(path.join(out, "assets", b), { recursive: true, force: true });
    },
  };
}
