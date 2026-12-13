// Playwright: scenarios against the BUILT game (vite preview on 5181; `npm run build` first). A real GPU is not
// guaranteed here, so the checks are about layout, texts, errors and memory, not frame times (those come from the
// telemetry panel on the phones). PW_CHROME may point at an already installed Chromium to avoid a download.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PW_BASE ?? "http://127.0.0.1:5181/",
    launchOptions: { executablePath: process.env.PW_CHROME || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-precise-memory-info", "--js-flags=--expose-gc"] },
    deviceScaleFactor: 1,
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  snapshotPathTemplate: "tests/e2e/keyframes/{arg}{ext}",
});
