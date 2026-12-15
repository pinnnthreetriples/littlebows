// node tools/polish/home-sheet.mjs out.png in1.png in2.png ... : puts shots side by side (height-normalised to 1000 px) for one look.
import sharp from "sharp";
const [out, ...ins] = process.argv.slice(2);
const bufs = [];
for (const f of ins) {
  const b = await sharp(f).resize({ height: 800 }).png().toBuffer();
  bufs.push({ b, m: await sharp(b).metadata() });
}
const W = bufs.reduce((a, x) => a + x.m.width + 10, 0);
await sharp({ create: { width: W, height: 800, channels: 3, background: "#222" } })
  .composite(bufs.map((x, i) => ({ input: x.b, left: bufs.slice(0, i).reduce((a, y) => a + y.m.width + 10, 0), top: 0 })))
  .jpeg({ quality: 80 }).toFile(out);
