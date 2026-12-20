// Playwright: the load measurement (tests/perf/load.spec.ts) on the bot's build behind tests/perf/serve.mjs. One worker
// (the numbers must not share the machine), a phone-sized touch screen at DPR 2, the same GPU flags as the other runs.
import { defineConfig } from "@playwright/test";
// @ts-expect-error a plain .mjs module shared with the film scripts
import { GL_ARGS } from "./tools/gl.mjs";

const GL: string[] = GL_ARGS;
const PORT = Number(process.env.PERF_PORT) || 5186;

export default defineConfig({
  testDir: "tests/perf",
  timeout: 300_000,
  workers: 1,
  reporter: [["list"]],
  webServer: { command: "node tests/perf/serve.mjs", url: `http://127.0.0.1:${PORT}/next/`, reuseExistingServer: false, env: { PERF_PORT: String(PORT) }, stdout: "pipe" },
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    headless: false,
    launchOptions: { executablePath: process.env.PW_CHROME || undefined, args: [...GL, "--enable-precise-memory-info"] },
    deviceScaleFactor: 2,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  },
});
