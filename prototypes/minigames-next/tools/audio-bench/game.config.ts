// The whole game with its sound, two builds in turn (docs/AUDIO-BENCHMARK.md):
//   BEFORE=<game folder with dist-bot> TIMES=5 [CPU=4] [NET=slow] npx playwright test -c tools/audio-bench/game.config.ts
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
// @ts-expect-error a plain .mjs module shared with the film scripts
import { GL_ARGS } from "../gl.mjs";

const NOW = new URL("../..", import.meta.url), BEFORE = process.env.BEFORE;
if (!BEFORE) throw new Error("BEFORE=<the folder of the game to compare with>, with its dist-bot built");
const serve = (cwd: string, port: number) => ({ command: "node tests/bot/serve.mjs", cwd, url: `http://127.0.0.1:${port}/`, env: { BOT_PORT: String(port) }, reuseExistingServer: false });

export default defineConfig({
  testDir: ".", testMatch: "game.measure.ts", timeout: 300_000, expect: { timeout: 60_000 }, workers: 1, maxFailures: 1, reporter: "line", outputDir: "../../test-results/audio-bench",
  webServer: [serve(resolve(BEFORE), 5191), serve(fileURLToPath(NOW), 5192)],
  use: {
    actionTimeout: 90_000, navigationTimeout: 150_000,
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    launchOptions: { executablePath: process.env.PW_CHROME || undefined, args: [...(GL_ARGS as string[]), "--enable-precise-memory-info", "--js-flags=--expose-gc", "--mute-audio"] },
  },
});
