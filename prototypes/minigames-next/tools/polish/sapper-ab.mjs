// Before and after side by side, run in turns so that the machine's noise falls on both: node tools/polish/sapper-ab.mjs <throttle> <runs> <urlBefore> <urlAfter>
import { execFileSync } from "node:child_process";
const [rate = "4", runs = "3", a = "http://127.0.0.1:5302/", b = "http://127.0.0.1:5301/"] = process.argv.slice(2);
const one = (url) => JSON.parse(execFileSync("node", ["tools/polish/sapper-perf.mjs", rate], { env: { ...process.env, PW_BASE: url, PERF_JSON: "1" }, encoding: "utf8", maxBuffer: 1 << 24 }).split("\n").find((l) => l.startsWith("JSON")).slice(4));
const all = { before: [], after: [] };
for (let i = 0; i < Number(runs); i++) {
  all.before.push(one(a));
  all.after.push(one(b));
}
const med = (xs) => xs.slice().sort((p, q) => p - q)[Math.floor(xs.length / 2)];
const out = {};
for (const side of ["before", "after"]) for (const c of Object.keys(all[side][0])) {
  out[`${c} ${side}`] = Object.fromEntries(["fps", "p95", "p99", "o50", "long50", "worst"].map((k) => [k, +med(all[side].map((r) => r[c][k])).toFixed(1)]));
}
console.log("throttle x" + rate, "median of", runs);
console.table(out);
