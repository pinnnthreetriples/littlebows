// node tools/polish/jitter-report.mjs <before.json> <after.json> : prints the audit table (markdown rows)
import fs from "node:fs";
const [b, a] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
for (const sc of Object.keys(b)) {
  console.log(`\n### ${sc}`);
  console.log("| word | carried (px) | before | after |\n|---|---|---|---|");
  const after = Object.fromEntries((a[sc]?.rows ?? []).map((r) => [r.word, r]));
  for (const r of b[sc].rows) console.log(`| ${r.word} | ${r.range} | ${r.jitter} | ${after[r.word]?.jitter ?? "-"} |`);
}
