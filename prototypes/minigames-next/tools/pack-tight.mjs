// Packs a sheet's pictures closer than AssetPack does (it gives every page of a sheet the size of the first one, and leaves a third of a
// page empty round tall pictures): a page costs the phone its whole area, 4 bytes a pixel, whatever is on it.
// Every picture keeps its place modulo 16: WebP codes a page in 16 px blocks, and a picture cut by them another way comes out a little
// other than it was (some worse). Moved by whole blocks it is the same to the eye and to the measure (2026-12-24: 312 pictures).
// Whole numbers and stable sorting only: the same layout on Windows and on Linux.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const PAD = 2, BLOCK = 16, SIDE = 2048, WIDTHS = 60;
/** the next place from `v` on that is `was` modulo the block */
const keep = (v, was) => v + ((((was - v) % BLOCK) + BLOCK) % BLOCK);
/** how good a free place is for a picture, less is better: [first, then] */
const RULES = [
  (x, y, dw, dh) => [Math.min(dw, dh), Math.max(dw, dh)],
  (x, y) => [y, x],
  (x, y) => [x, y],
];
const ORDERS = [
  (a, b) => b.w * b.h - a.w * a.h,
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
  (a, b) => b.h - a.h || b.w - a.w,
  (a, b) => b.w - a.w || b.h - a.h,
];

/** The pictures on a page `W` wide (max-rects), or null: one does not fit. */
function place(rects, W, rule) {
  let free = [{ x: PAD, y: PAD, w: W - PAD, h: SIDE - PAD }];
  const out = [];
  for (const r of rects) {
    const w = r.w + PAD, h = r.h + PAD;
    let best = null;
    for (const f of free) {
      const x = keep(f.x, r.x), y = keep(f.y, r.y), dw = f.x + f.w - x - w, dh = f.y + f.h - y - h;
      if (dw < 0 || dh < 0) continue;
      const [a, b] = rule(x, y, dw, dh);
      if (!best || a < best.a || (a === best.a && b < best.b)) best = { x, y, a, b };
    }
    if (!best) return null;
    out.push({ ...r, to: { x: best.x, y: best.y } });
    const X = best.x, Y = best.y, next = [];
    for (const f of free) {
      if (X >= f.x + f.w || X + w <= f.x || Y >= f.y + f.h || Y + h <= f.y) { next.push(f); continue; }
      if (X > f.x) next.push({ ...f, w: X - f.x });
      if (X + w < f.x + f.w) next.push({ ...f, x: X + w, w: f.x + f.w - X - w });
      if (Y > f.y) next.push({ ...f, h: Y - f.y });
      if (Y + h < f.y + f.h) next.push({ ...f, y: Y + h, h: f.y + f.h - Y - h });
    }
    const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    // (of two equal ones the first stays)
    free = next.filter((a, i) => !next.some((b, j) => i !== j && inside(a, b) && (j < i || !inside(b, a))));
  }
  return out;
}

/** The smallest page found for all of `rects`: { w, h, at }, or null. */
export function pack(rects) {
  let top = null;
  const least = Math.max(...rects.map((r) => r.w)) + 2 * PAD, step = Math.max(4, Math.round((SIDE - least) / WIDTHS));
  for (const order of ORDERS) {
    const sorted = rects.slice().sort(order);
    for (let W = least; W <= SIDE; W += step) for (const rule of RULES) {
      const at = place(sorted, W, rule);
      if (!at) continue;
      const w = Math.max(...at.map((r) => r.to.x + r.w)) + PAD, h = Math.max(...at.map((r) => r.to.y + r.h)) + PAD;
      if (!top || w * h < top.w * top.h) top = { w, h, at };
    }
  }
  return top;
}

/** Repacks the sheet `name` of `dir` (each of its resolutions by itself): `apart` names the pictures that get a page of their own, a page
 *  whose pixels are let go once they are painted from (core/assets.ts `letGo`). `webp`: the encoder's settings, AssetPack's own. */
export async function packTight(dir, name, apart, webp) {
  const at = (file) => path.join(dir, file), read = (file) => JSON.parse(fs.readFileSync(at(file), "utf8"));
  for (const end of ["@2x.webp.json", ".webp.json"]) {
    const files = fs.readdirSync(dir).filter((f) => f.startsWith(name) && /^(-\d+)?$/.test(f.slice(name.length, -end.length)) && f === name + f.slice(name.length, -end.length) + end).sort();
    if (!files.length) throw new Error(`no sheet ${name}${end} in ${dir}`);
    const sheets = files.map(read), rects = [], pages = [];
    for (const [i, s] of sheets.entries()) {
      // the page as AssetPack drew it, before WebP
      const { data, info } = await sharp(at(s.meta.image.replace(/\.webp$/, ".png"))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      pages.push({ data, w: info.width });
      for (const [key, f] of Object.entries(s.frames)) rects.push({ key, page: i, ...f.frame });
    }
    const groups = [rects.filter((r) => !apart?.test(r.key)), rects.filter((r) => apart?.test(r.key))].filter((g) => g.length), laid = groups.map(pack);
    const area = (list) => list.reduce((sum, p) => sum + p.w * p.h, 0);
    // not one page more, not one pixel more than it was: else it stays as AssetPack laid it
    if (laid.some((p) => !p) || laid.length > files.length || area(laid) >= area(sheets.map((s) => s.meta.size))) {
      console.log(`${name}${end}: no closer layout found, left as it was`);
      continue;
    }
    for (const [i, { w, h, at: list }] of laid.entries()) {
      const page = Buffer.alloc(w * h * 4), frames = {};
      for (const r of list) {
        const from = pages[r.page];
        for (let y = 0; y < r.h; y++) from.data.copy(page, ((r.to.y + y) * w + r.to.x) * 4, ((r.y + y) * from.w + r.x) * 4, ((r.y + y) * from.w + r.x + r.w) * 4);
      }
      // in the order they were listed
      for (const { key, page: p } of groups[i]) {
        const { to } = list.find((r) => r.key === key), f = sheets[p].frames[key];
        frames[key] = { ...f, frame: { ...f.frame, ...to } };
      }
      const { meta, ...rest } = sheets[i];
      await sharp(page, { raw: { width: w, height: h, channels: 4 } }).webp(webp).toFile(at(meta.image));
      const sisters = i === 0 && laid.length > 1 ? files.slice(1, laid.length) : i === 0 ? [] : null;
      fs.writeFileSync(at(files[i]), JSON.stringify({ ...rest, frames, meta: { ...meta, size: { w, h }, related_multi_packs: sisters } }));
    }
  }
}
