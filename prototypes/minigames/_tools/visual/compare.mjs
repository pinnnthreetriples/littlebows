// node compare.mjs <dirA> <dirB> [--out <dir>] [--threshold 0.12] [--max-pixels 120]
// Pixel difference of every frame of A against the same frame of B (pixelmatch). A frame FAILS when more than --max-pixels
// pixels differ (colour distance above --threshold), when its size changed, or when it exists on one side only.
// Writes <out>/diff/<frame>.png for every failing frame and <out>/report.html (A | B | diff, worst first). Exit 1 when any frame fails.
import path from "node:path";
import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from "node:fs";
import { need, needEsm } from "./lib.mjs";

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const [A, B] = args;
if (!A || !B) {
  console.error("usage: node compare.mjs <dirA> <dirB> [--out dir] [--threshold 0.12] [--max-pixels 120]");
  process.exit(2);
}
const out = path.resolve(val("--out", path.join(path.dirname(path.resolve(B)), "compare-" + path.basename(A) + "-" + path.basename(B))));
const TH = +val("--threshold", 0.12),
  MAXPX = +val("--max-pixels", 120);
const { PNG } = need("pngjs");
const pixelmatch = (await needEsm("pixelmatch")).default;
const list = (d) => new Set(readdirSync(d).filter((f) => f.endsWith(".png") && !f.startsWith("_")));
const la = list(A),
  lb = list(B);
const names = [...new Set([...la, ...lb])].sort();
mkdirSync(path.join(out, "img"), { recursive: true });
const rows = [];
for (const f of names) {
  const n = f.replace(/\.png$/, "");
  const r = { n, status: "ok", px: 0, pct: 0 };
  if (!la.has(f) || !lb.has(f)) {
    r.status = la.has(f) ? "only in A" : "only in B";
    r.px = 1e9;
  } else {
    const a = PNG.sync.read(readFileSync(path.join(A, f))),
      b = PNG.sync.read(readFileSync(path.join(B, f)));
    if (a.width !== b.width || a.height !== b.height) {
      r.status = `size ${a.width}x${a.height} -> ${b.width}x${b.height}`;
      r.px = 1e9;
    } else {
      const d = new PNG({ width: a.width, height: a.height });
      r.px = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: TH, includeAA: false, diffColor: [255, 0, 90] });
      r.pct = (100 * r.px) / (a.width * a.height);
      if (r.px > MAXPX) {
        r.status = "DIFF";
        writeFileSync(path.join(out, "img", n + ".diff.png"), PNG.sync.write(d));
      }
    }
  }
  if (la.has(f)) copyFileSync(path.join(A, f), path.join(out, "img", n + ".a.png"));
  if (lb.has(f)) copyFileSync(path.join(B, f), path.join(out, "img", n + ".b.png"));
  rows.push(r);
}
rows.sort((x, y) => y.px - x.px);
const bad = rows.filter((r) => r.status !== "ok");
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const cell = (n, k) => (existsSync(path.join(out, "img", `${n}.${k}.png`)) ? `<a href="img/${n}.${k}.png"><img loading="lazy" src="img/${n}.${k}.png"></a>` : "<i>none</i>");
writeFileSync(
  path.join(out, "report.html"),
  `<!doctype html><meta charset="utf-8"><title>visual compare</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:16px}
table{border-collapse:collapse}td{vertical-align:top;padding:6px;border-top:1px solid #333}img{max-width:260px;display:block;background:#000}
.bad{color:#ff6b8a}.ok{color:#7ddc8a}h1{font-size:18px}</style>
<h1>${esc(A)} | ${esc(B)}</h1><p>${rows.length} frames, <b class="${bad.length ? "bad" : "ok"}">${bad.length} failing</b> (threshold ${TH}, max ${MAXPX} px)</p>
<table><tr><th>frame</th><th>A</th><th>B</th><th>diff</th></tr>
${rows
  .map(
    (r) =>
      `<tr><td><b class="${r.status === "ok" ? "ok" : "bad"}">${esc(r.n)}</b><br>${esc(r.status)}<br>${r.px >= 1e9 ? "" : `${r.px} px (${r.pct.toFixed(3)}%)`}</td><td>${cell(r.n, "a")}</td><td>${cell(r.n, "b")}</td><td>${cell(r.n, "diff")}</td></tr>`,
  )
  .join("\n")}</table>`,
);
console.log(`compared ${rows.length} frames: ${rows.length - bad.length} same, ${bad.length} failing`);
for (const r of bad) console.log(`  ${r.n}: ${r.status}${r.px < 1e9 ? ` (${r.px} px, ${r.pct.toFixed(3)}%)` : ""}`);
const worst = rows.filter((r) => r.status === "ok" && r.px > 0);
if (worst.length) console.log(`  (within tolerance: ${worst.length} frames, worst ${worst[0].n} ${worst[0].px} px)`);
console.log("report:", path.join(out, "report.html"));
process.exit(bad.length ? 1 : 0);
