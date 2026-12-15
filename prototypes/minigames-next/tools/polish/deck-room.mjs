// node tools/polish/deck-room.mjs : sells every card, taps «В КОМНАТУ», prints the texts every 2 s (is the way into the room alive?)
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()));
page.on("pageerror", (e) => errs.push(String(e)));
page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await page.goto("http://127.0.0.1:5188/index.html?demo&q=high&keys=0&show=4&cards=3&" + (process.argv[2] ?? "secret"));
await page.waitForFunction(() => document.documentElement.classList.contains("ready"));
const texts = () => page.evaluate(() => window.__probe.texts().map((t) => t.text));
const tap = async (re) => { const t = (await page.evaluate(() => window.__probe.texts())).find((x) => re.test(x.text)); await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2); };
await page.waitForFunction(() => window.__probe.texts().some((t) => t.text === "ОТКРЫТЬ"));
await page.waitForTimeout(1500);
await tap(/^ОТКРЫТЬ$/);
await page.waitForFunction(() => window.__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)));
await page.waitForTimeout(2500);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(900); await tap(/^ПРОДАТЬ$/); }
await page.waitForFunction(() => window.__probe.texts().some((t) => t.text === "В КОМНАТУ"), null, { timeout: 40000 });
await page.waitForTimeout(1500);
await tap(/^В КОМНАТУ$/);
for (let i = 0; i < 8; i++) { await page.waitForTimeout(2000); console.log(i, JSON.stringify(await texts())); }
console.log("errors", errs);
await b.close();
