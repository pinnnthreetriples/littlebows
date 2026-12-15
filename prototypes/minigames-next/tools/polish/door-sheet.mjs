// node tools/polish/door-sheet.mjs <out.png> <cols> <scale> <frame.png>... : frames side by side (scaled), for a storyboard.
import sharp from "sharp";
const [out, cols, scale, ...files] = process.argv.slice(2);
const imgs = [];
for (const f of files) {
  const m = await sharp(f).metadata();
  const w = Math.round(m.width * +scale), h = Math.round(m.height * +scale);
  imgs.push({ buf: await sharp(f).resize(w, h).png().toBuffer(), w, h });
}
const c = +cols, rows = Math.ceil(imgs.length / c), cw = imgs[0].w + 6, ch = imgs[0].h + 6;
await sharp({ create: { width: cw * c, height: ch * rows, channels: 3, background: "#222" } })
  .composite(imgs.map((im, i) => ({ input: im.buf, left: (i % c) * cw + 3, top: Math.floor(i / c) * ch + 3 })))
  .png().toFile(out);
console.log(out);
