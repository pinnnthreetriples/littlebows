// The demo build on a port of its own, for the checks of a scene the bot's build has not got yet («Барабаны», tools/asset-list.ts LAZY):
// built from this source once a worker, each into a folder of its own (its pictures too, when they are not there), served by Vite as `npm run
// preview` does.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), OUT = `dist-reels-${process.env.TEST_PARALLEL_INDEX ?? 0}`;
let up: Promise<string> | null = null;

async function serve(): Promise<string> {
  const run = (...args: string[]): void => void execFileSync(process.execPath, args, { cwd: ROOT, stdio: "ignore" });
  if (!existsSync(join(ROOT, "asset-list.json"))) run("tools/build-assets.mjs");
  // --bypass-lock: Vite lets one build of a project run at a time; the other workers' go into other folders
  if (!process.env.REELS_BUILT) run("node_modules/vite/bin/vite.js", "build", "--outDir", OUT, "--bypass-lock");
  const server = await preview({ root: ROOT, configFile: false, base: "./", build: { outDir: OUT }, preview: { host: "127.0.0.1", port: 0 } });
  return server.resolvedUrls!.local[0];
}
/** Its address; the first call builds it (about a minute on a slow machine). */
export const demo = (): Promise<string> => (up ??= serve());
