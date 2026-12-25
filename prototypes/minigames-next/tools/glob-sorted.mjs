// `glob` for AssetPack with its files in one fixed order (tools/glob-hook.mjs puts it in place). AssetPack lists an
// atlas's pictures with glob, whose order is the folder's: alphabetical on Windows, any on Linux. The packer keeps
// that order among pictures of the same size, so the same pictures made different atlas pages on the two systems.
// The packer lays them down one after another, so the reels' sheets go the longest first: by name they left a tenth of the graphics memory empty (92 MB instead of 81).
import fs from "node:fs";
import { glob as walk } from "glob";

export * from "glob";
/** the longer side of a PNG, out of its first bytes */
function side(file) {
  const head = Buffer.alloc(24), f = fs.openSync(file, "r");
  fs.readSync(f, head, 0, 24, 0);
  fs.closeSync(f);
  return Math.max(head.readUInt32BE(16), head.readUInt32BE(20));
}
export const glob = async (pattern, options) => {
  const files = (await walk(pattern, options)).sort();
  if (!files.length || !files.every((f) => /[\\/]reels\{m\}[\\/].*\{tps\}[\\/].*\.png$/.test(String(f)))) return files;
  const long = new Map(files.map((f) => [f, side(f)]));
  return files.sort((a, b) => long.get(b) - long.get(a));
};
