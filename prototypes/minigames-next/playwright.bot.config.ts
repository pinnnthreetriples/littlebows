// Playwright: the PRODUCTION build (`npm run build:bot` → dist-bot/, no demo) behind the bot's routes
// (tests/bot/serve.mjs), with a fake Telegram and the server mocked per test (tests/bot/tg.ts). Real time (no fast
// clock): several checks are about retry delays. Same GPU flags as playwright.config.ts (PW_SOFT=1: software).
import { defineConfig } from "@playwright/test";
// @ts-expect-error a plain .mjs module shared with the film scripts
import { GL_ARGS } from "./tools/gl.mjs";
import { LONG_TESTS } from "./tests/bot/deal";

const GL: string[] = GL_ARGS;
const PORT = Number(process.env.BOT_PORT) || 5185;

export default defineConfig({
  testDir: "tests/bot",
  timeout: 120_000,
  fullyParallel: true,
  // one test left alone in a file would leave out all the others, and the machines without it would be green with none
  forbidOnly: !!process.env.CI,
  workers: Number(process.env.PW_WORKERS) || 2,
  reporter: [["list"], ["./tests/bot/deal.ts"]],
  // The same tests in two lists, one after the other: in the order of the files a long test came last, and a machine waited for it
  // alone for up to half a minute.
  projects: [
    { name: "long", grep: LONG_TESTS },
    { name: "rest", grepInvert: LONG_TESTS },
  ],
  webServer: {
    command: "node tests/bot/serve.mjs",
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    env: { BOT_PORT: String(PORT) },
    stdout: "pipe",
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    launchOptions: { executablePath: process.env.PW_CHROME || undefined, args: [...GL, "--enable-precise-memory-info", "--js-flags=--expose-gc"] },
    deviceScaleFactor: 1,
    viewport: { width: 390, height: 844 },
    // a failed test keeps its trace and a picture of its end (CI uploads test-results/ when a shard fails). With PW_FPS the trace is
    // without a film: the canvas is empty until the last picture is taken (tests/bot/tg.ts `unseen`). For a film run the test without it
    trace: { mode: "retain-on-failure", screenshots: !process.env.PW_FPS },
    screenshot: "only-on-failure",
  },
});
