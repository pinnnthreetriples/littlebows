// Polish 13b: shots of the win windows, top-up, offer sheet, deck, wheel. node tools/polish/13b-shots.mjs <port> <outDir> <tag> <what,...> [sizes]
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out, tag, what = "win0", sz = "390x844,320x480"] = process.argv.slice(2);
const sizes = sz.split(",").map((s) => s.split("x").map(Number));
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const T = (p) => p.evaluate(() => window.__probe.texts());
const tap = async (p, re) => { const t = (await T(p)).find((x) => re.test(x.text.replace(/\s+/g, " "))); if (!t) throw new Error("no text " + re); await p.mouse.click(t.x + t.w / 2, t.y + t.h / 2); };
for (const [w, h] of sizes) for (const name of what.split(",")) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  p.on("pageerror", (e) => console.log("ERR", String(e)));
  const q = name.startsWith("win") ? `q=low&show=${name.slice(3)}&to=${name.slice(3)}` : (name === "topup" || name === "shop") ? "q=low&bal=15" : name.startsWith("offer") ? `q=low&disc=${name.slice(5) || 50}` : name === "deck" ? "q=high&keys=0&show=4" : name === "wheel" ? "q=low&tr=5" : name;
  await p.goto(`http://127.0.0.1:${port}/index.html?demo&${q}`);
  await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await p.waitForTimeout(name.startsWith("win") ? 8000 : 4500);
  if (name === "topup") { await p.evaluate(() => window.__probe.go("profile")); await p.waitForTimeout(1500); await tap(p, /^ПОПОЛНИТЬ$/); await p.waitForTimeout(2500); }
  if (name.startsWith("offer")) { await tap(p, /^СКИДКА/); await p.waitForTimeout(3000); }
  if (name === "deck") { await p.waitForFunction(() => window.__probe.texts().some((t) => /^ОТКРЫТЬ/.test(t.text)), null, { timeout: 30000 }); await p.waitForTimeout(1500); await tap(p, /^ОТКРЫТЬ/); await p.waitForFunction(() => window.__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)), null, { timeout: 30000 }); await p.waitForTimeout(2000); }
  if (name === "shop") { await p.mouse.click(w - 23, 37); await p.waitForTimeout(3000); }
  if (name === "wheel") { await p.mouse.click(w / 2, h * 0.445); await p.waitForTimeout(3000); }
  await p.screenshot({ path: `${out}/${tag}-${name}-${w}x${h}.png` });
  await p.close();
}
await b.close();
