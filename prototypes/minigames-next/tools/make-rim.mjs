// Draws the thin polished gold rims of the game's buttons (owner's pick 2026-12-16, variant 1: glass with a thin gold
// rim, no lamps): a ring with a soft shadow under it; the glass sits in its hole.
//   art/bt_rim.png      a pill, for the glass pills (bt_glass and its kin, 737 × 218)
//   art/bt_rim_box.png  a rounded box, for the chest's ПРОДАТЬ / ОСТАВИТЬ glass (bt_choice_*, 1450 × 714, corners 141)
// Run: node tools/make-rim.mjs
import sharp from "sharp";
async function rim(file, GW, GH, R, T, PAD) {
  const W = GW + 2 * (T + PAD), H = GH + 2 * (T + PAD);
  const box = (inset) => { const x = PAD + inset, y = PAD + inset, w = W - 2 * x, h = H - 2 * y, r = Math.min(h / 2, R + T - inset); return `M${x + r},${y} h${w - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 ${-r},${r} h${-(w - 2 * r)} a${r},${r} 0 0 1 ${-r},${-r} v${-(h - 2 * r)} a${r},${r} 0 0 1 ${r},${-r} z`; };
  const k = T / 15;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3B8"/><stop offset="0.18" stop-color="#FFD24A"/><stop offset="0.5" stop-color="#F2A413"/><stop offset="0.82" stop-color="#C97800"/><stop offset="1" stop-color="#FFC436"/></linearGradient>
<linearGradient id="hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="sh" x="-10%" y="-20%" width="120%" height="150%"><feGaussianBlur stdDeviation="${5 * k}"/></filter>
</defs>
<path d="${box(k)}" transform="translate(0,${7 * k})" fill="#1a0540" fill-opacity="0.55" filter="url(#sh)"/>
<path d="${box(0)} ${box(T)}" fill="url(#g)" fill-rule="evenodd"/>
<path d="${box(0)} ${box(1.6 * k)}" fill="#8A4A00" fill-opacity="0.75" fill-rule="evenodd"/>
<path d="${box(T - 2.2 * k)} ${box(T)}" fill="#7A3E00" fill-opacity="0.8" fill-rule="evenodd"/>
<path d="${box(3 * k)} ${box(7 * k)}" fill="url(#hi)" fill-rule="evenodd"/>
</svg>`;
  // the shadow's hole: nothing is drawn inside the ring (the glass may be see-through at its edge)
  const hole = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="${box(T)}" fill="#fff"/></svg>`);
  await sharp(Buffer.from(svg)).composite([{ input: hole, blend: "dest-out" }]).png().toFile(file);
  console.log(file, W, H, "hole", GW, GH, "at", T + PAD);
}
await rim("art/bt_rim.png", 737, 218, 109, 15, 14);
await rim("art/bt_rim_box.png", 1450, 714, 141, 36, 34);
