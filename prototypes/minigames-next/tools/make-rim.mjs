// Draws art/bt_rim.png: the thin polished gold rim of the game's button (owner's pick 2026-12-16, variant 1: glass with a
// thin gold rim, no lamps). A pill ring with a soft shadow under it; the glass (bt_glass and its kin) sits in its hole.
// Run: node tools/make-rim.mjs
import sharp from "sharp";
const GW = 737, GH = 218; // the glass picture
const T = 15, PAD = 14; // rim thickness, room for the shadow
const W = GW + 2 * (T + PAD), H = GH + 2 * (T + PAD);
const pill = (inset) => { const x = PAD + inset, y = PAD + inset, w = W - 2 * x, h = H - 2 * y; return `M${x + h / 2},${y} h${w - h} a${h / 2},${h / 2} 0 0 1 0,${h} h${-(w - h)} a${h / 2},${h / 2} 0 0 1 0,${-h} z`; };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3B8"/><stop offset="0.18" stop-color="#FFD24A"/><stop offset="0.5" stop-color="#F2A413"/><stop offset="0.82" stop-color="#C97800"/><stop offset="1" stop-color="#FFC436"/></linearGradient>
<linearGradient id="hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="sh" x="-10%" y="-20%" width="120%" height="150%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<path d="${pill(1)}" transform="translate(0,7)" fill="#1a0540" fill-opacity="0.55" filter="url(#sh)" fill-rule="evenodd"/>
<path d="${pill(0)} ${pill(T)}" fill="url(#g)" fill-rule="evenodd"/>
<path d="${pill(0)} ${pill(1.6)}" fill="#8A4A00" fill-opacity="0.75" fill-rule="evenodd"/>
<path d="${pill(T - 2.2)} ${pill(T)}" fill="#7A3E00" fill-opacity="0.8" fill-rule="evenodd"/>
<path d="${pill(3)} ${pill(7)}" fill="url(#hi)" fill-rule="evenodd"/>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile("art/bt_rim.png");
console.log("art/bt_rim.png", W, H, "hole", GW, GH, "at", T + PAD);
