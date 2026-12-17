// node tools/polish/13b-langs.mjs <port> <show> <w> <h> [langs]: every text of a win window per language: px, squeeze, off
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, show, w, h, langs = "ru,en,de,es,fr,it,nl,pl,pt,tr,uk,ar"] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
for (const lang of langs.split(",")) {
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=low&lang=${lang}&show=${show}&to=${show}`);
  await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await p.waitForTimeout(7500);
  const t = await p.evaluate(() => window.__probe.texts());
  console.log(lang, JSON.stringify(t.filter((x) => !x.off || true).map((x) => `${x.text}|${x.px.toFixed(0)}|${x.squeeze.toFixed(2)}${x.off ? "|OFF" : ""}`)));
  await p.close();
}
await b.close();
