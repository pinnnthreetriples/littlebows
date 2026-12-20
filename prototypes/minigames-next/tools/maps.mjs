// The bot build's source maps (vite.config.ts: sourcemap "hidden") leave the build: `node tools/maps.mjs dist-bot dist-maps`
// moves every *.map into dist-maps/ (the same paths), so the server never has them; CI sends them to Sentry on a merge
// to main (.github/workflows/sentry-maps.yml). A shipped script that still names its map stops the build.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const [from = "dist-bot", to = "dist-maps"] = process.argv.slice(2);

function* files(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else yield p;
  }
}

rmSync(to, { recursive: true, force: true });
let moved = 0;
for (const f of [...files(from)]) {
  if (f.endsWith(".map")) {
    const dest = join(to, relative(from, f));
    mkdirSync(dirname(dest), { recursive: true });
    renameSync(f, dest);
    moved++;
  } else if (f.endsWith(".js") && readFileSync(f, "utf8").includes("sourceMappingURL")) {
    console.error(`maps: ${f} names its source map`);
    process.exit(1);
  }
}
console.log(`maps: ${moved} source maps moved to ${to}/`);
