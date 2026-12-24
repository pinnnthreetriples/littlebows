// The demo build on a port of its own: the checks of the shows of «Барабаны» choose what a spin brings by its address (`?demo&reels=`), and the bot's build has no demo.
// Built from this source once a run (its pictures too, when they are not there), served by Vite as `npm run preview` does.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), OUT = "dist-reels";
let up: Promise<string> | null = null;

function build(): void {
  const run = (...args: string[]): void => void execFileSync(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
  if (!existsSync(join(ROOT, "asset-list.json"))) run("tools/build-assets.mjs");
  run("node_modules/vite/bin/vite.js", "build", "--outDir", OUT);
}
/** The workers of a run share the folders: the first to come builds, the others wait for it. Two builds at once took each other's
 *  files away, and a build under a page being served took the page's (CI 2026-12-24, three workers). The mark of it lies in
 *  Playwright's own folder, which every run begins with empty. */
async function built(): Promise<void> {
  const results = join(ROOT, "test-results"), lock = join(results, "reels-build"), done = join(lock, "done");
  mkdirSync(results, { recursive: true });
  while (!existsSync(done)) {
    try {
      mkdirSync(lock);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      await sleep(250);
      continue;
    }
    try {
      build();
      writeFileSync(done, "");
    } catch (e) {
      rmSync(lock, { recursive: true }); // the next to come tries again
      throw e;
    }
  }
}
async function serve(): Promise<string> {
  if (!process.env.REELS_BUILT) await built();
  const server = await preview({ root: ROOT, configFile: false, base: "./", build: { outDir: OUT }, preview: { host: "127.0.0.1", port: 0 } });
  return server.resolvedUrls!.local[0];
}
/** Its address; the first call of a run builds it (about a minute on a slow machine). */
export const demo = (): Promise<string> => (up ??= serve());
