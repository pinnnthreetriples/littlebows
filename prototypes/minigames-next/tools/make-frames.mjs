// Cuts the game's button frames (owner's pick 2026-12-16, round 2, variant C: a thick bevelled gold frame with scrolls
// and a gold star at each end) out of the pictures ChatGPT drew (docs/review/buttons/frameC-*.png):
//   art/bt_frame.png    the pill: left end, a uniform middle (it stretches: 9-slice 420 | 160 | 420), right end
//   art/bt_rim_box.png  the rounded box of the chest's ПРОДАТЬ / ОСТАВИТЬ, cut off its magenta background
// Run: node tools/make-frames.mjs
import sharp from "sharp";
const SRC = "docs/review/buttons/";
{
  const t = await sharp(SRC + "frameC-1.png").trim({ threshold: 10 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = t.info.width, H = t.info.height, CAP = 420, MID = 160;
  const img = (b) => sharp(b, { raw: { width: W, height: H, channels: 4 } });
  const left = await img(t.data).extract({ left: 0, top: 0, width: CAP, height: H }).png().toBuffer();
  const right = await img(t.data).extract({ left: W - CAP, top: 0, width: CAP, height: H }).png().toBuffer();
  // the middle: the last column of the left end blended into the first of the right one (no seam, no glint)
  const two = Buffer.alloc(2 * H * 4);
  for (let y = 0; y < H; y++) for (let k = 0; k < 4; k++) {
    two[(y * 2) * 4 + k] = t.data[(y * W + CAP - 1) * 4 + k];
    two[(y * 2 + 1) * 4 + k] = t.data[(y * W + W - CAP) * 4 + k];
  }
  const mid = await sharp(two, { raw: { width: 2, height: H, channels: 4 } }).resize(MID * 2, H, { fit: "fill", kernel: "linear" }).extract({ left: MID / 2, top: 0, width: MID, height: H }).png().toBuffer();
  await sharp({ create: { width: CAP * 2 + MID, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: left, left: 0, top: 0 }, { input: mid, left: CAP, top: 0 }, { input: right, left: CAP + MID, top: 0 }]).png().toFile("art/bt_frame.png");
  console.log("art/bt_frame.png", CAP * 2 + MID, H);
}
{
  const { data, info } = await sharp(SRC + "frameC-3.png").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], m = Math.min(r, b) - g; // how magenta
    const a = m > 150 ? 0 : m < 60 ? 255 : Math.round((255 * (150 - m)) / 90);
    data[i + 3] = a;
    if (a < 255) data[i + 2] = Math.min(b, g); // the pink fringe back to gold
  }
  const o = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).trim({ threshold: 5 }).png().toFile("art/bt_rim_box.png");
  console.log("art/bt_rim_box.png", o.width, o.height);
}
