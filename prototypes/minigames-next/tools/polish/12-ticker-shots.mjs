// Polish 12: shots of the home (ticker, tries tag, game tiles). node tools/polish/12-ticker-shots.mjs <port> <outDir> <tag> [query]
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out, tag, query = "q=low"] = process.argv.slice(2);
const sizes = (process.env.SIZES ?? "390x844,320x480,402x874").split(",").map((s) => s.split("x").map(Number));
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
for (const [w, h] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await p.goto(`http://127.0.0.1:${port}/index.html?demo&${query}`);
  await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await p.waitForTimeout(3500);
  await p.screenshot({ path: `${out}/${tag}-${w}x${h}.png` });
  await p.close();
}
await b.close();
