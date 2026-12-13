// What never changes between two frames of the wheel, painted once and then blitted: the sector disc (every sector's art at its
// rest angle), the rim (shade ring, six segments, the 30 unlit lamps) and the lamp sprites at the size they are drawn.
// Each layer is built on first use, so the first paint does not wait for it, and sized for the largest camera (camK = 1), so it is
// only ever drawn smaller than it was painted. The one limit is the browser's canvas side: a layer is never wider than MAXPX.
import { color } from "../ds/tokens.js";
import { DPR, TAU, canvas } from "../ds/env.js";
import { art } from "./art.js";
import { seg, sectorOf, blit, FLAT } from "./bake.js";
import { RS, RO, N, STEP, SEGW, SEGH, SEGY } from "./config.js";
import { BULBS } from "./state.js";

const MAXPX = 2048;

// An empty square layer in the wheel's own units: the hub at its middle, c.e units to every side. Returns [canvas, context].
function layer(half) {
  const s = Math.min(DPR, MAXPX / (2 * half)),
    px = Math.ceil(2 * half * s),
    c = document.createElement("canvas");
  c.width = c.height = px;
  const x = c.getContext("2d");
  x.scale(s, s);
  // the size is rounded up to whole pixels, so the middle is taken from the pixels, not from the wish: it stays exactly on the hub
  c.e = px / (2 * s);
  x.translate(c.e, c.e);
  return [c, x];
}

/** Draws a layer with the hub at the origin of the current transform (cam, rotated or not). */
export const putLayer = (ctx, c) => ctx.drawImage(c, -c.e, -c.e, 2 * c.e, 2 * c.e);

// THE SECTOR DISC. All N sectors at their rest angles (sector i turned by -i * STEP), so a frame turns one picture by theta instead of
// blitting N of them. A flat sector's art reaches past the circle at its top corners (hidden under the rim); the pie never does.
// With `lit` the disc also holds the red ground and the constant 0.04 of light every sector gets while the wheel idles (the same
// additive blit the frame used to add per sector): ground and light are baked together so the glass keeps its exact colour.
// Without it the layer is only the sectors, so a fading motion-blur ghost can lay it over whatever is below.
function bakeSectors(lit) {
  const [c, x] = layer(FLAT ? Math.ceil(Math.hypot(RS, sectorOf(0).w / 2)) + 1 : RS + 2);
  const each = () => {
    for (let i = 0; i < N; i++) {
      x.save();
      x.rotate(-i * STEP);
      blit(x, sectorOf(i));
      x.restore();
    }
  };
  if (lit) {
    x.fillStyle = color("red-9");
    x.beginPath();
    x.arc(0, 0, RS - 3, 0, 7);
    x.fill();
  }
  each();
  if (lit) {
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = 0.04;
    each();
  }
  return c;
}
let plain = null,
  idle = null;
export const sectorLayer = (lit) => (lit ? (idle ??= bakeSectors(true)) : (plain ??= bakeSectors(false)));

// THE RIM. It does not turn with the wheel: the shadow it casts on the glass and the sky (one whole ring: baked into the six segments
// it doubled where two meet and showed as a dark stroke), the six segments and the 30 lamps that are out. The lit lamps and the studs
// go over it every frame (frame.js).
const HALF_RIM = RO + 34;
function bakeRim() {
  const [c, x] = layer(HALF_RIM),
    shade = x.createRadialGradient(0, 0, RO - 84, 0, 0, RO + 16);
  for (const [r, al] of [
    [RO - 84, 0],
    [RO - 62, 0.3],
    [RO - 48, 0.72],
    [RO - 2, 0.72],
    [RO + 2, 0.4],
    [RO + 16, 0],
  ])
    shade.addColorStop((r - RO + 84) / 100, color("ink-5", al));
  x.fillStyle = shade;
  x.beginPath();
  x.arc(0, 0, RO + 16, 0, TAU);
  x.arc(0, 0, RO - 84, 0, TAU, true);
  x.fill();
  for (let m = 0; m < 6; m++) {
    x.save();
    x.rotate((m * Math.PI) / 3);
    if (m % 2) x.scale(-1, 1);
    x.drawImage(seg, -SEGW / 2, -RO - SEGY, SEGW, SEGH);
    x.restore();
  }
  for (const b of BULBS) x.drawImage(art.bulb_off, b.x - 39, b.y - 39, 78, 78);
  return c;
}
let rim = null;
export const rimLayer = () => (rim ??= bakeRim());

// a lamp sprite at the size it is drawn (css px), instead of the 300 px file shrunk on every draw
function lamp(name, size) {
  const [c, x] = canvas(size, size);
  x.drawImage(art[name], 0, 0, size, size);
  return c;
}
export const RIM_ON = lamp("bulb_on", 78),
  LAMP_ON = lamp("bulb_on", 50);

// THE STAND'S UNLIT LAMPS. They sit on the stand's art at fixed places, so the seven are one sprite, hung from the stand's foot (y = 0 at
// the foot, where the pedestal draws its base). The lamp's own position is (80 + j * 89.7 - 350) * 0.8 across and (42 + 0.9 d^2) * 0.8 above
// the foot, d = distance from the middle lamp.
export const lampX = (j) => (80 + j * 89.7 - 350) * 0.8,
  lampY = (j) => -(42 + 0.9 * (j - 3) * (j - 3)) * 0.8;
function bakeStandLamps() {
  const x0 = lampX(0) - 17,
    y0 = lampY(6) - 17,
    w = Math.ceil((lampX(6) + 17 - x0) * DPR) / DPR,
    h = Math.ceil((lampY(3) + 17 - y0) * DPR) / DPR,
    [c, x] = canvas(w, h);
  for (let j = 0; j < 7; j++) x.drawImage(art.bulb_off, lampX(j) - 17 - x0, lampY(j) - 17 - y0, 34, 34);
  return { c, x: x0, y: y0, w, h };
}
let standLamps = null;
export const standLampsOff = () => (standLamps ??= bakeStandLamps());
