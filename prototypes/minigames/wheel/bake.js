// Sprites baked once at load: the hub, pointer and pedestal parts, the sector shade, the rim segment, and the light
// sprites (halo, ring, beam, sheen, wedge) that the draw loop only blits.
import { color } from "../ds/tokens.js";
import { DPR, canvas, mod } from "../ds/env.js";
import { art } from "./art.js";
import { W, H, RS, RO, SET, COLORS, COL, SLOTS, SEGW, SEGH, SEGY, WGW } from "./config.js";

// the wedge art is 30 degrees wide; stretched sideways it becomes an exact 45-degree wedge (its corners hide under the rim)
export const SW = (((RS * art.sector_pink.width) / art.sector_pink.height) * Math.tan(Math.PI / 8)) / Math.tan(Math.PI / 12);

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
  sun: bakePart("hb_sun", 252),
  ring: bakePart("hb_ring", 196),
  ruby: bakePart(SET === "star" && art.rb_star ? "rb_star" : "hb_ruby", 136, 2),
  prong: bakePart("hb_prong", 156, 2),
};
export const STUD = bakePart("hb_ruby", 30, 2);
export const ST = {
  base: bakePart("st_base", 560, 8),
  heap: bakePart("st_heap", 250, 6),
  heap2: bakePart("st_heap2", 210, 6),
  coin: bakePart("st_coin", 54, 3),
};
export const PP = {
  frame: bakePart("pp_frame", 104),
  ruby: bakePart("pp_ruby", 68, 2),
  mount: bakePart("pp_mount", 98, 3),
  crown: bakePart("pp_crown", 44, 2),
};

function bakeShade() {
  const [c, x] = canvas(SW, RS);
  x.drawImage(art.sector_pink, 0, 0, SW, RS);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color("ink-6");
  x.fillRect(0, 0, SW, RS);
  return c;
}

function bakeSeg() {
  const [c, x] = canvas(SEGW, SEGH),
    ox = SEGW / 2,
    oy = RO + SEGY;
  x.beginPath();
  x.moveTo(ox, oy);
  x.arc(ox, oy, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + Math.PI / 6 + 0.002);
  x.clip();
  const g = x.createRadialGradient(ox, oy, RO - 52 - 30, ox, oy, RO - 50);
  g.addColorStop(0, color("ink-5", 0));
  g.addColorStop(1, color("ink-5", 0.6));
  x.fillStyle = g;
  x.beginPath();
  x.arc(ox, oy, RO - 40, 0, 7);
  x.fill();
  x.shadowColor = color("ink-5", 0.5);
  x.shadowBlur = 14 * DPR;
  x.shadowOffsetY = 0;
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

export const shade = bakeShade(),
  seg = bakeSeg(),
  fade = bakeFade(),
  halo = bakeHalo(),
  ringS = bakeRing(),
  beam = bakeBeam(),
  sheen = bakeSheen(),
  wedge = bakeWedge();
const sectors = COLORS.map((c) => art[`sector_${c}`]);
export const sectorOf = (i) => sectors[COL[mod(i, SLOTS)]];
