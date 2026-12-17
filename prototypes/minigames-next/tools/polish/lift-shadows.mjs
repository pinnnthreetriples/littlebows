// node tools/polish/lift-shadows.mjs <name> [--write] : lifts crushed blacks of a PNG master in art/ (used for eb_box: the inside of
// the open box was near-black, green channel 2 of 255, and on the wheel it read as a black wedge / black stripes).
// Every solid pixel darker than FLOOR luma is pulled toward INK (the box's own deep violet) by how far under the floor it is:
// the gradient and the crease stay, the black goes. Pixels at or above FLOOR are not touched. Old file to trash/art-before-alpha/.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { luma } from "./alpha-core.mjs";

const FLOOR = 70, INK = [112, 24, 140];
const root = path.resolve(import.meta.dirname, "..", "..");
const name = process.argv[2], write = process.argv.includes("--write");
const file = path.join(root, "art", name + ".png");
const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const out = Buffer.from(data);
let n = 0, before = 255, after = 255;
for (let i = 0; i < data.length; i += 4) {
  if (data[i + 3] < 255) continue;
  const l = luma(data[i], data[i + 1], data[i + 2]);
  if (l >= FLOOR) continue;
  const w = ((FLOOR - l) / FLOOR) ** 1.5 * 0.55;
  for (let c = 0; c < 3; c++) out[i + c] = Math.round(data[i + c] + (INK[c] - data[i + c]) * w);
  n++; before = Math.min(before, l); after = Math.min(after, luma(out[i], out[i + 1], out[i + 2]));
}
console.log(name, "lifted", n, "px; darkest luma", before.toFixed(1), "->", after.toFixed(1));
if (write) {
  const trash = path.join(root, "trash", "art-before-alpha");
  fs.mkdirSync(trash, { recursive: true });
  if (!fs.existsSync(path.join(trash, name + ".png"))) fs.copyFileSync(file, path.join(trash, name + ".png"));
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 9 }).toFile(file + ".tmp");
  fs.renameSync(file + ".tmp", file);
}
