// node tools/polish/sheet.mjs out.png scale bg name... : contact sheet of art/ pictures on a given background, rotated 0/37/90/143.
import path from "node:path";
import sharp from "sharp";
const [out, scale, bg, ...names] = process.argv.slice(2);
const dir = process.env.ART_DIR ? path.resolve(process.env.ART_DIR) : path.resolve(import.meta.dirname, "..", "..", "art"); // ART_DIR=trash/art-before-alpha: the masters before the clean-up
const ANG = [0, 37, 90, 143];
const cells = [];
let W = 0, H = 0;
for (const n of names) {
  const row = [];
  for (const a of ANG) {
    let img = sharp(path.join(dir, n + ".png"));
    const m = await img.metadata();
    img = sharp(await img.resize(Math.round(m.width * +scale / 3), Math.round(m.height * +scale / 3), { kernel: "lanczos3" }).png().toBuffer());
    if (a) img = sharp(await img.rotate(a, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
    const buf = await img.flatten({ background: bg }).png().toBuffer();
    const mm = await sharp(buf).metadata();
    row.push({ buf, w: mm.width, h: mm.height });
  }
  cells.push(row);
}
const cw = Math.max(...cells.flat().map((c) => c.w)) + 8, ch = Math.max(...cells.flat().map((c) => c.h)) + 8;
W = cw * ANG.length; H = ch * cells.length;
await sharp({ create: { width: W, height: H, channels: 3, background: bg } })
  .composite(cells.flatMap((row, r) => row.map((c, i) => ({ input: c.buf, left: i * cw + 4, top: r * ch + 4 }))))
  .png().toFile(out);
console.log(out, W, H);
