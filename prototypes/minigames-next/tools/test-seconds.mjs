// Writes tests/bot/seconds.json: how long each test of tests/bot took on GitHub, by which tests/bot/deal.ts deals them to the machines.
//   node tools/test-seconds.mjs <run id> [<run id> …]     the middle one of the runs given (three are steadier than one)
// Needs `gh`, signed in. Worth doing when one machine works much longer than the others; a wrong number only makes the deal uneven.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPO = "repos/pinnnthreetriples/littlebows";
const gh = (path) => execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 1 << 28 });
// «  ✓  12 [long] › tests/bot/pay.spec.ts:154:3 › the title @demo (15.2s)», the mark is not part of the name
const LINE = /✓\s+\d+ (?:\[\w+\] › )?tests\/bot\/(\S+?):\d+:\d+ › (.*?)(?: @\w+)* \(([\d.]+)(ms|s|m)\)\s*$/gm;
const UNIT = { ms: 0.001, s: 1, m: 60 };

const took = new Map();
for (const run of process.argv.slice(2)) {
  const { jobs } = JSON.parse(gh(`${REPO}/actions/runs/${run}/jobs?per_page=100`));
  for (const job of jobs.filter((j) => j.name.startsWith("game-bot") && j.conclusion === "success"))
    for (const [, file, title, n, unit] of gh(`${REPO}/actions/jobs/${job.id}/logs`).matchAll(LINE)) {
      const name = `${file} › ${title}`;
      took.set(name, [...(took.get(name) ?? []), n * UNIT[unit]]);
    }
}
if (!took.size) throw new Error("no finished tests in the logs of these runs: node tools/test-seconds.mjs <run id> …");
const middle = (v) => v.sort((a, b) => a - b)[v.length >> 1];
const seconds = Object.fromEntries([...took].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, v]) => [name, Math.round(middle(v))]));
writeFileSync(fileURLToPath(new URL("../tests/bot/seconds.json", import.meta.url)), JSON.stringify(seconds, null, 1) + "\n");
console.log(`${took.size} tests, ${Math.round(Object.values(seconds).reduce((a, b) => a + b, 0) / 60)} minutes`);
