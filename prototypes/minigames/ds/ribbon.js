// THE RIBBON, the only one in the game: home sheets, wheel title, win window, profile, deck, room, funnel pages all use it.
// It owns the band's geometry (the cloth below) AND where its title sits (FACE, ribbonTitle): in the centre of the band, on the
// line half-way between the gold rims, turned with the band's arc. A screen chooses the tone and gives the words; it never places text.
// Cloth in layers: two tails behind that swing and flutter on their own, the banner in thin strips riding a travelling wave with
// light and shade on its slopes, a light band crossing it, and two separate gold stars that rock and flash. The title's letters
// ride the same wave. `RB` (tail, star: 0..1) lets the win window unfurl the tails and pop the stars.
import { color, rgb } from "./tokens.js";
import { pic } from "./webp.js";
const RW = 362,
  RPAD = 14,
  BX = 16,
  BW = 330,
  TW = 86,
  STARS = [
    [60, 88, 0],
    [302, 88, 1.7],
  ];

// The centre line of the band's red face (the holder is 362 px wide, the band's top edge is y = 0), measured from the art
// rb_band*.webp (all tones share one shape): y = a·x² + b·x + c. Titles stand on it; max is the width a title may take.
export const FACE = { a: 0.00148, b: -0.527, c: 83, cx: 181, max: 192 };
// the outline and underlay of a title by the band's tone ("" and legend are the red band)
const TITLE_TONE = {
  common: [color("pink-3"), color("ink-4")],
  rare: [color("blue-2"), color("blue-3")],
  epic: [color("violet-14"), color("ink-5")],
  legend: [color("red-11"), color("ink-4")],
  empty: [color("violet-12"), color("ink-3")],
};
/** The title of a ribbon as a drawn letter row (text.js) laid on the band's centre line. TX is the page's makeText(). */
export function ribbonTitle(TX, text, tone = "") {
  const [stroke, under] = TITLE_TONE[tone || "legend"];
  return TX.row(text, "title", { arc: FACE, tone: { stroke, under } });
}

/** The art files a ribbon of this tone draws with (a page may decode them ahead of the first ribbon). */
export const ribbonArt = (tone = "") => [`rb_band${tone && `_${tone}`}`, `rb_tail_l${tone && `_${tone}`}`, `rb_tail_r${tone && `_${tone}`}`, "rb_star", "fx_glint"];

