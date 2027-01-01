// Playwright: the night's run on GitHub (.github/workflows/game-nightly.yml, `npm run e2e:night`): every spec of tests/e2e but
// the ones named here, so a new spec joins the night by itself. The machines there have no GPU: PW_SOFT=1.
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig(base, {
  testIgnore: [
    // pictures compared with, or made for, a GPU's drawing; `same-look` records two builds to compare by hand
    "**/{keyframes,shots,pay-shots,trio-shots,same-look}.spec.ts",
  ],
  // the built game (`pnpm run build` first)
  webServer: { command: "pnpm run preview", url: "http://127.0.0.1:5181/", reuseExistingServer: !process.env.CI },
  // the machine's time for one test, no promise of the game: the waits last four times longer than on the usual clock (PW_FAST 2, not 8)
  timeout: 360_000,
  // one stumble of a slow machine is not news: a failed test runs once more, with a trace, and only a second failure is red
  retries: 1,
  use: { trace: "on-first-retry" },
});
