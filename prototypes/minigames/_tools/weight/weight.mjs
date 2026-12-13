// node weight.mjs <gameRoot> [--budget file] [--write-budget file] [--runs N=3]
// Loads shell/v3.html?secret=1 and index.html?secret=1 (signed in, through mock_pay.py, cache off, one page at a time) until the wheel is
// visible, and reports requests and transferred bytes (a) before that moment and (b) in total (after the network has been quiet for
// 3 s), by type. Exit 1 when over the budget file. --write-budget sets the budget to today's numbers + 5 %.
import path from "node:path";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startMock, launch, openPage, sleep } from "../visual/lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const root = args[0];
if (!root) (console.error("usage: node weight.mjs <gameRoot> [--budget file] [--write-budget file] [--runs N=3]"), process.exit(2));
const budgetFile = val("--budget", path.join(here, "..", "budget.json"));
const PAGES = [
  { id: "shell/v3.html", url: "/shell/v3.html?secret=1#tgWebAppData=test", wheel: () => [...document.querySelectorAll("iframe")].map((f) => f.contentDocument).concat(document).some((d) => d && d.documentElement.classList.contains("ready") && d.querySelector("#wheel")?.getBoundingClientRect().width > 50 && document.documentElement.classList.contains("ready")) },
  { id: "index.html", url: "/index.html?secret=1#tgWebAppData=test", wheel: () => document.documentElement.classList.contains("ready") && document.querySelector("#wheel")?.getBoundingClientRect().width > 50 },
];
const TYPES = ["Document", "Script", "Stylesheet", "Image", "Font", "Media", "Fetch", "Other"];
const kind = (t) => (t === "XHR" ? "Fetch" : TYPES.includes(t) ? t : "Other");

async function measure(browser, mock, pg) {
  const { ctx, page } = await openPage(browser, { reduced: false, init: false });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const reqs = new Map(); // id -> { type, url, bytes, done, t }
  const t0 = { v: 0 };
  cdp.on("Network.requestWillBeSent", (e) => !reqs.has(e.requestId) && reqs.set(e.requestId, { type: kind(e.type), url: e.request.url, bytes: 0, done: false }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) ((r.bytes = e.encodedDataLength), (r.done = true), (r.t = Date.now()));
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = reqs.get(e.requestId);
    if (r) ((r.done = true), (r.failed = true), (r.t = Date.now()));
  });
  const start = Date.now();
  await page.goto(mock.url + pg.url, { waitUntil: "commit" });
  let seen = null;
  while (!seen && Date.now() - start < 60000) {
    seen = await page.evaluate(pg.wheel).catch(() => false);
    if (!seen) await sleep(50);
  }
  const tVis = Date.now();
  const snapV = [...reqs.values()].filter((r) => r.done && !r.failed && r.t <= tVis);
  // quiet for 3 s (at most 25 s)
  let last = Date.now();
  let n = reqs.size;
  while (Date.now() - last < 3000 && Date.now() - tVis < 25000) {
    await sleep(200);
    if (reqs.size !== n || [...reqs.values()].some((r) => !r.done)) ((n = reqs.size), (last = Date.now()));
  }
  const all = [...reqs.values()].filter((r) => r.done && !r.failed && /^https?:\/\/127\.0\.0\.1/.test(r.url));
  const pack = (list) => {
    const o = { requests: list.length, bytes: list.reduce((a, r) => a + r.bytes, 0), byType: {} };
    for (const r of list) {
      const b = (o.byType[r.type] ??= { requests: 0, bytes: 0 });
      b.requests++;
      b.bytes += r.bytes;
    }
    return o;
  };
  const res = { visibleAfterMs: tVis - start, notSeen: !seen, before: pack(snapV.filter((r) => /^https?:\/\/127\.0\.0\.1/.test(r.url))), total: pack(all) };
  await ctx.close();
  return res;
}

const runs = +val("--runs", 3);
const mock = await startMock(root, ["3,1,0", "0"]);
const browser = await launch();
const all = {}; // page -> every run; what is counted before the wheel shows depends on the moment it shows, so a run is a sample:
const out = {}; // writing a budget takes the heaviest sample of every number, checking one takes the lightest (a regression is in all of them)
try {
  for (const pg of PAGES) {
    for (let i = 0; i < runs; i++) {
      (all[pg.id] ??= []).push(await measure(browser, mock, pg));
    }
  }
} finally {
  await browser.close();
  await mock.stop();
}
const pick = (rs, f) => {
  const w = !!val("--write-budget", null);
  const o = JSON.parse(JSON.stringify(rs[0]));
  const best = (get) => rs.map(get).reduce((a, b) => (w ? Math.max(a, b) : Math.min(a, b)));
  o.visibleAfterMs = best((r) => r.visibleAfterMs);
  o.notSeen = rs.some((r) => r.notSeen);
  for (const part of ["before", "total"]) {
    o[part].requests = best((r) => r[part].requests);
    o[part].bytes = best((r) => r[part].bytes);
    for (const t of Object.keys(o[part].byType)) {
      o[part].byType[t].requests = best((r) => r[part].byType[t]?.requests ?? 0);
      o[part].byType[t].bytes = best((r) => r[part].byType[t]?.bytes ?? 0);
    }
  }
  return o;
};
for (const [id, rs] of Object.entries(all)) out[id] = pick(rs);
console.log(`(${runs} runs per page, ${val("--write-budget", null) ? "heaviest" : "lightest"} of each number)`);
const mb = (b) => (b / 1048576).toFixed(2) + " MB";
for (const [id, r] of Object.entries(out)) {
  console.log(`\n${id}   wheel visible after ${r.visibleAfterMs} ms${r.notSeen ? "  (NEVER SEEN)" : ""}`);
  for (const [lab, p] of [["before wheel", r.before], ["total", r.total]]) {
    console.log(`  ${lab.padEnd(13)} ${String(p.requests).padStart(4)} requests ${mb(p.bytes).padStart(9)}   ` + TYPES.filter((t) => p.byType[t]).map((t) => `${t} ${p.byType[t].requests}/${(p.byType[t].bytes / 1024).toFixed(0)}K`).join("  "));
  }
}
const wb = val("--write-budget", null);
if (wb) {
  const b = {};
  for (const [id, r] of Object.entries(out))
    b[id] = {
      beforeRequests: Math.ceil(r.before.requests * 1.05),
      beforeBytes: Math.ceil(r.before.bytes * 1.05),
      totalRequests: Math.ceil(r.total.requests * 1.05),
      totalBytes: Math.ceil(r.total.bytes * 1.05),
    };
  writeFileSync(wb, JSON.stringify({ _: "today's numbers of the base copy + 5 %; tighten later (node weight.mjs <root> --write-budget budget.json)", ...b }, null, 2) + "\n");
  console.log("\nbudget written:", wb);
}
let over = 0;
if (!wb && existsSync(budgetFile)) {
  const B = JSON.parse(readFileSync(budgetFile, "utf8"));
  for (const [id, r] of Object.entries(out)) {
    const b = B[id];
    if (!b) continue;
    for (const [k, v, lim] of [["requests before wheel", r.before.requests, b.beforeRequests], ["bytes before wheel", r.before.bytes, b.beforeBytes], ["requests total", r.total.requests, b.totalRequests], ["bytes total", r.total.bytes, b.totalBytes]])
      if (v > lim) (over++, console.log(`OVER BUDGET ${id}: ${k} ${v} > ${lim}`));
  }
  console.log(over ? `\n${over} budget line(s) exceeded` : "\nwithin budget");
}
process.exit(over || Object.values(out).some((r) => r.notSeen) ? 1 : 0);
