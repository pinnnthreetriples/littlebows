// `glob` for AssetPack with its files in one fixed order (tools/glob-hook.mjs puts it in place). AssetPack lists an
// atlas's pictures with glob, whose order is the folder's: alphabetical on Windows, any on Linux. The packer keeps
// that order among pictures of the same size, so the same pictures made different atlas pages on the two systems.
import { glob as walk } from "glob";

export * from "glob";
export const glob = async (pattern, options) => (await walk(pattern, options)).sort();
