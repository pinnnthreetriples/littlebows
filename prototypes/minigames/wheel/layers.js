// What never changes between two frames of the wheel, painted once and then blitted: the sector disc (every sector's art at its
// rest angle), the rim (shade ring, six segments, the 30 unlit lamps) and the lamp sprites at the size they are drawn.
// Each layer is built on first use (in slices, see below), so the first paint does not wait for it, and sized for the largest camera (camK = 1), so it is
// only ever drawn smaller than it was painted. The one limit is the browser's canvas side: a layer is never wider than MAXPX.
import { color } from "../ds/tokens.js";
import { DPR, TAU, REDUCED, STILL, canvas } from "../ds/env.js";
import { art } from "./art.js";
import { seg, sectorOf, blit, FLAT } from "./bake.js";
import { RS, RO, N, COL, STEP, SEGW, SEGH, SEGY } from "./config.js";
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

/** Draws a layer with the hub at the origin of the current transform (cam, rotated or not). A layer that is not baked yet (a stub from
 * sectorLayer / rimLayer) paints the very same picture part by part straight onto the context, as the frame did before layers existed. */
export const putLayer = (ctx, c) => (c.pending ? c.paint(ctx) : ctx.drawImage(c, -c.e, -c.e, 2 * c.e, 2 * c.e));

// WHEN A LAYER IS BAKED. A layer is a 1800 to 1900 px canvas: painting it in one go takes 150 to 400 ms of the main thread, and it used to
// happen on the first frame (the wheel on the home screen, rebuilt after every game), in the middle of the home's animations. Now a layer is
// painted in slices (one sector, one rim segment per slice) in idle time, and only at a calm moment: the page is ready, the home has stood
// still for a while, and the home page above (__lbQuiet, shell/pages.js) says no animation, scroll or sheet is going on. Until the layer is
// there, the frame paints its parts directly (the same picture, only more draw calls per frame). Automated captures and reduced motion
// keep the old way: baked whole on first use.
const root = document.documentElement,
  LAZY = !navigator.webdriver && !STILL && !REDUCED,
  HOME_STILL = 1500; // ms the home screen's wheel waits after its first picture before it bakes
// THE BAKE OUTLIVES THE PAGE. The wheel in the home's frame is rebuilt after every game (shell/game.js), and a new page would paint parts for a
// while and bake all over again. So each baked layer is also copied into an ImageBitmap (a canvas dies with its page; a bitmap does not) and
// left in the home's `__lbBakes`; a new page takes it when the signature (device scale, sector count, colours) is the same. Only the lazy path
// does this: captures and reduced motion bake and draw as they always did.
const SIG = `${DPR}|${N}|${COL.join("")}`;
const shared = () => {
  try {
    return window.parent !== window ? (window.parent.__lbBakes ?? null) : null;
  } catch {
    return null; // a page that is not ours above
  }
};
const keep = (key, c) => {
  const to = shared();
  if (to && window.createImageBitmap)
    createImageBitmap(c)
      .then((bm) => ((bm.e = c.e), (to[key] = { sig: SIG, bm })))
      .catch(() => 0);
};
const drive = (g) => {
  let r;
  while (!(r = g.next()).done);
  return r.value;
};

// The painting of each layer as a generator: it yields between its parts, so the baker can stop there. It paints onto any context whose
// origin is the hub (the layer's own canvas, or the frame's canvas for the stub).
function* paintSectors(x, lit) {
  const each = function* () {
    for (let i = 0; i < N; i++) {
      x.save();
      x.rotate(-i * STEP);
      blit(x, sectorOf(i));
      x.restore();
      yield;
    }
  };
  if (lit) {
    x.fillStyle = color("red-9");
    x.beginPath();
    x.arc(0, 0, RS - 3, 0, 7);
    x.fill();
    yield; // the red ground is a whole disc: a slice of its own
  }
  yield* each();
  if (lit) {
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = 0.04;
    yield* each();
  }
}
function* paintRim(x) {
  const shade = x.createRadialGradient(0, 0, RO - 84, 0, 0, RO + 16);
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
  yield;
  for (let m = 0; m < 6; m++) {
    x.save();
    x.rotate((m * Math.PI) / 3);
    if (m % 2) x.scale(-1, 1);
    x.drawImage(seg, -SEGW / 2, -RO - SEGY, SEGW, SEGH);
    x.restore();
    yield;
  }
  for (const b of BULBS) x.drawImage(art.bulb_off, b.x - 39, b.y - 39, 78, 78);
}

