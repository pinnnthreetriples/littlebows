// node tools/polish/alpha-audit.mjs [dir] : audits every PNG/WebP of art/ for dirty alpha and prints a table.
//   lowA px  = pixels with alpha 1..24 (the faint rim / glow)
//   dirty%   = share of them that are DARK (luma < 60) AND darker than the picture's own colour next to them: a black halo
//              left by a removed background (a soft shadow that is dark all through is not a halo)
//   hidden%  = share of fully transparent pixels whose colour is not the picture's own (nearest solid pixel): that black
//              leaks into the edge when a filter, a mip-map or a WebP re-encode mixes the pixel with its neighbours
//   edgePx   = solid pixels in the outermost row/column: the picture is cut flush (information only: the atlas pads it)
// Flags: DIRTY (dirty% > 10 with >= 40 px) and HIDDEN (hidden% > 2) fail tests/unit/art-alpha.test.ts; EDGE is a note.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { bleed, DARK, LOW, luma, SOLID } from "./alpha-core.mjs";

export const LIMITS = { dirty: 0.1, dirtyMinPx: 40, hidden: 0.02 };

export async function audit(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let low = 0, lowDark = 0, zero = 0, edge = 0, alphaSeen = false;
  const { out } = bleed(data, w, h);
  let zeroBad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = data[i + 3];
    if (a < 255) alphaSeen = true;
    if (a === 0) { zero++; if (out[i] !== data[i] || out[i + 1] !== data[i + 1] || out[i + 2] !== data[i + 2]) zeroBad++; continue; }
    if (a <= LOW) { low++; if (luma(data[i], data[i + 1], data[i + 2]) < DARK && (out[i] !== data[i] || out[i + 1] !== data[i + 1] || out[i + 2] !== data[i + 2])) lowDark++; }
    if (a >= SOLID && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) edge++;
  }
  return { w, h, hasAlpha: alphaSeen, lowPx: low, dirtyPx: lowDark, dirty: low ? lowDark / low : 0, hidden: zero ? zeroBad / zero : 0, edge };
}

export function flags(r) {
  const f = [];
  if (r.dirty > LIMITS.dirty && r.dirtyPx >= LIMITS.dirtyMinPx) f.push("DIRTY");
  if (r.hidden > LIMITS.hidden && r.hasAlpha) f.push("HIDDEN");
  if (r.edge > 0 && r.hasAlpha) f.push("edge");
  return f;
}

if (process.argv[1]?.endsWith("alpha-audit.mjs")) {
  const dir = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "..", "..", "art"));
  const files = fs.readdirSync(dir).filter((f) => /\.(png|webp)$/.test(f)).sort();
  console.log("file".padEnd(26), "size".padEnd(10), "lowA px".padStart(8), "dirty%".padStart(7), "hidden%".padStart(8), "edgePx".padStart(7), " flags");
  let bad = 0;
  for (const f of files) {
    const r = await audit(path.join(dir, f));
    const fl = flags(r);
    if (fl.some((x) => x !== "edge")) bad++;
    console.log(f.padEnd(26), `${r.w}x${r.h}`.padEnd(10), String(r.lowPx).padStart(8), (r.dirty * 100).toFixed(1).padStart(7), (r.hidden * 100).toFixed(1).padStart(8), String(r.edge).padStart(7), " " + fl.join(","));
  }
  console.log(`\n${files.length} files, ${bad} flagged (DIRTY/HIDDEN)`);
}
