// node tools/polish/jitter-rest.mjs <prefix> <port> [dpr] : crops of several words at rest (clock frozen so that every
// mover stands) at the given pixel density, into docs/review/polish/10-text-jitter/<prefix>-rest-<n>.png, plus a
// sharpness number per word (mean squared difference between neighbouring pixels: higher = crisper).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { launch } from "./jitter-lib.mjs";

const [prefix = "before", port = "5197", dprArg = "2", hArg = "844", tag = ""] = process.argv.slice(2);
const dpr = Number(dprArg);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "10-text-jitter");
const WANT = ["КРУТИТЬ", "СУПЕР-ПРИЗ", "20/200", "НАКОПЛЕНО 20 ИЗ 200", "ДО РОЗЫГРЫША 180", "скидку 50%", "СКИДКА -50%", "КОСТИ", "СКОРО", "15"];
const { browser, page } = await launch({ port, dpr, height: Number(hArg) });
await page.evaluate(async () => { window.__probe.freeze(20000); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); });
await page.waitForTimeout(400);
const boxes = await page.evaluate((want) => {
  const res = [];
  const walk = (c) => {
    if (!c.visible) return;
    if ((Array.isArray(c.parts) && "textWidth" in c) || "fontPx" in c) {
      const t = String(c.text ?? "");
      const small = "fontPx" in c && res.filter((r) => r.label).length < 4;
      if ((want.includes(t) || small) && !res.some((r) => r.text === t)) { const b = c.getBounds(); res.push({ label: "fontPx" in c, text: t, x: b.x, y: b.y, w: b.width, h: b.height, px: (c.fontPx ?? c.style?.size) * Math.hypot(c.worldTransform.a, c.worldTransform.b) }); }
      return;
    }
    c.children.forEach(walk);
  };
  walk(window.__probe.stage());
  return res;
}, WANT);
const rows = [];
let n = 0;
for (const b of boxes.filter((q) => q.y > 0 && q.y + q.h < Number(hArg) - 4)) {
  n++;
  const clip = { x: Math.max(0, Math.floor(b.x) - 3), y: Math.max(0, Math.floor(b.y) - 3), width: Math.ceil(b.w) + 6, height: Math.ceil(b.h) + 6 };
  const buf = await page.screenshot({ clip, path: path.join(out, `${prefix}-rest${tag}-${n}.png`) });
  const { data, info } = await sharp(buf).greyscale().raw().toBuffer({ resolveWithObject: true });
  let e = 0, c = 0;
  for (let y = 0; y < info.height; y++) for (let x = 1; x < info.width; x++) { const d = data[y * info.width + x] - data[y * info.width + x - 1]; e += d * d; c++; }
  for (let y = 1; y < info.height; y++) for (let x = 0; x < info.width; x++) { const d = data[y * info.width + x] - data[(y - 1) * info.width + x]; e += d * d; c++; }
  rows.push({ n, text: b.text, px: b.px.toFixed(1), sharp: (e / c).toFixed(1) });
}
fs.writeFileSync(path.join(out, `${prefix}-rest${tag}-sharpness.txt`), rows.map((r) => `${r.n}\t${r.text.padEnd(20)}\t${r.px}px\t${r.sharp}`).join("\n") + "\n");
console.log(rows);
await browser.close();
