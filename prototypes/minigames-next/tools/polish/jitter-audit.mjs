// node tools/polish/jitter-audit.mjs <port> <out.json> [scenario names...]
// For each scenario of the game: records every visible word on every frame for ~4 s of real time (normal clock) and measures, per word,
//   range  - how far its carrier carried it (CSS px, ideal position of the first letter), and
//   jitter - the biggest frame-to-frame change of (drawn - ideal): the share of the motion the letters do NOT share with their carrier.
// With roundPixels this is Pixi's per-letter rounding (steps of half a pixel at 2x); with the new code it is the slide of the grid offset.
import fs from "node:fs";
import { launch } from "./jitter-lib.mjs";

const [port = "5197", outFile = "audit.json", ...only] = process.argv.slice(2);
const tap = (p, x, y, w = 0) => p.mouse.click(x, y).then(() => p.waitForTimeout(w));
const drag = async (p, x, y0, y1) => { await p.mouse.move(x, y0); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(x, y0 + ((y1 - y0) * i) / 12); await p.waitForTimeout(16); } await p.mouse.up(); };
const SCEN = {
  "home": { q: "q=high" },
  "home-entrance": { q: "q=high", settle: 0, rec: 3000 },
  "discount": { q: "q=high&disc=50" },
  "door-keys": { q: "q=high&keys=2&found=1&secret" },
  "home-more": { q: "q=high", act: (p) => drag(p, 195, 700, 100).then(() => p.waitForTimeout(1500)) },
  "profile": { q: "q=high&keys=0", act: (p) => tap(p, 36, 34, 3000) },
  "wheel-game": { q: "q=high&keys=0", act: (p) => tap(p, 195, 376, 3500) },
  "wheel-spin-turbo": { q: "q=high&keys=0", act: async (p) => { await tap(p, 195, 376, 3500); await tap(p, 195, 393, 1700); for (let i = 0; i < 12; i++) { await tap(p, 195, 700, 60); } } },
  "room": { q: "q=high&keys=3&secret", act: async (p) => { await tap(p, 63, 502, 9000); } },
  "chest": { q: "q=high&show=0&keys=0", wait: 5000 },
  "deck": { q: "q=high&keys=0&show=4&tele=1", act: async (p) => { await p.waitForTimeout(3000); await tap(p, 195, 720, 14000); } },
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((n) => [`win-${n}`, { q: `q=high&keys=0&show=${n}`, wait: 6000 }])),
};
const names = only.length ? only : Object.keys(SCEN);
const result = {};
for (const name of names) {
  const sc = SCEN[name];
  const { browser, page } = await launch({ port, query: sc.q, settle: sc.settle ?? sc.wait ?? 4500 });
  await sc.act?.(page);
  const frames = await page.evaluate((ms) => new Promise((resolve) => {
    const out = [];
    const t0 = performance.now();
    const step = () => {
      const snap = [];
      const seen = {};
      const walk = (c) => {
        if (!c.visible || c.alpha <= 0.01) return;
        if ((Array.isArray(c.parts) && "textWidth" in c) || "fontPx" in c) {
          const text = String(c.text ?? "");
          const kids = Array.isArray(c.parts) ? c.parts.filter((p) => p.visible) : (c.face ?? c).children;
          const first = Array.isArray(c.parts) ? kids[0] : kids[kids.length - 1];
          if (!text.trim() || !first) return;
          const b = first.getBounds();
          const res = window.__probe.res ? window.__probe.res() : 2;
          const r = first.roundPixels === true;
          // ideal: the letter where its carrier puts it (unrounded); drawn: where the GPU puts it (rounded to a device pixel when the
          // letter has roundPixels, as the old code had). The new code has no rounding: its only step is the slide of the face offset.
          const id = { x: b.x, y: b.y };
          const fx = c.face ? c.face.x : 0, fy = c.face ? c.face.y : 0;
          const n = (seen[text] = (seen[text] ?? -1) + 1);
          snap.push([`${text}#${n}`, id.x, id.y, r ? Math.round(b.x * res) / res : b.x, r ? Math.round(b.y * res) / res : b.y, fx, fy]);
          return;
        }
        for (const k of c.children) walk(k);
      };
      walk(window.__probe.stage());
      out.push(snap);
      if (performance.now() - t0 < ms) requestAnimationFrame(step); else resolve(out);
    };
    requestAnimationFrame(step);
  }), sc.rec ?? 4000);
  // per word
  const per = {};
  frames.forEach((f, i) => f.forEach(([k, ix, iy, dx, dy, fx, fy]) => (per[k] ??= []).push({ i, ix, iy, ex: dx - ix, ey: dy - iy, fx, fy })));
  const rows = [];
  for (const [k, s] of Object.entries(per)) {
    if (s.length < 10) continue;
    let range = 0, jit = 0;
    const minx = Math.min(...s.map((v) => v.ix)), maxx = Math.max(...s.map((v) => v.ix)), miny = Math.min(...s.map((v) => v.iy)), maxy = Math.max(...s.map((v) => v.iy));
    range = Math.hypot(maxx - minx, maxy - miny);
    for (let j = 1; j < s.length; j++) {
      if (s[j].i !== s[j - 1].i + 1) continue;
      const moved = Math.hypot(s[j].ix - s[j - 1].ix, s[j].iy - s[j - 1].iy);
      if (moved > 3 || moved < 0.0005) continue; // a re-layout jump, or standing
      jit = Math.max(jit, Math.abs(s[j].ex - s[j - 1].ex), Math.abs(s[j].ey - s[j - 1].ey), Math.abs(s[j].fx - s[j - 1].fx), Math.abs(s[j].fy - s[j - 1].fy));
    }
    if (range > 0.02) rows.push({ word: k.replace(/#\d+$/, ""), range: +range.toFixed(2), jitter: +jit.toFixed(3), frames: s.length });
  }
  rows.sort((a, b) => b.jitter - a.jitter);
  result[name] = { frames: frames.length, rows };
  console.log(name, frames.length, "frames", rows.length, "moving words, worst jitter", rows[0]?.jitter ?? 0, rows[0]?.word ?? "");
  await browser.close();
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
