// What every prize rig is drawn with: the parts baked once with their shadow, put() to place a part by its pivot,
// a glow switch, twinkling sparks, and the small motion curves the rigs share.
import { color } from "../tokens.js";
import { canvas, clamp01 } from "../env.js";

export const D2R = Math.PI / 180;
export const outCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
export const inCubic = (u) => Math.pow(clamp01(u), 3);
// a spring that starts at 1 and rings down to 0
export const ring = (x, freq, damp) => (x < 0 ? 0 : Math.exp(-x * damp) * Math.cos(x * freq));
export const bell = (u) => Math.sin(Math.PI * clamp01(u));

const M = 9;
const PARTS = {
  body: ["pc_body", 124],
  stick: ["pc_stick", 124],
  play: ["pc_play", 34],
  spark: ["pc_spark", 44],
  tag: ["pt_tag", 84],
  ringp: ["pt_ring", 46],
  pct: ["pt_pct", 46],
  coin: ["pt_coin", 26],
  box: ["ch_box", 126],
  lid: ["ch_lid", 126],
  crown: ["ch_crown", 40],
  lkb: ["lk_body", 22],
  lks: ["lk_shackle", 15],
  lkh: ["lk_hole", 9],
  ticket: ["tk_body", 136],
  arrow: ["tk_arrow", 54],
  star: ["tk_star", 28],
  sticket: ["tks_body", 136],
  bstar: ["rb_star", 92],
  sheap: ["st_heap", 150],
  sheap2: ["st_heap2", 150],
  scoin: ["st_coin", 34],
  ebox: ["eb_box", 120],
  elid: ["eb_lid", 112],
  puff: ["eb_puff", 70],
  moth: ["eb_moth", 64],
};

export function makeKit(art, DPR) {
  // each part is baked once at its drawing size with its own soft shadow
  function part(name, w) {
    const im = art[name];
    if (!im) return null;
    const h = (w * im.height) / im.width,
      [c, x] = canvas(w + M * 2, h + M * 2, DPR);
    x.imageSmoothingQuality = "high";
    x.shadowColor = color("ink-5", 0.5);
    x.shadowBlur = 5 * DPR;
    x.shadowOffsetY = 3.5 * DPR;
    x.drawImage(im, M, M, w, h);
    return { c, w, h };
  }
  const P = Object.fromEntries(Object.entries(PARTS).map(([k, [name, w]]) => [k, part(name, w)]));
  const ready = Object.values(P).every(Boolean);
  // draw a part: (x, y) is where its pivot goes, (px, py) the pivot inside the part as fractions
  function put(ctx, p, x, y, rot = 0, sx = 1, sy = sx, px = 0.5, py = 0.5, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if (alpha !== 1) ctx.globalAlpha *= alpha;
    ctx.drawImage(p.c, -p.w * px - M, -p.h * py - M, p.w + M * 2, p.h + M * 2);
    ctx.restore();
  }
  const glowOn = (ctx, al) => {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = al;
  };
  const glowOff = (ctx) => {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  };
  // sparks that flash now and then at fixed points around a prize: [x, y, phase]
  const twinkles = (ctx, a, t, pts) => {
    if (a)
      for (const [sx, sy, p] of pts) {
        const tw = Math.pow(Math.max(0, Math.sin(t * 1.5 + p)), 14);
        if (tw > 0.03) {
          glowOn(ctx, tw);
          put(ctx, P.spark, sx, sy, t, 0.55 * tw);
          glowOff(ctx);
        }
      }
  };
  return { P, ready, put, glowOn, glowOff, twinkles };
}