// THE SECTOR DISC. All N sectors at their rest angles (sector i turned by -i * STEP), so a frame turns one picture by theta instead of
// blitting N of them. A flat sector's art reaches past the circle at its top corners (hidden under the rim); the pie never does.
// `lit`: the disc also holds the red ground and the constant 0.04 of light every sector gets while the wheel idles (the same additive blit
// the frame used to add per sector): ground and light are baked together so the glass keeps its exact colour. `plain`: only the sectors, so
// a fading motion-blur ghost can lay it over whatever is below.
// THE RIM. It does not turn with the wheel: the shadow it casts on the glass and the sky (one whole ring: baked into the six segments it
// doubled where two meet and showed as a dark stroke), the six segments and the 30 lamps that are out. The lit lamps and the studs go over
// it every frame (frame.js).
const HALF_RIM = RO + 34,
  halfSectors = () => (FLAT ? Math.ceil(Math.hypot(RS, sectorOf(0).w / 2)) + 1 : RS + 2),
  PAINT = { lit: (x) => paintSectors(x, true), plain: (x) => paintSectors(x, false), rim: paintRim },
  HALF = { lit: halfSectors, plain: halfSectors, rim: () => HALF_RIM },
  ORDER = ["lit", "rim", "plain"]; // the order they are baked in (only those that a frame has asked for)

function* bake(key) {
  const [c, x] = layer(HALF[key]());
  yield; // the canvas itself is a slice
  yield* PAINT[key](x);
  return c;
}

const done = {},
  stub = {},
  asked = new Set();
let cur = null, // the layer being baked: { key, g }
  armed = false,
  readyAt = 0;
// the page is ready, and (in the home screen) has stood still for a while; the home above says nothing is moving
function calm() {
  if (!root.classList.contains("ready")) return false;
  if (root.classList.contains("home")) {
    readyAt ||= performance.now();
    if (performance.now() - readyAt < HOME_STILL) return false;
  }
  try {
    return window.parent === window || window.parent.__lbQuiet?.() !== false;
  } catch {
    return true; // a page that is not ours above: nothing to ask
  }
}
const later = (ms) => {
  if (armed) return;
  armed = true;
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(step, { timeout: 2500 }) : step()), ms);
};
// one slice per idle period (more while the period lasts), never in a busy moment
function step(dl) {
  armed = false;
  if (!calm()) return later(250);
  do {
    if (!cur) {
      const key = ORDER.find((k) => asked.has(k) && !done[k]);
      if (!key) return;
      cur = { key, g: bake(key) };
    }
    const r = cur.g.next();
    if (r.done) {
      done[cur.key] = r.value;
      keep(cur.key, r.value);
      cur = null;
    }
  } while (dl?.timeRemaining?.() > 8 && (cur || ORDER.some((k) => asked.has(k) && !done[k])));
  if (cur || ORDER.some((k) => asked.has(k) && !done[k])) later(0);
}
function get(key) {
  if (done[key]) return done[key];
  if (!LAZY) return (done[key] = drive(bake(key)));
  const kept = shared()?.[key];
  if (kept?.sig === SIG) return (done[key] = kept.bm); // the page before this one baked it already
  asked.add(key);
  later(0);
  return (stub[key] ??= {
    pending: true,
    paint(ctx) {
      ctx.save();
      drive(PAINT[key](ctx));
      ctx.restore();
    },
  });
}
export const sectorLayer = (lit) => get(lit ? "lit" : "plain");
export const rimLayer = () => get("rim");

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
