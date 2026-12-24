// The demo build on a port of its own, for the checks of a scene the bot's build has not got yet («Барабаны», tools/asset-list.ts LAZY):
// built from this source (its pictures too, when they are not there) and served by Vite as `npm run preview` does.
// The workers of a run share one build: the first of them that needs it makes it, the others wait. Each making its own, they packed the
// pictures into one folder at once and broke each other's (CI 2026-12-25).
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { preview } from "vite";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), OUT = "dist-reels";
/** the run's own mark (playwright.bot.config.ts): the workers of one run have the same, those that come after a failure too */
const LOCK = join(ROOT, `${OUT}-run`, process.env.REELS_RUN ?? String(process.ppid)), DONE = join(LOCK, "done"), FAILED = join(LOCK, "failed");
let up: Promise<string> | null = null;

const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: ROOT, maxBuffer: 1 << 26 });
/** true for the one who has to build */
function first(): boolean {
  mkdirSync(join(ROOT, `${OUT}-run`), { recursive: true });
  try {
    mkdirSync(LOCK);
    return true;
  } catch {
    return false;
  }
}
async function build(): Promise<void> {
  if (process.env.REELS_BUILT) return;
  if (!first()) {
    while (!existsSync(DONE)) {
      if (existsSync(FAILED)) throw new Error("the build of the reels has failed in another worker: its own test says why");
      await new Promise((r) => setTimeout(r, 500));
    }
    return;
  }
  try {
    if (!existsSync(join(ROOT, "asset-list.json"))) await run("tools/build-assets.mjs");
    rmSync(join(ROOT, OUT), { recursive: true, force: true });
    await run("node_modules/vite/bin/vite.js", "build", "--outDir", OUT);
    writeFileSync(DONE, "");
  } catch (e) {
    writeFileSync(FAILED, "");
    throw e;
  }
}
async function serve(): Promise<string> {
  await build();
  const server = await preview({ root: ROOT, configFile: false, base: "./", build: { outDir: OUT }, preview: { host: "127.0.0.1", port: 0 } });
  return server.resolvedUrls!.local[0];
}
/** Its address; the first call of a run builds it (about a minute on a slow machine). */
export const demo = (): Promise<string> => (up ??= serve());
