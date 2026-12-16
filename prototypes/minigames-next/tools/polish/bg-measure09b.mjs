// node tools/polish/bg-measure09b.mjs <sketch> <mock.jpg> <bgOnly.png> [...triples]   (bgOnly: the 390x844 view without the interface)
// Numbers for a background sketch at 390x844 (sketch cropped "cover"): mean luma 0..255 behind the wheel, ticker, discount
// plate and game tiles; mean luma of the interface's golden frames (hue 35-55, from the mock); share of warm pixels (red/yellow/gold).
import sharp from "sharp";
import path from "node:path";
const W = 390, H = 844;
const ZONES = { wheel: [60, 210, 330, 490], ticker: [20, 72, 370, 108], plate: [20, 600, 370, 660], tiles: [20, 675, 370, 795] };
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx / 255];
};
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 3) {
  const bg = await sharp(path.resolve(args[i + 2])).resize(W, H, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const sk = await sharp(path.resolve(args[i])).resize(W, H, { fit: "cover" }).removeAlpha().raw().toBuffer();
  const out = { name: path.basename(args[i]) };
  for (const [k, [x0, y0, x1, y1]] of Object.entries(ZONES)) {
    let s = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * W + x) * 3; s += luma(bg[o], bg[o + 1], bg[o + 2]); n++; }
    out[k] = +(s / n).toFixed(1);
  }
  let warm = 0;
  for (let o = 0; o < sk.length; o += 3) { const [h, s, v] = hsv(sk[o], sk[o + 1], sk[o + 2]); if ((h <= 70 || h >= 340) && s > 0.25 && v > 0.2) warm++; }
  out.warmPct = +((warm / (W * H)) * 100).toFixed(3);
  const mk = await sharp(path.resolve(args[i + 1])).resize(W, H, { fit: "fill" }).removeAlpha().raw().toBuffer();
  let gs = 0, gn = 0;
  for (let o = 0; o < mk.length; o += 3) { const [h, s, v] = hsv(mk[o], mk[o + 1], mk[o + 2]); if (h >= 35 && h <= 55 && s > 0.5 && v > 0.6) { gs += luma(mk[o], mk[o + 1], mk[o + 2]); gn++; } }
  out.gold = +(gs / gn).toFixed(1);
  out.goldPx = gn;
  out.ratio = Object.fromEntries(Object.keys(ZONES).map((k) => [k, +(out.gold / out[k]).toFixed(1)]));
  console.log(JSON.stringify(out));
}
