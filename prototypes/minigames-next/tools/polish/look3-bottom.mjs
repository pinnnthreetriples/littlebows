// look3: the home scrolled to its end. node tools/polish/look3-bottom.mjs <port> <outDir> <w> <h>
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out, W, H] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, hasTouch: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=2`);
await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await p.waitForTimeout(3500);
for (let i = 0; i < 6; i++) { await p.mouse.move(+W / 2, +H * 0.8); await p.mouse.wheel(0, 600); await p.waitForTimeout(400); }
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/bottom-${W}x${H}.png` });
await b.close();
