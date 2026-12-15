// node tools/polish/bg-key.mjs  — makes art/bg_far.jpg, art/bg_mid.png (green key cut out), art/bg_near.jpg
// from the ChatGPT renders in trash/polish-09/raw/ (far-N.png, mid-N.png, near-N.png; N from FAR/MID/NEAR env, default 1).
import sharp from "sharp";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..", "..");
const raw = (n) => path.join(root, "trash", "polish-09", "raw", n);
const art = (n) => path.join(root, "art", n);
const N = (k) => process.env[k] ?? "1";

await sharp(raw(`far-${N("FAR")}.png`)).jpeg({ quality: 88 }).toFile(art("bg_far.jpg"));
await sharp(raw(`near-${N("NEAR")}.png`)).jpeg({ quality: 88 }).toFile(art("bg_near.jpg"));

// green key: alpha from how far green sticks out over red/blue, then despill the rim
const { data, info } = await sharp(raw(`mid-${N("MID")}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const T0 = 30, T1 = 110; // spill below T0: opaque; above T1: gone
for (let i = 0; i < data.length; i += 4) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const spill = g - Math.max(r, b);
  let a = 1 - Math.min(1, Math.max(0, (spill - T0) / (T1 - T0)));
  if (spill > T0) data[i + 1] = Math.max(r, b); // despill
  data[i + 3] = Math.round(a * 255);
}
// shave the rim: blur the alpha a little, then raise its contrast so the edge moves in by about a pixel
const W = info.width, H = info.height;
const a1 = Buffer.alloc(W * H);
for (let i = 0; i < W * H; i++) a1[i] = data[i * 4 + 3];
const { data: a2, info: ai } = await sharp(a1, { raw: { width: W, height: H, channels: 1 } }).blur(0.8).linear(1.6, -0.45 * 255).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < W * H; i++) data[i * 4 + 3] = a2[i * ai.channels];
// the top 224 px are empty: cut them (the packer does not trim)
const CUT = 224;
await sharp(data, { raw: { width: W, height: H, channels: 4 } }).extract({ left: 0, top: CUT, width: W, height: H - CUT }).png().toFile(art("bg_mid.png"));
console.log("done", W, H);
