// node capture.mjs <gameRoot> <outDir> [--only id,id] [--no-sizes] [--hide "css"]
// Walks SCENARIOS on `gameRoot` (served through mock_pay.py) and saves one png per screen into outDir.
// One browser, one mock, one scenario at a time; all of it closed at the end (by PID, never by name).
import path from "node:path";
import { writeFileSync } from "node:fs";
import { SCENARIOS } from "./screens.mjs";
import { startMock, launch, openPage, frame, mkdir, HIDE_RANDOM } from "./lib.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const [root, out] = args;
if (!root || !out) {
  console.error("usage: node capture.mjs <gameRoot> <outDir> [--only id,id] [--no-sizes] [--hide css]");
  process.exit(2);
}
const only = val("--only")?.split(",");
const hide = args.includes("--hide") ? val("--hide") : HIDE_RANDOM;
mkdir(out);
// the three most important frames (marked multi) are also taken in two small windows
const SIZES = [
  [390, 844, ""],
  ...(flag("--no-sizes")
    ? []
    : [
        [430, 560, "@430x560"],
        [360, 640, "@360x640"],
      ]),
];
const browser = await launch();
const report = { ok: [], failed: [], skipped: [], errors: {} };
try {
  for (const sc of SCENARIOS) {
    if (only && !only.includes(sc.id)) continue;
    for (const [w, h, suf] of SIZES) {
      if (suf && !sc.run.toString().includes("multi")) continue;
      // a scenario that fails (a dropped request of the stand-in server, a slow machine) is played once more from scratch
      for (let attempt = 1; attempt <= 2; attempt++) {
        const mock = await startMock(root, sc.mock);
        const { ctx, page, errs } = await openPage(browser, { w, h });
        const got = [];
        const c = {
          page,
          url: mock.url,
          mock,
          soft: async (what, fn) => {
            try {
              await fn();
            } catch (e) {
              report.skipped.push(`${what}${suf}: ${String(e.message).split("\n")[0].slice(0, 80)}`);
              console.log("  SKIPPED", what, "-", String(e.message).split("\n")[0].slice(0, 80));
            }
          },
          snap: async (name, o = {}) => {
            if (suf && !o.multi) return;
            await frame(page, out, name + suf, { hide });
            got.push(name + suf);
          },
        };
        console.log(`${sc.id} ${w}x${h}${attempt > 1 ? " (second try)" : ""}`);
        let failed = null;
        try {
          await sc.run(c);
        } catch (e) {
          failed = String(e.message).split("\n")[0];
          console.log("  FAILED:", failed, errs.length ? `| page: ${[...new Set(errs)].slice(0, 3).join(" ; ")}` : "");
          if (attempt === 2) await page.screenshot({ path: path.join(out, `_fail_${sc.id}${suf}.png`) }).catch(() => {});
        }
        if (errs.length) report.errors[sc.id + suf] = errs;
        await ctx.close();
        await mock.stop();
        if (!failed) {
          report.ok.push(...got);
          got.forEach((g) => console.log("  frame", g));
          break;
        }
        if (attempt === 2) report.failed.push(`${sc.id}${suf}: ${failed}`);
      }
    }
  }
} finally {
  await browser.close();
}
writeFileSync(path.join(out, "_capture.json"), JSON.stringify(report, null, 1));
console.log(`\nframes: ${report.ok.length}, failed scenarios: ${report.failed.length}`);
for (const f of report.failed) console.log("  -", f);
for (const f of report.skipped) console.log("  skipped step:", f);
for (const [k, v] of Object.entries(report.errors)) console.log(`  page errors in ${k}: ${[...new Set(v)].slice(0, 3).join(" | ")}`);
