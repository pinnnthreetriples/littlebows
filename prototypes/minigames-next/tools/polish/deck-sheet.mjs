// node tools/polish/deck-sheet.mjs <out-name> <cols> <width> <file> ... : a contact sheet of shots from
// docs/review/polish/06-deck-keys/ (each file name without .png) side by side, `width` px each.
import path from "node:path";
import sharp from "sharp";
const [name, cols, width, ...files] = process.argv.slice(2);
const dir = path.resolve(import.meta.dirname, "..", "..", "trash", "polish-06-deck-keys"), outDir = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "06-deck-keys");
const cells = [];
for (const f of files) cells.push(await sharp(path.join(dir, f + ".png")).resize({ width: +width }).png().toBuffer());
const metas = await Promise.all(cells.map((c) => sharp(c).metadata()));
const ch = Math.max(...metas.map((m) => m.height)), n = +cols, rows = Math.ceil(cells.length / n), gap = 6;
await sharp({ create: { width: n * (+width + gap), height: rows * (ch + gap), channels: 3, background: "#222" } })
  .composite(cells.map((input, i) => ({ input, left: (i % n) * (+width + gap), top: Math.floor(i / n) * (ch + gap) })))
  .jpeg({ quality: 85 }).toFile(path.join(outDir, name + ".jpg"));
console.log(name);
