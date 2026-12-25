// node tools/polish/jitter-tile.mjs <outPrefix> [port] [query]
// 12 frames, 80 ms of GAME time apart, of the «САПЁР» tile on the home (demo): where the tile and its words really are on the
// screen. The game's clock runs at 1/40 so the scene keeps moving between frames while the browser takes a picture.
//  (a) geometry the page reports: tile frame top (smooth), first letter top as the GPU places it (after rounding when the
//      letter has `roundPixels`),
//  (b) from the pixels: everything but the words is hidden, the clip is photographed at x3, centre of mass of what is drawn.
// The difference (words - tile) must be constant while the tile moves.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { launch, clock, gameNow, measureAll } from "./jitter-lib.mjs";

const [prefix = "before", port = "5197", query = "q=high"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "10-text-jitter");
const DPR = 3, SLOW = 1 / 40, STEP = 80, N = 12;
const { browser, page } = await launch({ port, query, dpr: DPR });
// the tile bobs with a period of 4 s and is quickest at 1 s: slow the clock down just before that
for (;;) {
  const ph = ((await gameNow(page)) / 1000) % 4;
  if (ph > 0.5 && ph < 0.6) break;
  await page.waitForTimeout(15);
}
await clock(page, SLOW);

const geo = () => page.evaluate(() => {
  const res = window.__probe.res ? window.__probe.res() : 2;
  const find = (c, f) => { if (f(c)) return c; for (const k of c.children) { const r = find(k, f); if (r) return r; } return null; };
  const tile = find(window.__probe.stage(), (c) => c.label === "mines_sq");
  const fr = tile.children.find((c) => c.label === "frame");
  const nm = tile.children.find((c) => Array.isArray(c.parts));
  const sp = nm.parts.find((p) => p.visible);
  const fb = fr.getBounds(), lb = sp.getBounds();
  const r = sp.roundPixels === true;
  return { t: performance.now(), frame: { x: fb.x, y: fb.y, w: fb.width, h: fb.height }, ideal: lb.y, drawn: r ? Math.round(lb.y * res) / res : lb.y, round: r };
});
/** hides everything but the tile's words (alpha to full, so the dimmed words give a clean mass) */
const onlyWords = () => page.evaluate(() => {
  const find = (c, f) => { if (f(c)) return c; for (const k of c.children) { const r = find(k, f); if (r) return r; } return null; };
  const root = window.__probe.stage();
  const keep = find(root, (c) => c.label === "mines_sq").children.find((c) => Array.isArray(c.parts));
  window.__hidden = [];
  const walk = (c) => {
    if (c === keep) return;
    let inside = false; for (let p = keep; p; p = p.parent) if (p === c) inside = true;
    if (!inside) { if (c.visible) { c.visible = false; window.__hidden.push(c); } return; }
    for (const k of c.children) walk(k);
  };
  walk(root);
  window.__keepAlpha = keep.alpha; keep.alpha = 1; window.__keep = keep;
});
const restore = () => page.evaluate(() => { for (const c of window.__hidden) c.visible = true; window.__keep.alpha = window.__keepAlpha; window.__hidden = []; });

async function mass(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bg = [data[0], data[1], data[2]];
  let sx = 0, sy = 0, sw = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * 3;
    const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
    if (d > 8) { sx += x * d; sy += y * d; sw += d; }
  }
  return { x: sx / sw / DPR, y: sy / sw / DPR };
}

fs.mkdirSync(out, { recursive: true });
const g0 = await geo();
const clip = { x: Math.floor(g0.frame.x - 6), y: Math.floor(g0.frame.y - 8), width: Math.ceil(g0.frame.w + 12), height: Math.ceil(g0.frame.h + 16) };
const rows = [];
let next = (await gameNow(page)) + 40;
for (let i = 0; i < N; i++) {
  while ((await gameNow(page)) < next) await page.waitForTimeout(100);
  next += STEP;
  const a = await geo();
  await onlyWords();
  // a picture taken right after the hiding may still show the old frame: look again until only the words are in it
  let sw, m, tries = 0;
  do {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.waitForTimeout(100);
    sw = await page.screenshot({ clip, path: path.join(out, `${prefix}-words-only-${String(i + 1).padStart(2, "0")}.png`) });
    m = await mass(sw);
  } while (Math.abs(m.y + clip.y - (a.ideal + 21)) > 8 && ++tries < 6);
  await restore();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await page.waitForTimeout(100);
  const b = await geo();
  await page.screenshot({ clip, path: path.join(out, `${prefix}-tile-${String(i + 1).padStart(2, "0")}.png`) });
  rows.push({ i: i + 1, t: (a.t + b.t) / 2, frameY: (a.frame.y + b.frame.y) / 2, ideal: (a.ideal + b.ideal) / 2, drawn: (a.drawn + b.drawn) / 2, round: a.round, pxY: m.y + clip.y, pxX: m.x + clip.x });
}
const f = (v, n = 3) => (v >= 0 ? " " : "") + v.toFixed(n);
const t0 = rows[0].t;
let txt = `«САПЁР» tile on the home, 12 frames about ${STEP} ms of game time apart (game clock at 1/40), shot at x${DPR}, page 390x844, renderer resolution ${g0 ? await page.evaluate(() => (window.__probe.res ? window.__probe.res() : "2 (old probe)")) : ""}\n`;
txt += "geometry reported by the page (CSS px). letterDrawn = where the GPU puts the first letter's top (rounded to a device pixel when the letter has roundPixels)\n";
txt += "  #  t_ms  tileTop    letterIdeal letterDrawn  drawn-tile  roundPixels\n";
for (const r of rows) txt += `${String(r.i).padStart(3)} ${String(Math.round(r.t - t0)).padStart(5)} ${f(r.frameY)}  ${f(r.ideal)}   ${f(r.drawn)}   ${f(r.drawn - r.frameY)}   ${r.round}\n`;
txt += "\nfrom the pixels (centre of mass of the words alone, page CSS px): wordsY and (wordsY - tileTop), wordsX\n";
txt += "  #   wordsY       wordsY-tileTop   wordsX\n";
for (const r of rows) txt += `${String(r.i).padStart(3)} ${f(r.pxY)}   ${f(r.pxY - r.frameY)}   ${f(r.pxX)}\n`;
const dG = rows.map((r) => r.drawn - r.frameY), dP = rows.map((r) => r.pxY - r.frameY);
const span = (a) => Math.max(...a) - Math.min(...a);
const step = (a) => Math.max(...a.slice(1).map((v, i) => Math.abs(v - a[i])));
txt += `\nspread of (words - tile) over the 12 frames: reported ${span(dG).toFixed(3)} px, from pixels ${span(dP).toFixed(3)} px\nbiggest change between neighbouring frames: reported ${step(dG).toFixed(3)} px, from pixels ${step(dP).toFixed(3)} px\ntile moved ${span(rows.map((r) => r.frameY)).toFixed(3)} px in those frames\n`;
fs.writeFileSync(path.join(out, `${prefix}.txt`), txt);
console.log(txt);
await browser.close();
