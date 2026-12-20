// The owner's part of the bot's build (src/screens/owner.ts) goes to its own folder, owner/, apart from the public assets/:
// the server gives it only to an admin, by a signed address (src/shop_bot/webapp/owner_js.py). An import cannot carry a
// header, so the key stands in the address: services/owner.ts asks for it, and here the build's import takes it.
// Nothing but that import may lead to the file: no preload, no second file.
import type { Plugin } from "vite";

const ENTRY = "/src/screens/owner.ts";
export const isOwnerFile = (file: string): boolean => file.startsWith("owner/");
export const chunkName = (c: { facadeModuleId?: string | null }): string =>
  (c.facadeModuleId ?? "").replace(/\\/g, "/").endsWith(ENTRY) ? "owner/[name]-[hash].js" : "assets/[name]-[hash].js";

const IMPORT = /import\((["'`])\.\.\/(owner\/[\w-]+\.js)\1\)/g;
/** The same import by the address with the key. The address is the page's own (its version is in it), so the owner's file
 *  shares the modules the page runs. */
export const signImport = (code: string): string =>
  code.replace(IMPORT, (_m, _q, file: string) => `import(new URL("${file}",document.baseURI)+"?k="+globalThis.lbOwnerKey)`);

export function ownerChunk(): Plugin {
  return {
    name: "lb-owner-chunk",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        // its source map (the bot build makes hidden ones for Sentry: tools/maps.mjs) is not a second file
        const files = Object.keys(bundle).filter((f) => isOwnerFile(f) && !f.endsWith(".map"));
        if (files.length !== 1) this.error(`one owner's file is expected, got ${files.length}: ${files.join(", ")}`);
        let signed = 0;
        for (const c of Object.values(bundle)) {
          if (c.type !== "chunk" || isOwnerFile(c.fileName)) continue;
          const code = signImport(c.code);
          if (code !== c.code) signed++;
          c.code = code;
          if (code.includes(files[0].slice("owner/".length)) && !code.includes("lbOwnerKey")) this.error(`${c.fileName} names the owner's file without its key`);
        }
        if (!signed) this.error("no import of the owner's file was found to sign");
      },
    },
  };
}
