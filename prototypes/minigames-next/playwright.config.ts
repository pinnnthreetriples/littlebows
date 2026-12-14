// Playwright: scenarios against the BUILT game (vite preview on 5181; `npm run build` first). The checks are about
// layout, texts, errors and memory, not frame times (those come from the telemetry panel on the phones).
// Drawing: the machine's GPU (Direct3D 11; ~60 fps on the laptop's Intel Iris Xe, tests run several times faster).
// PW_SOFT=1 draws in software (SwiftShader, ~4-14 fps) for a machine without a usable GPU.
// PW_CHROME may point at an already installed Chromium to avoid a download.
import { defineConfig } from "@playwright/test";
// @ts-expect-error a plain .mjs module shared with the film scripts
import { GL_ARGS } from "./tools/gl.mjs";

const GL: string[] = GL_ARGS;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/gpu-setup.ts",
  timeout: 180_000,
  // one at a time by default (memory and frame checks need the machine alone); PW_WORKERS for the window matrix
  workers: Number(process.env.PW_WORKERS) || 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PW_BASE ?? "http://127.0.0.1:5181/",
    launchOptions: { executablePath: process.env.PW_CHROME || undefined, args: [...GL, "--enable-precise-memory-info", "--js-flags=--expose-gc"] },
    deviceScaleFactor: 1,
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  snapshotPathTemplate: "tests/e2e/keyframes/{arg}{ext}",
});
