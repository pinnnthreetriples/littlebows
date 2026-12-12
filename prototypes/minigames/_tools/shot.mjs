// node shot.mjs <outPrefix> <url> <w> <h> <dsf> <steps.json> : event-driven filming. steps = [{ when: "js cond", do: "js", ms: 600, name: "a" }, ...]
import { spawn } from "node:child_process"; import { writeFileSync, readFileSync } from "node:fs";
const [out, url, w, h, dsf, stepsFile] = process.argv.slice(2), port = 9333 + Math.floor(Math.random() * 500), steps = JSON.parse(readFileSync(stepsFile, "utf8"));
const ch = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", `--remote-debugging-port=${port}`, `--user-data-dir=C:/Users/pnj/AppData/Local/Temp/claude/s/084350049197/scratchpad/chromeprof${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs; for (let i = 0; i < 40; i++) { await sleep(250); try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.length) break; } catch { /* not up yet */ } }
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(), errs = []; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d.result); pend.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: +dsf, mobile: true });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
await send("Page.navigate", { url });
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true }); if (r.exceptionDetails) errs.push("js: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result?.value; };
for (const s of steps) {
  let ok = !s.when; for (let i = 0; i < 100 && !ok; i++) { await sleep(200); ok = await ev(`(()=>{try{return !!(${s.when})}catch(e){return false}})()`); }
  if (!ok) { errs.push(`timeout waiting: ${s.when}`); }
  if (s.do) { const v = await ev(s.do); if (s.print) console.log(s.name, JSON.stringify(v)); }
  await sleep(s.ms ?? 500);
  if (s.name) { const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 85 }); writeFileSync(`${out}_${s.name}.jpg`, Buffer.from(data, "base64")); }
}
console.log(errs.length ? "ERRORS: " + errs.join(" | ") : "no errors"); ws.close(); ch.kill(); process.exit(0);
