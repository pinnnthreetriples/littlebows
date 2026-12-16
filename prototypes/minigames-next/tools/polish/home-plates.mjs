// node tools/polish/home-plates.mjs out.jpg  file:x:y:w:h ...  : plate crops (CSS px of 2x shots) stacked in one picture.
import sharp from "sharp";
const [out, ...specs] = process.argv.slice(2);
const parts = [];
for (const s of specs) {
  const [f, x, y, w, h] = s.split(":");
  parts.push({ b: await sharp(f).extract({ left: +x * 2, top: +y * 2, width: +w * 2, height: +h * 2 }).resize({ width: 780 }).png().toBuffer(), h: Math.round((+h / +w) * 780) });
}
const H = parts.reduce((a, p) => a + p.h + 8, 0);
let top = 0;
await sharp({ create: { width: 780, height: H, channels: 3, background: "#222" } }).composite(parts.map((p) => { const c = { input: p.b, left: 0, top }; top += p.h + 8; return c; })).jpeg({ quality: 85 }).toFile(out);
