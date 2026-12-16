// node tools/polish/bg-sheet09b.mjs <out.jpg> <mock-a> <mock-b> <mock-c>: the three mock-ups side by side, captions a / b / v.
import sharp from "sharp";
import path from "node:path";
const [out, ...mocks] = process.argv.slice(2);
const CW = 506, GAP = 20, CAP = 56, CH = Math.round(CW * 844 / 390);
const caps = ["а  ночной парк огней", "б  набережная", "в  сад с фонариками"];
const W = CW * 3 + GAP * 4, H = CH + CAP + GAP;
const layers = [];
for (let i = 0; i < 3; i++) {
  const x = GAP + i * (CW + GAP);
  layers.push({ input: await sharp(path.resolve(mocks[i])).resize(CW, CH).toBuffer(), left: x, top: CAP });
  layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CAP}"><text x="${CW / 2}" y="38" font-size="30" font-family="Arial" fill="#ffffff" text-anchor="middle">${caps[i]}</text></svg>`), left: x, top: 0 });
}
await sharp({ create: { width: W, height: H, channels: 3, background: "#14141c" } }).composite(layers).jpeg({ quality: 80 }).toFile(path.resolve(out));
console.log(W, H);
