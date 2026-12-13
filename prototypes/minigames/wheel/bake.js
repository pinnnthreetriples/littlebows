// Sprites baked once at load: the hub, pointer and pedestal parts, the sector shade, the rim segment, and the light
// sprites (halo, ring, beam, sheen, wedge) that the draw loop only blits.
import { color } from "../ds/tokens.js";
import { DPR, REDUCED, STILL, canvas, mod } from "../ds/env.js";
import { art } from "./art.js";
import { W, H, RS, RO, SET, COLORS, COL, N, STEP, SEGW, SEGH, SEGY, WGW } from "./config.js";

// THE SECTOR BODY. The art is a framed glass wedge, 30 degrees wide, with its top corners rounded.
// From 8 sectors up (45 degrees and narrower) it is only stretched sideways into the exact wedge (its corners hide under the rim): the
// one stretch of the eight-sector wheel, drawn as it always was. A wider wedge cannot be stretched: its flat top would stick out of the
// rim and its gold frame would grow thick. So from 7 sectors down the body is warped into the true pie slice (see bakePie): the art's rows
// become arcs round the hub, the gold frame keeps the width it has at 8 sectors and the glass between its two sides is stretched.
const HALF = STEP / 2;
export const FLAT = N >= 8;
const ART = art.sector_pink;
export const SW = (((RS * ART.width) / ART.height) * Math.tan(HALF)) / Math.tan(Math.PI / 12);

// a sector picture with the place it is drawn at (x, y, width, height in the wheel's own units, the hub at 0, 0)
const flat = (img) => ({ img, ox: -SW / 2, oy: -RS, w: SW, h: RS });
export const blit = (ctx, p) => ctx.drawImage(p.img, p.ox, p.oy, p.w, p.h);

const FRAME = 34, // the art's frame (gold and the dark ridge inside it), in the art's own pixels, measured sideways
  Q = 2, // pixels of the baked pie per unit
  EDGE = 0.7; // neighbours overlap by this much (units), so no seam of the base colour shows between two sectors
// the silhouette is the same in every colour: where the art's body begins and ends in each of its rows (fully opaque pixels)
let rows = null;
function extents(img) {
  const wd = img.width,
    ht = img.height,
    [, sx] = canvas(wd, ht, 1);
  sx.drawImage(img, 0, 0);
  const src = sx.getImageData(0, 0, wd, ht).data,
    l = new Float32Array(ht),
    r = new Float32Array(ht);
  for (let y = 0; y < ht; y++) {
    let a = 0,
      b = wd - 1;
    while (a < b && src[(y * wd + a) * 4 + 3] < 240) a++;
    while (b > a && src[(y * wd + b) * 4 + 3] < 240) b--;
    l[y] = a;
    r[y] = b;
  }
  return { l, r };
}
// The art becomes a true pie slice in two steps, both done by the canvas itself (a per-pixel warp took over a second).
// 1. A straight strip, as wide as the slice is at its rim: row by row, the two sides of the frame keep the width they have at eight
//    sectors (the gold must not grow with the wedge) and the glass between them is stretched to fill the rest.
// 2. The strip is cut into rays, every ray is turned to its own angle round the hub: so the art's rows become arcs, the frame follows
//    both dividers and closes along the rim.
function bakePie(img) {
  const wd = img.width,
    ht = img.height,
    sinH = Math.sin(HALF),
    th = Math.ceil(RS * Q),
    tw = Math.ceil(RS * sinH * Q),
    [strip, tx] = canvas(2 * tw, th, 1),
    // the frame's width across the sector as it is at 8 sectors: its sideways width, scaled to the picture and to the 45-degree stretch
    tf = FRAME * (RS / ht) * (Math.tan(Math.PI / 8) / Math.tan(Math.PI / 12)) * Math.cos(Math.PI / 8);
  rows ??= extents(img);
  const { l, r } = rows,
    k = ht / th;
  tx.imageSmoothingQuality = "high";
  for (let y = 0; y < th; y++) {
    const ys = ((y + 0.5) / th) * (ht - 1),
      y0 = Math.floor(ys),
      L = l[y0],
      R = r[y0],
      half = (R - L) / 2,
      D = RS * (1 - (y + 0.5) / th) * sinH; // how far the divider is from the middle of the slice at this height
    if (half < 0.5 || D < 0.5) continue;
    const fr = Math.min(tf / D, 0.42),
      ts = Math.min(FRAME * Math.min(1, (fr * D) / tf), half * 0.9),
      sy = y * k,
      xc = (L + R) / 2;
    tx.drawImage(img, L, sy, ts, k, 0, y, fr * tw, 1);
    tx.drawImage(img, L + ts, sy, xc - L - ts, k, fr * tw, y, (1 - fr) * tw, 1);
    tx.drawImage(img, xc, sy, R - ts - xc, k, tw, y, (1 - fr) * tw, 1);
    tx.drawImage(img, R - ts, sy, ts, k, (2 - fr) * tw, y, fr * tw, 1);
  }
  const w = 2 * RS * sinH + 2,
    [c, x] = canvas(w, RS, Q),
    n = Math.ceil(2 * HALF * RS * Q),
    dphi = (2 * HALF) / n;
  x.translate(w / 2, RS);
  for (let j = 0; j < n; j++) {
    const phi = -HALF + (j + 0.5) * dphi,
      qn = Math.sin(HALF - Math.abs(phi)) / sinH,
      col = phi < 0 ? qn * tw : tw * (2 - qn);
    x.save();
    x.rotate(phi);
    x.drawImage(strip, Math.min(2 * tw - 1, Math.max(0, col - 0.5)), 0, 1, th, (-1.5 * RS * dphi) / 2, -RS, 1.5 * RS * dphi, RS);
    x.restore();
  }
  // cut to the slice: each divider moved EDGE outward, so two neighbours overlap by a hair
  const nx = Math.cos(HALF),
    ny = Math.sin(HALF),
    t = Math.sqrt(RS * RS - EDGE * EDGE),
    pl = [-EDGE * nx - t * ny, EDGE * ny - t * nx],
    pr = [EDGE * nx + t * ny, EDGE * ny - t * nx];
  x.globalCompositeOperation = "destination-in";
  x.beginPath();
  x.moveTo(0, EDGE / sinH);
  x.lineTo(pl[0], pl[1]);
  x.arc(0, 0, RS, Math.atan2(pl[1], pl[0]), Math.atan2(pr[1], pr[0]));
  x.closePath();
  x.fill();
  return { img: c, ox: -w / 2, oy: -RS, w: c.width / Q, h: c.height / Q };
}

