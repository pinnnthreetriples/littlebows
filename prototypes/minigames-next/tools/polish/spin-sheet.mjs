// node tools/polish/spin-sheet.mjs out.jpg height file1 file2 ... : frames side by side, height-normalised, numbered.
import sharp from "sharp";
const [out, height, ...ins] = process.argv.slice(2);
const h = +height;
const bufs = [];
for (const [i, f] of ins.entries()) {
  const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="26"><rect width="60" height="26" fill="#000" opacity=".6"/><text x="8" y="19" font-size="16" fill="#fff" font-family="Arial">${i + 1}</text></svg>`);
  const b = await sharp(f).resize({ height: h }).composite([{ input: label, left: 0, top: 0 }]).png().toBuffer();
  bufs.push({ b, m: await sharp(b).metadata() });
}
const W = bufs.reduce((a, x) => a + x.m.width + 6, 0);
let x = 0;
await sharp({ create: { width: W, height: h, channels: 3, background: "#222" } })
  .composite(bufs.map((v) => { const o = { input: v.b, left: x, top: 0 }; x += v.m.width + 6; return o; }))
  .jpeg({ quality: 85 }).toFile(out);
console.log(out, W, h);
