// The title ribbon of the window, drawn on its own canvas every frame; the title letters ride its wave.
import { color } from "../ds/tokens.js";

// The ribbon is cloth: drawn in thin vertical strips that ride a travelling wave (the tails flap most, the middle
// barely moves), with light and shade on the slopes, a light band crossing it, and its stars as a separate layer.
const RW = 362,
  RPAD = 14,
  STARS = [
    [60, 88, 0],
    [302, 88, 1.7],
  ];
// RIBBON in layers: two tails behind (each swings and flutters on its own), the banner in front riding the wave,
// and two separate gold stars pinned where the banner rolls. RB.tail / RB.star drive the unfurl and the star pop.
const BX = 16,
  BW = 330,
  TW = 86;

export function makeRibbon(w, band) {
  const { art, DPR, REDUCED } = w;
  const RB = { tail: 1, star: 1 };
  let rcx = null,
    rimg = null,
    slots = [];
  const wave = (px) => {
    if (REDUCED) return 0;
    const t = w.t,
      d = (px - 181) / 181,
      k = d * d;
    return k * (6.5 * Math.sin(t * 2.7 - Math.abs(d) * 4.4) + 2.6 * Math.sin(t * 4.6 + d * 3.1));
  };

  /** A new window: size the ribbon canvas, load its pictures in the window's tone, find the title letters that ride it. */
  function setup(rc, tone, title) {
    rc.width = Math.ceil(RW * DPR);
    rc.height = Math.ceil((140 + RPAD * 2) * DPR);
    rcx = rc.getContext("2d");
    const sfx = tone === "legend" ? "" : "_" + tone,
      ld = (n) => {
        const im = new Image();
        im.src = `art/${n}.png`;
        return im;
      };
    const R = { band: ld("rb_band" + sfx), tl: ld("rb_tail_l" + sfx), tr: ld("rb_tail_r" + sfx), star: ld("rb_star"), ok: false };
    rimg = R;
    Promise.all([R.band, R.tl, R.tr, R.star].map((im) => im.decode().catch(() => 0))).then(() => {
      R.ok = R.band.naturalWidth > 0;
    });
    slots = [...title.el.children].map((s) => ({ el: s, x: parseFloat(s.style.left) + parseFloat(s.style.transformOrigin) }));
  }

  function draw() {
    if (!rcx || !rimg || !rimg.ok) return;
    const t = w.t,
      { band: bi, tl, tr, star } = rimg,
      BH = (BW * bi.naturalHeight) / bi.naturalWidth,
      Wd = rcx.canvas.width,
      SD = 3,
      mv = REDUCED ? 0 : 1;
    rcx.setTransform(DPR, 0, 0, DPR, 0, 0);
    rcx.globalCompositeOperation = "source-over";
    rcx.globalAlpha = 1;
    rcx.clearRect(0, 0, RW + 2, 200);
    for (const [im, ax, dir, ph] of [
      [tl, BX + 72, -1, 0],
      [tr, BX + BW - 72, 1, 1.9],
    ]) {
      const th = (TW * im.naturalHeight) / im.naturalWidth,
        k = Math.max(0, RB.tail);
      rcx.save();
      rcx.translate(ax, RPAD + BH * 0.76 + wave(ax));
      rcx.rotate(dir * (0.2 + mv * (0.07 * Math.sin(t * 1.9 + ph) + 0.03 * Math.sin(t * 4.3 + ph))));
      rcx.transform(1, mv * dir * 0.1 * Math.sin(t * 2.7 + ph + 1), 0, 1 + mv * 0.05 * Math.sin(t * 3.3 + ph), 0, 0);
      rcx.scale(k, 0.6 + 0.4 * Math.min(1, k));
      rcx.drawImage(im, dir < 0 ? -TW : 0, -th / 2, TW, th);
      rcx.restore();
    }
    // banner: strips are whole device pixels wide, so no seams show between them
    rcx.setTransform(1, 0, 0, 1, 0, 0);
    const fd = bi.naturalWidth / (BW * DPR),
      x0 = Math.round(BX * DPR),
      x1 = Math.round((BX + BW) * DPR);
    for (let dx = x0; dx < x1; dx += SD)
      rcx.drawImage(bi, (dx - x0) * fd, 0, SD * fd, bi.naturalHeight, dx, (RPAD + wave((dx + SD / 2) / DPR)) * DPR, SD, BH * DPR);
    rcx.globalCompositeOperation = "source-atop";
    for (let dx = 0; dx < Wd; dx += SD) {
      const mx = (dx + SD / 2) / DPR,
        sl = wave(mx + 3) - wave(mx - 3);
      if (Math.abs(sl) < 0.08) continue;
      rcx.fillStyle = sl < 0 ? color("gold-1", Math.min(0.3, -sl * 0.16)) : color("ink-4", Math.min(0.34, sl * 0.18));
      rcx.fillRect(dx, 0, SD, rcx.canvas.height);
    }
    rcx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const ph = (t % 3.4) / 1.15;
    if (ph < 1 && !REDUCED) {
      rcx.save();
      rcx.translate(-110 + ph * (RW + 220), -70);
      rcx.rotate(0.38);
      rcx.globalAlpha = 0.8;
      rcx.drawImage(band, 0, 0, 90, 320);
      rcx.restore();
    }
    rcx.globalCompositeOperation = "source-over";
    for (const [sx, sy, p] of STARS) {
      const pulse = mv * Math.pow(Math.max(0, Math.sin(t * 2.1 + p)), 6),
        k = Math.max(0, RB.star),
        d = 40 * k * (1 + 0.2 * pulse),
        dh = (d * star.naturalHeight) / star.naturalWidth;
      if (k < 0.02) continue;
      rcx.save();
      rcx.translate(sx, RPAD + sy + wave(sx));
      rcx.rotate(mv * (0.16 * Math.sin(t * 1.6 + p) + (1 - Math.min(1, k)) * 3));
      rcx.shadowColor = color("ink-4", 0.55);
      rcx.shadowBlur = 5 * DPR;
      rcx.shadowOffsetY = 2 * DPR;
      rcx.drawImage(star, -d / 2, -dh / 2, d, dh);
      rcx.shadowColor = "transparent";
      if (pulse > 0.02) {
        rcx.globalCompositeOperation = "lighter";
        rcx.globalAlpha = pulse * 0.7;
        rcx.drawImage(star, -d / 2, -dh / 2, d, dh);
        const g = 46 * pulse;
        rcx.globalAlpha = pulse;
        rcx.drawImage(art.fx_glint, -d * 0.2 - g / 2, -dh * 0.22 - g / 2, g, g);
      }
      rcx.restore();
    }
    for (const s of slots) s.el.style.translate = `0px ${wave(s.x).toFixed(2)}px`;
  }

  return { RB, setup, draw };
}
