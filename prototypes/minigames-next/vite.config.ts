import { defineConfig } from "vite";

// base "./": the stand serves the build under /proto/<hash>/next/, so every address is relative.
// target: old Android WebView (Chrome 79) and iOS 14 WKWebView; checked on the owner's Huawei.
// mode "bot" (`npm run build:bot`): the game page only, without the lab and fx tool pages.
export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    target: ["chrome79", "safari14"],
    outDir: "dist",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: mode === "bot" ? { main: "index.html" } : { main: "index.html", lab: "lab.html", fx: "fx.html" } },
  },
  // the asset build swaps these folders; a watcher holding them would block it on Windows
  server: { host: "127.0.0.1", port: 5180, strictPort: true, watch: { ignored: ["**/raw-assets/**", "**/trash/**", "**/.assetpack/**"] } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
}) as never);
