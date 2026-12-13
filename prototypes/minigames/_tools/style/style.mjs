// node style.mjs <gameRoot> [--save file] [--check file]
// Lints every .css of the game outside ds/ with stylelint.config.mjs and prints: errors (raw colours), a table property -> count of
// warnings, and the counts per file. --save writes the table to a file (the baseline); --check fails when a count went UP against it.
// Exit 1 on any error (raw colour), on a failing --check, or on a CSS that does not parse.
import path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const DEV = process.env.LB_DEVTOOLS || "C:/Users/pnj/AppData/Local/Temp/claude/s/084350049197/scratchpad/devtools";
const stylelint = (await import(pathToFileURL(createRequire(path.join(DEV, "package.json")).resolve("stylelint")).href)).default;
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const val = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const root = path.resolve(args[0] || ".");
const res = await stylelint.lint({
  cwd: root,
  files: ["**/*.css"],
  ignorePattern: ["ds/**", "_tools/**", "node_modules/**", "snd-demo/**", "report/**", "plan/**", "redesign/**"],
  configFile: path.join(here, "stylelint.config.mjs"),
  allowEmptyInput: true,
});
const byProp = {},
  byFile = {},
  errors = [],
  broken = [];
let nWarn = 0;
for (const r of res.results) {
  const rel = path.relative(root, r.source).replaceAll("\\", "/");
  for (const w of r.warnings) {
    if (w.rule === "CssSyntaxError" || !w.rule) {
      broken.push(`${rel}:${w.line} ${w.text}`);
      continue;
    }
    if (w.severity === "error") {
      errors.push(`${rel}:${w.line} ${w.text.replace(/\s*\(.*\)$/, "")}`);
      continue;
    }
    nWarn++;
    const m = /^raw ([\w-]+):/.exec(w.text);
    const prop = m ? m[1] : w.rule === "declaration-no-important" ? "!important" : w.rule;
    const key = /^(transition|animation)(-|$)/.test(prop) ? "duration" : prop === "backdrop-filter" || prop === "filter" ? "drop-shadow" : prop;
    byProp[key] = (byProp[key] || 0) + 1;
    (byFile[rel] ??= {})[key] = (byFile[rel][key] || 0) + 1;
  }
}
const files = res.results.length;
const lines = [];
lines.push(`style summary of ${root} (${files} css files outside ds/)`);
lines.push(`ERRORS (raw colours): ${errors.length}   WARNINGS: ${nWarn}   unparsable: ${broken.length}`);
lines.push("", "property           count");
for (const k of ["font-size", "border-radius", "box-shadow", "drop-shadow", "z-index", "duration", "!important"])
  lines.push(`${k.padEnd(18)} ${String(byProp[k] || 0).padStart(5)}`);
lines.push(`${"raw colours".padEnd(18)} ${String(errors.length).padStart(5)}`);
const top = Object.entries(byFile)
  .map(([f, o]) => [f, Object.values(o).reduce((a, b) => a + b, 0), o])
  .sort((a, b) => b[1] - a[1]);
lines.push("", "per file (warnings, worst first):");
for (const [f, n, o] of top) lines.push(`${String(n).padStart(5)}  ${f}  ${Object.entries(o).map(([k, v]) => `${k}:${v}`).join(" ")}`);
const colourFiles = {};
for (const e of errors) colourFiles[e.split(":")[0]] = (colourFiles[e.split(":")[0]] || 0) + 1;
lines.push("", "raw colours per file:");
for (const [f, n] of Object.entries(colourFiles).sort((a, b) => b[1] - a[1])) lines.push(`${String(n).padStart(5)}  ${f}`);
if (broken.length) lines.push("", "unparsable:", ...broken.slice(0, 20));
const text = lines.join("\n");
console.log(text);
const save = val("--save");
if (save) {
  const table = ["font-size", "border-radius", "box-shadow", "drop-shadow", "z-index", "duration", "!important"].map((k) => `${k} ${byProp[k] || 0}`);
  writeFileSync(save, `# written by _tools/style/style.mjs --save; the lines "name count" are read by --check\n${table.join("\n")}\nraw-colours ${errors.length}\n\n${text}\n`);
  console.log("\nsaved", save);
}
let code = errors.length || broken.length ? 1 : 0;
const chk = val("--check");
if (chk) {
  const base = Object.fromEntries(
    readFileSync(chk, "utf8")
      .split("\n")
      .map((l) => /^(\S+) (\d+)$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], +m[2]]),
  );
  const now = { ...Object.fromEntries(Object.keys(base).map((k) => [k, byProp[k] || 0])), "raw-colours": errors.length };
  const up = Object.keys(base).filter((k) => (now[k] ?? 0) > base[k]);
  console.log(up.length ? `\nCHECK FAILED, went up: ${up.map((k) => `${k} ${base[k]} -> ${now[k]}`).join(", ")}` : "\ncheck ok: nothing went up against " + chk);
  if (up.length) code = 1;
}
process.exit(code);
