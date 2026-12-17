// Node's module hook for tools/build-assets.mjs: AssetPack's `import { glob } from "glob"` gets tools/glob-sorted.mjs.
export async function resolve(specifier, context, next) {
  if (specifier === "glob" && context.parentURL?.includes("/@assetpack/")) {
    return { url: new URL("./glob-sorted.mjs", import.meta.url).href, shortCircuit: true };
  }
  return next(specifier, context);
}
