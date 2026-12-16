// node tools/polish/bg-key09c.mjs — makes the night garden's pictures in art/ from the ChatGPT renders in trash/polish-09c/raw/:
//   bg_far.jpg          far-1.png   (opaque far garden: sky, dark bushes, far lights, glossy path)
//   bg_side_l/r.png     side-1.png  (green #00FF00 keyed out; the foliage frame's left and right edge strips, full height)
//   bg_lan_t1..3/p1..3  lant-1.png  (3x2 sheet of lanterns on green: turquoise top row, pink-lilac bottom; keyed, halo dropped, trimmed)
//   bg_glow.png         (no render: a white soft round glow, tinted and added in code)
import sharp from "sharp";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..", "..");
const raw = (n) => path.join(root, "trash", "polish-09c", "raw", n);
const art = (n) => path.join(root, "art", n);
const SIDE = 270; // strip width in source px (of 851)

/** green key: alpha from how far green sticks out over red/blue, then despill; the rim shaved a little */
async function key(file, t0, t1, shave, pink = false) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const orig = Buffer.from(data);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const spill = g - Math.max(r, b);
    const a = 1 - Math.min(1, Math.max(0, (spill - t0) / (t1 - t0)));
    if (spill > 0) data[i + 1] = Math.max(r, b);
    data[i + 3] = Math.round(a * 255);
  }
  const a1 = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) a1[i] = data[i * 4 + 3];
  if (pink) {
    // the pale halo of a pink lantern blends to grey, not green, so the key keeps it: keep only what is pinker than red-over-green,
    // then close the white core's hole (grow, shrink)
    for (let i = 0; i < W * H; i++) a1[i] = Math.round(255 * Math.min(1, Math.max(0, (orig[i * 4] - orig[i * 4 + 1]) / 40, (150 - orig[i * 4 + 1]) / 30)));
    const grow = async (buf, up) => (await sharp(buf, { raw: { width: W, height: H, channels: 1 } }).blur(14).linear(up ? 14 : 14, up ? 0 : -13 * 255).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true }));
    const d = await grow(a1, true);
    const dm = Buffer.alloc(W * H);
    for (let i = 0; i < W * H; i++) dm[i] = d.data[i * d.info.channels];
    const e = await grow(dm, false);
    for (let i = 0; i < W * H; i++) a1[i] = Math.max(a1[i], e.data[i * e.info.channels]);
    for (let i = 0; i < W * H; i++) data[i * 4 + 3] = a1[i];
  }
  const { data: a2, info: ai } = await sharp(a1, { raw: { width: W, height: H, channels: 1 } }).blur(0.8).linear(1.6, -shave * 255).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < W * H; i++) data[i * 4 + 3] = a2[i * ai.channels];
  return sharp(data, { raw: { width: W, height: H, channels: 4 } });
}

// the far garden: a touch darker, and darker still towards the bottom (the path's reflections must not outshine the tiles)
{
  const fm = await sharp(raw("far-1.png")).metadata();
  const shade = Buffer.alloc(fm.width * fm.height * 4);
  for (let y = 0; y < fm.height; y++) {
    const t = Math.min(1, Math.max(0, (y / fm.height - 0.72) / 0.28));
    for (let x = 0; x < fm.width; x++) shade[(y * fm.width + x) * 4 + 3] = Math.round(255 * 0.3 * t);
  }
  await sharp(raw("far-1.png")).modulate({ brightness: 0.9 }).composite([{ input: shade, raw: { width: fm.width, height: fm.height, channels: 4 } }]).jpeg({ quality: 88 }).toFile(art("bg_far.jpg"));
}

const side = await key(raw("side-1.png"), 30, 110, 0.45);
const sm = await sharp(raw("side-1.png")).metadata();
const strip = (img, left, width, h) => img.clone().extract({ left, top: 0, width, height: h });
await strip(side, 0, SIDE, sm.height).png().toFile(art("bg_side_l.png"));
await strip(side, sm.width - SIDE, SIDE, sm.height).png().toFile(art("bg_side_r.png"));

const lm = await sharp(raw("lant-1.png")).metadata();
const lanBuf = await (await key(raw("lant-1.png"), 6, 28, 0.62)).png().toBuffer();
const lanPinkBuf = await (await key(raw("lant-1.png"), 6, 28, 0.62, true)).png().toBuffer();
const cw = lm.width / 3, ch = lm.height / 2;
const names = [["t1", 0, 0], ["t2", 1, 0], ["t3", 2, 0], ["p1", 0, 1], ["p2", 1, 1], ["p3", 2, 1]];
for (const [n, cx, cy] of names) {
  const cell = await sharp(cy ? lanPinkBuf : lanBuf).extract({ left: Math.round(cx * cw), top: Math.round(cy * ch), width: Math.round(cw), height: Math.round(ch) }).png().toBuffer();
  const tr = await sharp(cell).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 40 }).png().toBuffer({ resolveWithObject: true });
  await sharp(tr.data).png().toFile(art(`bg_lan_${n}.png`));
  console.log(n, tr.info.width, tr.info.height);
}

// the soft round glow
const G = 128, g = Buffer.alloc(G * G * 4, 255);
for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  const d = Math.hypot(x + 0.5 - G / 2, y + 0.5 - G / 2) / (G / 2);
  const k = Math.max(0, 1 - d);
  g[(y * G + x) * 4 + 3] = Math.round(255 * k * k * (3 - 2 * k));
}
await sharp(g, { raw: { width: G, height: G, channels: 4 } }).png().toFile(art("bg_glow.png"));
console.log("done");