// THE SPRITES OUTLIVE THE PAGE. The wheel in the home's frame is rebuilt after every game; baking all of the sprites below again at import is
// tens of milliseconds of main thread on a home that is being looked at. The first page leaves them as ImageBitmaps in the home's `__lbBakes`
// (a bitmap outlives its page, a canvas does not; `w`, `h`, `m` ride along), and a rebuilt page takes them when the device scale, sector count,
// colours and set are the same. Captures and reduced motion bake as they always did. The pie sectors of a wheel under 8 sectors are not handed over.
const SIG = `${DPR}|${N}|${COL.join("")}|${SET}`,
  bakes = () => {
    try {
      return window.parent !== window && !navigator.webdriver && !STILL && !REDUCED ? (window.parent.__lbBakes ?? null) : null;
    } catch {
      return null; // a page that is not ours above
    }
  },
  had = bakes()?.sprites?.sig === SIG ? bakes().sprites.map : null,
  made = {};
const keep = (key, make) => (made[key] = had?.[key] ?? make());

// hub and pointer are assembled from their own parts; each part is baked once at drawing size
function bakePart(name, w, shadow = 4) {
  const im = art[name],
    h = (w * im.height) / im.width,
    m = 8,
    [c, x] = canvas(w + m * 2, h + m * 2);
  x.imageSmoothingQuality = "high";
  if (shadow) {
    x.shadowColor = color("ink-5", 0.5);
    x.shadowBlur = shadow * DPR;
    x.shadowOffsetY = shadow * 0.6 * DPR;
  }
  x.drawImage(im, m, m, w, h);
  c.w = w;
  c.h = h;
  c.m = m;
  return c;
}
export const HB = {
  sun: keep("hb.sun", () => bakePart("hb_sun", 252)),
  ring: keep("hb.ring", () => bakePart("hb_ring", 196)),
  ruby: keep("hb.ruby", () => bakePart(SET === "star" && art.rb_star ? "rb_star" : "hb_ruby", 136, 2)),
  prong: keep("hb.prong", () => bakePart("hb_prong", 156, 2)),
};
export const STUD = keep("stud", () => bakePart("hb_ruby", 30, 2));
export const ST = {
  base: keep("st.base", () => bakePart("st_base", 560, 8)),
  heap: keep("st.heap", () => bakePart("st_heap", 250, 6)),
  heap2: keep("st.heap2", () => bakePart("st_heap2", 210, 6)),
  coin: keep("st.coin", () => bakePart("st_coin", 54, 3)),
};
export const PP = {
  frame: keep("pp.frame", () => bakePart("pp_frame", 104)),
  ruby: keep("pp.ruby", () => bakePart("pp_ruby", 68, 2)),
  mount: keep("pp.mount", () => bakePart("pp_mount", 98, 3)),
  crown: keep("pp.crown", () => bakePart("pp_crown", 44, 2)),
};

// the sector's silhouette in the dark: it dims the sectors that did not win
function bakeShade(p) {
  const [c, x] = canvas(p.w, p.h, FLAT ? DPR : Q);
  x.drawImage(p.img, 0, 0, p.w, p.h);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color("ink-6");
  x.fillRect(0, 0, p.w, p.h);
  return { ...p, img: c };
}

function bakeSeg() {
  const [c, x] = canvas(SEGW, SEGH),
    ox = SEGW / 2,
    oy = RO + SEGY;
  x.beginPath();
  x.moveTo(ox, oy);
  x.arc(ox, oy, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + Math.PI / 6 + 0.002);
  x.clip();
  x.drawImage(art.rim, ox - art.rim.width / 6, SEGY, art.rim.width / 3, art.rim.height / 3);
  return c;
}

