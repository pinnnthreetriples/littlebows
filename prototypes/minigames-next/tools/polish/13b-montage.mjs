// node tools/polish/13b-montage.mjs <out.png> <height> <in1.png> <in2.png> ... : the shots side by side, each scaled to <height>
import sharp from "sharp";
const [out, h, ...ins] = process.argv.slice(2);
const H = Number(h);
const parts = await Promise.all(ins.map(async (f) => { const b = await sharp(f).resize({ height: H }).png().toBuffer(); return { b, w: (await sharp(b).metadata()).width }; }));
const W = parts.reduce((a, p) => a + p.w + 8, -8);
let x = 0;
await sharp({ create: { width: W, height: H, channels: 3, background: "#111" } }).composite(parts.map((p) => { const c = { input: p.b, left: x, top: 0 }; x += p.w + 8; return c; })).jpeg({ quality: 58, mozjpeg: true }).toFile(out);
