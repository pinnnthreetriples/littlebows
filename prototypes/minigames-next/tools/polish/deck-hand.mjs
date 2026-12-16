// node tools/polish/deck-hand.mjs : sells with the buttons and reports where the swipe hand (hd_hand) is, every 600 ms
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto("http://127.0.0.1:5188/index.html?demo&q=high&keys=0&show=4&cards=3&secret");
await page.waitForFunction(() => document.documentElement.classList.contains("ready"));
const tap = async (re) => { const t = (await page.evaluate(() => window.__probe.texts())).find((x) => re.test(x.text)); await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2); };
await page.waitForFunction(() => window.__probe.texts().some((t) => t.text === "ОТКРЫТЬ"));
await page.waitForTimeout(1500);
await tap(/^ОТКРЫТЬ$/);
await page.waitForFunction(() => window.__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)));
const hands = () => page.evaluate(() => { const out = []; const walk = (c, p) => { if (c.texture && /hd_hand/.test(String(c.texture.label ?? c.texture.source?.label ?? ""))) out.push(`${p}/${c.label}@${Math.round(c.worldTransform.tx)},${Math.round(c.worldTransform.ty)} a${c.alpha} v${c.visible}`); (c.children ?? []).forEach((k) => walk(k, p + "/" + (c.label ?? ""))); }; walk(window.__probe.stage(), ""); return out; });
console.log("start", await hands());
await page.waitForTimeout(2200);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(900); await tap(/^ПРОДАТЬ$/); console.log("tap", i, await hands()); }
for (let i = 0; i < 6; i++) { await page.waitForTimeout(1000); console.log(i, await hands()); }
await b.close();