function bakeFade() {
  const [c, x] = canvas(W, H),
    g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.61, color("black", 0));
  g.addColorStop(0.79, color("black"));
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  return c;
}

function bakeHalo() {
  const [c, x] = canvas(360, 360);
  const g = x.createRadialGradient(180, 180, 0, 180, 180, 180);
  g.addColorStop(0, color("gold-1"));
  g.addColorStop(0.3, color("gold-6", 0.75));
  g.addColorStop(0.62, color("orange-3", 0.25));
  g.addColorStop(1, color("orange-3", 0));
  x.fillStyle = g;
  x.fillRect(0, 0, 360, 360);
  x.translate(180, 180);
  const r = x.createRadialGradient(0, 0, 30, 0, 0, 178);
  r.addColorStop(0, color("gold-3", 0.75));
  r.addColorStop(1, color("gold-4", 0));
  x.fillStyle = r;
  for (let i = 0; i < 18; i++) {
    x.rotate(Math.PI / 9);
    const w = i % 2 ? 5 : 10;
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(-w, -180);
    x.lineTo(w, -180);
    x.fill();
  }
  return c;
}

function bakeRing() {
  const [c, x] = canvas(200, 200),
    g = x.createRadialGradient(100, 100, 62, 100, 100, 100);
  g.addColorStop(0, color("gold-3", 0));
  g.addColorStop(0.6, color("gold-3", 0.95));
  g.addColorStop(0.8, color("gold-6", 0.45));
  g.addColorStop(1, color("orange-3", 0));
  x.fillStyle = g;
  x.fillRect(0, 0, 200, 200);
  return c;
}
function bakeBeam() {
  const [c, x] = canvas(220, 430),
    g = x.createLinearGradient(0, 0, 0, 430);
  g.addColorStop(0, color("gold-1"));
  g.addColorStop(0.45, color("gold-4", 0.5));
  g.addColorStop(1, color("gold-6", 0));
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(92, 0);
  x.lineTo(128, 0);
  x.lineTo(220, 430);
  x.lineTo(0, 430);
  x.fill();
  const m = x.createLinearGradient(0, 0, 220, 0);
  m.addColorStop(0, color("black", 0));
  m.addColorStop(0.5, color("black"));
  m.addColorStop(1, color("black", 0));
  x.globalCompositeOperation = "destination-in";
  x.fillStyle = m;
  x.fillRect(0, 0, 220, 430);
  return c;
}
function bakeSheen() {
  const [c, x] = canvas(120, 120),
    g = x.createRadialGradient(60, 60, 0, 60, 60, 60);
  g.addColorStop(0, color("white", 0.95));
  g.addColorStop(0.45, color("white", 0.35));
  g.addColorStop(1, color("white", 0));
  x.fillStyle = g;
  x.fillRect(0, 0, 120, 120);
  return c;
}
function bakeWedge() {
  const [c, x] = canvas(WGW, RS),
    g = x.createLinearGradient(0, 0, WGW, 0);
  g.addColorStop(0, color("white", 0));
  g.addColorStop(0.42, color("gold-1", 0.5));
  g.addColorStop(0.5, color("white"));
  g.addColorStop(0.58, color("gold-1", 0.5));
  g.addColorStop(1, color("white", 0));
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(WGW / 2, RS);
  x.lineTo(0, 0);
  x.lineTo(WGW, 0);
  x.fill();
  const r = x.createRadialGradient(WGW / 2, RS, 96, WGW / 2, RS, RS - 4);
  r.addColorStop(0, color("black", 0));
  r.addColorStop(0.18, color("black"));
  r.addColorStop(0.86, color("black"));
  r.addColorStop(1, color("black", 0));
  x.globalCompositeOperation = "destination-in";
  x.fillStyle = r;
  x.fillRect(0, 0, WGW, RS);
  return c;
}

const sectors = COLORS.map((c) => (FLAT ? flat(art[`sector_${c}`]) : null));
if (!FLAT) for (const k of new Set(COL)) sectors[k] = bakePie(art[`sector_${COLORS[k]}`]);
const shade0 = sectors[COL[0]];
export const shade = { ...shade0, img: keep("shade", () => bakeShade(shade0).img) },
  seg = keep("seg", bakeSeg),
  fade = keep("fade", bakeFade),
  halo = keep("halo", bakeHalo),
  ringS = keep("ring", bakeRing),
  beam = keep("beam", bakeBeam),
  sheen = keep("sheen", bakeSheen),
  wedge = keep("wedge", bakeWedge);
if (!had && window.parent !== window && window.createImageBitmap)
  Promise.all(
    Object.entries(made).map(async ([k, c]) => {
      const bm = await createImageBitmap(c);
      for (const f of ["w", "h", "m"]) if (f in c) bm[f] = c[f];
      return [k, bm];
    }),
  )
    .then((list) => {
      const to = bakes();
      if (to) to.sprites = { sig: SIG, map: Object.fromEntries(list) };
    })
    .catch(() => 0);
export const sectorOf = (i) => sectors[COL[mod(i, N)]];
