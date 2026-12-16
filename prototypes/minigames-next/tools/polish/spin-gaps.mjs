// node tools/polish/spin-gaps.mjs [port] [shotDir] : the home's vertical gaps at the phone sizes (ticker -> crown, rim -> ticket/door, ... -> plate -> cards)
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [port = "5186", shotDir = ""] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
for (const [W, H] of [[390, 844], [402, 874], [402, 780], [430, 932], [360, 800], [320, 480], [360, 540]]) {
  const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=2`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3800);
  const r = await page.evaluate(() => window.__probe.hook("homeRects"));
  const crown = r.pointer.y, tickB = r.ticker ? r.ticker.y + r.ticker.h : null;
  const rimB = r.wheel.y + r.wheel.h;
  const low = Math.max(r.ticket.y + r.ticket.h, r.door ? r.door.y + r.door.h : 0, rimB);
  console.log(`${W}x${H} k=${r.k.toFixed(3)} ticker->crown ${tickB === null ? "-" : (crown - tickB).toFixed(1)}  rim ${rimB.toFixed(0)} lowest(ticket/door/rim) ${low.toFixed(0)} -> plate ${r.plate ? (r.plate.y - low).toFixed(1) : "-"} -> cards ${r.plate ? (r.cards.y - (r.plate.y + r.plate.h)).toFixed(1) : (r.cards.y - low).toFixed(1)} bottom ${(r.cards.y + r.cards.h).toFixed(0)} of ${H}`);
  if (shotDir) await page.screenshot({ path: path.resolve(shotDir, `home-${W}x${H}.jpg`), type: "jpeg", quality: 85 });
  await page.close();
}
await b.close();
