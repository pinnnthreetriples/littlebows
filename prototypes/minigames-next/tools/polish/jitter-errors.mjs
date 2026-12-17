// node tools/polish/jitter-errors.mjs [port] [query] : opens the demo and prints page errors (a quick health check)
import { launch } from "./jitter-lib.mjs";
const { browser, page, errors } = await launch({ port: process.argv[2] ?? "5197", query: process.argv[3] ?? "q=high" });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 400)));
console.log("errors:", errors, "body error:", await page.evaluate(() => document.body.dataset.error || "none"), typeof await page.evaluate(() => typeof window.__probe));
await browser.close();
