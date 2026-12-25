// node tools/size-budget.mjs <build dir>   : what a phone downloads before the home is ready stays under its budget (CI, job `game`)
// Counted from the build itself, no browser: every byte as the bot sends it (the .br copy when there is one).
//  - main: the entry script;
//  - js: the entry, every script it imports statically and every one index.html preloads (the renderer), transitively;
//  - pictures: the bundles the start waits for (main.ts: core, wheel, home), at their sharpest (@2x, the High level),
//    each with its atlas JSON. The fonts are not counted: fixed files of @fontsource, not changed by our code.
// And what the pictures take once they are unpacked: `sheets`, every page of every sheet at its sharpest, 4 bytes a pixel, empty places too.
// A budget is the size measured when it was set plus a small margin (below). Raise it only on purpose, in its own
// commit that says what grew and why; never to let a change through unnoticed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// KiB, as the bot sends them (brotli). Measured 2026-12-20 on main 27fe0246: main 238.9, js 282.9; the pictures 2026-12-23, once the
// turbo's left the start (a bundle of their own): 2059.5.
// Margin: about 3 % for the scripts (one small feature), about 2 % for the pictures (one more picture is a decision).
// `sheets` in MiB: 195.2 on 2026-12-25, once the loose ones were packed closer (tools/pack-tight.mjs; 239.9 before), and about 2 %.
export const BUDGET = { main: 246, js: 291, pictures: 2100, sheets: 199 };
/** the bundles main.ts loads before the home (acquire before `root("home")`) */
export const START_BUNDLES = ["core", "wheel", "home"];

const sent = (file) => fs.statSync(fs.existsSync(file + ".br") ? file + ".br" : file).size;
const IMPORT = /(?:\bfrom|\bimport)\s*["'](\.\/[^"']+\.js)["']/g;

/** the scripts reached from `start` through static imports (dynamic `import()` is a later piece, not counted) */
function staticGraph(assets, start) {
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const code = fs.readFileSync(path.join(assets, name), "utf8");
    for (const m of code.matchAll(IMPORT)) visit(path.posix.normalize(m[1]));
  };
  start.forEach(visit);
  return seen;
}

export function measure(dir) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const entry = /<script type="module"[^>]*src="\.\/assets\/([^"]+)"/.exec(html)?.[1];
  if (!entry) throw new Error("no entry script in index.html");
  const preloads = [...html.matchAll(/rel="modulepreload"[^>]*href="\.\/assets\/([^"]+)"/g)].map((m) => m[1]);
  const assets = path.join(dir, "assets");
  const js = [...staticGraph(assets, [entry, ...preloads])];
  let pictures = 0;
  for (const bundle of START_BUNDLES) {
    const files = fs.readdirSync(path.join(assets, bundle)).filter((f) => !/\.(br|gz)$/.test(f));
    // a picture's files: "<name>-<hash>[@2x].<ext>"; its 2x one when it has one, else its only one
    const key = (f) => f.replace(/-[\w]{10}(@2x)?\./, ".");
    const has2x = new Set(files.filter((f) => f.includes("@2x")).map(key));
    for (const f of files) if (f.includes("@2x") || !has2x.has(key(f))) pictures += sent(path.join(assets, bundle, f));
  }
  let sheets = 0;
  for (const f of fs.readdirSync(assets, { recursive: true }).filter((f) => f.endsWith("@2x.webp.json"))) {
    const { w, h } = JSON.parse(fs.readFileSync(path.join(assets, f), "utf8")).meta.size;
    sheets += (w * h * 4) / 1024;
  }
  const kib = (n) => Math.round((n / 1024) * 10) / 10;
  return {
    main: kib(sent(path.join(assets, entry))),
    js: kib(js.reduce((s, f) => s + sent(path.join(assets, f)), 0)),
    pictures: kib(pictures),
    sheets: kib(sheets), // MiB (it is summed in KiB)
    scripts: js.sort(),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? "dist-bot");
  const got = measure(dir);
  let over = false;
  console.log("before the home is ready (KiB, as sent), and all the sheets unpacked (MiB):");
  for (const key of Object.keys(BUDGET)) {
    const bad = got[key] > BUDGET[key];
    over ||= bad;
    console.log(`  ${key.padEnd(9)} ${String(got[key]).padStart(7)} / ${BUDGET[key]}${bad ? "  OVER BUDGET" : ""}`);
  }
  console.log(`  scripts: ${got.scripts.join(", ")}`);
  if (over) {
    console.error("The game grew past its size budget (tools/size-budget.mjs). Make it smaller, or raise the budget in its own commit that says why.");
    process.exit(1);
  }
}
