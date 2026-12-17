// node tools/polish/jitter-negative.mjs [port] : proves the sharpness check (__probe.soft) can fail: one sticker's letters are moved
// by 0.3 px, another sticker is left alone, and the check must name the first one only.
import { launch } from "./jitter-lib.mjs";
const { browser, page } = await launch({ port: process.argv[2] ?? "5197", query: "q=lite", dpr: 1 });
console.log("before:", JSON.stringify(await page.evaluate(() => window.__probe.soft())));
const name = await page.evaluate(async () => {
  const find = (c, f) => { if (f(c)) return c; for (const k of c.children) { const r = find(k, f); if (r) return r; } return null; };
  const st = find(window.__probe.stage(), (c) => Array.isArray(c.parts) && c.visible && c.text === (window.__want || "20/200"));
  for (const p of st.parts) p.x += 0.3;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  return st.text;
});
console.log("moved", name, "->", JSON.stringify(await page.evaluate(() => window.__probe.soft())));
await browser.close();