export function makeRibbon(cv, { DPR = 2, tone = "", base = "../art/", still = false, phase = 0 } = {}) {
  cv.width = Math.ceil(RW * DPR);
  cv.height = Math.ceil((140 + RPAD * 2) * DPR);
  const x = cv.getContext("2d"),
    ld = (n) => {
      const im = new Image();
      im.src = pic(base, n);
      im.onerror = () => {
        im.onerror = null;
        im.src = `${base}${n}.png`;
      };
      return im;
    },
    sfx = tone ? `_${tone}` : "";
  const R = { band: ld(`rb_band${sfx}`), tl: ld(`rb_tail_l${sfx}`), tr: ld(`rb_tail_r${sfx}`), star: ld("rb_star"), glint: ld("fx_glint") };
  let ok = false,
    t = phase,
    slots = [];
  // a second try at decoding: after a failed WebP the PNG is on its way
  Promise.all(Object.values(R).map((im) => im.decode().catch(() => im.decode().catch(() => 0)))).then(() => {
    ok = R.band.naturalWidth > 0;
    draw(0);
  });
  const shine = document.createElement("canvas");
  shine.width = 90;
  shine.height = 320;
  {
    const sx = shine.getContext("2d"),
      g = sx.createLinearGradient(0, 0, 90, 0);
    g.addColorStop(0, color("white", 0));
    g.addColorStop(0.5, color("white", 0.85));
    g.addColorStop(1, color("white", 0));
    sx.fillStyle = g;
    sx.fillRect(0, 0, 90, 320);
  }
  const mv = still ? 0 : 1,
    RB = { tail: 1, star: 1 };
  const wave = (px) => {
    if (!mv) return 0;
    const d = (px - 181) / 181,
      k = d * d;
    return k * (6.5 * Math.sin(t * 2.7 - Math.abs(d) * 4.4) + 2.6 * Math.sin(t * 4.6 + d * 3.1));
  };

  function draw(dt) {
    if (!ok) return;
    t += Math.min(0.05, dt);
    const { band: bi, tl, tr, star } = R,
      BH = (BW * bi.naturalHeight) / bi.naturalWidth,
      Wd = cv.width,
      SD = 3;
    x.setTransform(DPR, 0, 0, DPR, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    x.clearRect(0, 0, RW + 2, 200);
    for (const [im, ax, dir, ph] of [
      [tl, BX + 72, -1, 0],
      [tr, BX + BW - 72, 1, 1.9],
    ]) {
      const th = (TW * im.naturalHeight) / im.naturalWidth,
        k = Math.max(0, RB.tail);
      x.save();
      x.translate(ax, RPAD + BH * 0.76 + wave(ax));
      x.rotate(dir * (0.2 + mv * (0.07 * Math.sin(t * 1.9 + ph) + 0.03 * Math.sin(t * 4.3 + ph))));
      x.transform(1, mv * dir * 0.1 * Math.sin(t * 2.7 + ph + 1), 0, 1 + mv * 0.05 * Math.sin(t * 3.3 + ph), 0, 0);
      x.scale(k, 0.6 + 0.4 * Math.min(1, k));
      x.drawImage(im, dir < 0 ? -TW : 0, -th / 2, TW, th);
      x.restore();
    }
    // banner: strips are whole device pixels wide, so no seams show between them
    x.setTransform(1, 0, 0, 1, 0, 0);
    const fd = bi.naturalWidth / (BW * DPR),
      x0 = Math.round(BX * DPR),
      x1 = Math.round((BX + BW) * DPR);
    for (let dx = x0; dx < x1; dx += SD)
      x.drawImage(bi, (dx - x0) * fd, 0, SD * fd, bi.naturalHeight, dx, (RPAD + wave((dx + SD / 2) / DPR)) * DPR, SD, BH * DPR);
    x.globalCompositeOperation = "source-atop";
    for (let dx = 0; dx < Wd; dx += SD) {
      const mx = (dx + SD / 2) / DPR,
        sl = wave(mx + 3) - wave(mx - 3);
      if (Math.abs(sl) < 0.08) continue;
      x.fillStyle = sl < 0 ? `rgba(${rgb("gold-1")},${Math.min(0.3, -sl * 0.16)})` : `rgba(${rgb("ink-4")},${Math.min(0.34, sl * 0.18)})`;
      x.fillRect(dx, 0, SD, cv.height);
    }
    x.setTransform(DPR, 0, 0, DPR, 0, 0);
    const ph = (t % 3.4) / 1.15;
    if (ph < 1 && mv) {
      x.save();
      x.translate(-110 + ph * (RW + 220), -70);
      x.rotate(0.38);
      x.globalAlpha = 0.8;
      x.drawImage(shine, 0, 0, 90, 320);
      x.restore();
    }
    x.globalCompositeOperation = "source-over";
    for (const [sx, sy, p] of STARS) {
      const pulse = mv * Math.pow(Math.max(0, Math.sin(t * 2.1 + p)), 6),
        k = Math.max(0, RB.star),
        d = 40 * k * (1 + 0.2 * pulse),
        dh = (d * star.naturalHeight) / star.naturalWidth;
      if (k < 0.02) continue;
      x.save();
      x.translate(sx, RPAD + sy + wave(sx));
      x.rotate(mv * 0.16 * Math.sin(t * 1.6 + p) + (1 - Math.min(1, k)) * 3);
      x.shadowColor = color("ink-4", 0.55);
      x.shadowBlur = 5 * DPR;
      x.shadowOffsetY = 2 * DPR;
      x.drawImage(star, -d / 2, -dh / 2, d, dh);
      x.shadowColor = "transparent";
      if (pulse > 0.02) {
        x.globalCompositeOperation = "lighter";
        x.globalAlpha = pulse * 0.7;
        x.drawImage(star, -d / 2, -dh / 2, d, dh);
        const g = 46 * pulse;
        x.globalAlpha = pulse;
        x.drawImage(R.glint, -d * 0.2 - g / 2, -dh * 0.22 - g / 2, g, g);
      }
      x.restore();
    }
    for (const s of slots) s.el.style.translate = `0px ${wave(s.x).toFixed(2)}px`;
  }
  // the title's letters (a text.js arc row) ride the banner's wave
  const ride = (row) => {
    slots = [...row.el.children].map((s) => ({ el: s, x: parseFloat(s.style.left) + parseFloat(s.style.transformOrigin) }));
  };
  return { draw, ride, RB };
}
