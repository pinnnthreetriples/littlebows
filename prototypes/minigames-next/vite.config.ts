import { defineConfig, type Plugin } from "vite";
import { assetListPlugin } from "./tools/asset-list";
import { bootPage } from "./tools/boot-page";
import { chunkName, isOwnerFile, ownerChunk } from "./tools/owner-chunk";

// The pieces of the renderer Pixi imports by itself once the app starts (the WebGL renderer and the browser's
// extensions, with what they import): named in the page as modulepreload, so the browser fetches them alongside the
// main script instead of one after another behind it, while the screen is still empty.
function preloadRenderer(): Plugin {
  return {
    name: "lb-preload-renderer",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return [];
        const want = new Set<string>();
        const add = (file: string): void => {
          const c = bundle[file];
          if (want.has(file) || !c || c.type !== "chunk" || c.isEntry) return;
          want.add(file);
          c.imports.forEach(add);
        };
        for (const c of Object.values(bundle)) if (c.type === "chunk" && (c.name === "WebGLRenderer" || c.name === "browserAll")) add(c.fileName);
        return [...want].sort().map((f) => ({ tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: `./${f}` }, injectTo: "head" as const }));
      },
    },
  };
}

// base "./": the stand serves the build under /proto/<hash>/next/, so every address is relative.
// target: old Android WebView (Chrome 79) and iOS 14 WKWebView; checked on the owner's Huawei.
// mode "bot" (`npm run build:bot`): the game page only, without the lab and fx tool pages; the owner's part apart (owner-chunk).
// preserveSymlinks: a worktree's node_modules is often a junction to another worktree's; followed, its path gets into the
// names of the files, and the same source gives other names than on CI.
export default defineConfig(({ mode }) => ({
  base: "./",
  resolve: { preserveSymlinks: true },
  plugins: [preloadRenderer(), assetListPlugin(mode === "bot"), bootPage(), ...(mode === "bot" ? [ownerChunk()] : [])],
  build: {
    target: ["chrome79", "safari14"],
    // the bot build: maps for Sentry, named by no script (no sourceMappingURL); tools/maps.mjs takes them out of dist-bot
    sourcemap: mode === "bot" ? "hidden" : false,
    outDir: "dist",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    modulePreload: { resolveDependencies: (_file: string, deps: string[]) => deps.filter((d) => !isOwnerFile(d)) },
    rollupOptions: mode === "bot"
      ? { input: { main: "index.html" }, output: { chunkFileNames: chunkName } }
      : { input: { main: "index.html", lab: "lab.html", fx: "fx.html" } },
  },
  // the asset build swaps these folders; a watcher holding them would block it on Windows
  server: { host: "127.0.0.1", port: 5180, strictPort: true, watch: { ignored: ["**/raw-assets/**", "**/trash/**", "**/.assetpack/**"] } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
}) as never);
