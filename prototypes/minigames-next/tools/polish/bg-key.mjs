// node tools/polish/bg-key.mjs — makes the backdrop's pictures in art/ from the ChatGPT renders in trash/polish-09/raw/:
//   bg_far.jpg        c-far-1.png   (opaque hall)
//   bg_side_l/r.png   c-side-1.png  (green #00FF00 keyed out; left and right edge strips, full height)
//   bg_near_l/r.jpg   c-near-1.png  (black background, drawn with the add blend; edge strips)
import sharp from "sharp";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..", "..");
const raw = (n) => path.join(root, "trash", "polish-09", "raw", n);
const art = (n) => path.join(root, "art", n);
const SIDE = 270, NEAR = 340; // strip widths in source px (of 1024)

await sharp(raw("c-far-1.png")).modulate({ brightness: 0.9 }).jpeg({ quality: 88 }).toFile(art("bg_far.jpg"));

const strip = (img, left, width, h) => img.clone().extract({ left, top: 0, width, height: h });
const near = sharp(raw("c-near-1.png"));
const nm = await near.metadata();
await strip(near, 0, NEAR, nm.height).jpeg({ quality: 88 }).toFile(art("bg_near_l.jpg"));
await strip(near, nm.width - NEAR, NEAR, nm.height).jpeg({ quality: 88 }).toFile(art("bg_near_r.jpg"));

// green key: alpha from how far green sticks out over red/blue, then despill the rim; a pixel of the rim shaved
const { data, info } = await sharp(raw("c-side-1.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const T0 = 30, T1 = 110;
for (let i = 0; i < data.length; i += 4) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const spill = g - Math.max(r, b);
  const a = 1 - Math.min(1, Math.max(0, (spill - T0) / (T1 - T0)));
  if (spill > T0) data[i + 1] = Math.max(r, b);
  data[i + 3] = Math.round(a * 255);
}
const a1 = Buffer.alloc(W * H);
for (let i = 0; i < W * H; i++) a1[i] = data[i * 4 + 3];
const { data: a2, info: ai } = await sharp(a1, { raw: { width: W, height: H, channels: 1 } }).blur(0.8).linear(1.6, -0.45 * 255).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < W * H; i++) data[i * 4 + 3] = a2[i * ai.channels];
const keyed = sharp(data, { raw: { width: W, height: H, channels: 4 } });
await strip(keyed, 0, SIDE, H).png().toFile(art("bg_side_l.png"));
await strip(keyed, W - SIDE, SIDE, H).png().toFile(art("bg_side_r.png"));
console.log("done");
