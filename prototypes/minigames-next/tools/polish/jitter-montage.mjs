// node tools/polish/jitter-montage.mjs <tag> <count> : stacks docs/.../10-text-jitter/{before,after}-rest<tag>-<n>.png pairs into rest-compare<tag>.png
// (left: before, right: after, each enlarged 3x without smoothing so single pixels can be seen)
import path from "node:path";
import sharp from "sharp";
const [tag = "-tall", count = "7"] = process.argv.slice(2);
const dir = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "10-text-jitter");
const cells = [];
let y = 0, W = 0;
for (let n = 1; n <= Number(count); n++) {
  const pair = [];
  for (const p of ["before", "after"]) {
    const f = path.join(dir, `${p}-rest${tag}-${n}.png`);
    const m = await sharp(f).metadata();
    pair.push({ buf: await sharp(f).resize(m.width * 3, m.height * 3, { kernel: "nearest" }).png().toBuffer(), w: m.width * 3, h: m.height * 3 });
  }
  const h = Math.max(pair[0].h, pair[1].h);
  cells.push({ input: pair[0].buf, left: 0, top: y }, { input: pair[1].buf, left: pair[0].w + 16, top: y });
  W = Math.max(W, pair[0].w + 16 + pair[1].w);
  y += h + 12;
}
await sharp({ create: { width: W, height: y, channels: 3, background: "#222" } }).composite(cells).png().toFile(path.join(dir, `rest-compare${tag}.png`));
