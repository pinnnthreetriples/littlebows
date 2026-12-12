// The canvas show around the prize: rays, shock rings, the charge (light pulled in, a hot core), the prize itself with a
// light band sweeping over it, glints, particles and the landing flash. reset() starts a window, draw() paints a frame.
import { color, E } from "../ds/tokens.js";
import { gsap, canvas, TAU } from "../ds/env.js";
import * as fly from "../ds/particles.js";
import { W, H, CX, HY, HS, MX, MY } from "./state.js";

export function makeLight(w) {
  const { art, DPR, REDUCED } = w;
  const ps = fly.makeParticles({ bottom: H + MY + 40, glint: art.fx_glint });
  // baked once: expanding shock ring, shine band, hero buffer, hot core
  const [ring, rx] = canvas(300, 300, DPR);
  {
    const g = rx.createRadialGradient(150, 150, 96, 150, 150, 150);
    g.addColorStop(0, color("gold-3", 0));
    g.addColorStop(0.55, color("gold-3", 0.95));
    g.addColorStop(0.75, color("gold-7", 0.5));
    g.addColorStop(1, color("orange-3", 0));
    rx.fillStyle = g;
    rx.fillRect(0, 0, 300, 300);
  }
  const [band, bx] = canvas(90, 320, DPR);
  {
    const g = bx.createLinearGradient(0, 0, 90, 0);
    g.addColorStop(0, color("white", 0));
    g.addColorStop(0.5, color("white", 0.85));
    g.addColorStop(1, color("white", 0));
    bx.fillStyle = g;
    bx.fillRect(0, 0, 90, 320);
  }
  const [hero, hx] = canvas(HS, HS, DPR);
  const [glow, gx] = canvas(256, 256, DPR);
  {
    const g = gx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, color("gold-1"));
    g.addColorStop(0.25, color("gold-4", 0.75));
    g.addColorStop(0.6, color("gold-7", 0.22));
    g.addColorStop(1, color("orange-3", 0));
    gx.fillStyle = g;
    gx.fillRect(0, 0, 256, 256);
  }
  // the ray pictures with their square corners faded out, made once per picture
  const masked = new Map();
  function soft(im) {
    if (!im) return null;
    if (masked.has(im)) return masked.get(im);
    const [c, cx] = canvas(540, 540, DPR);
    cx.drawImage(im, 0, 0, 540, 540);
    const g = cx.createRadialGradient(270, 270, 0, 270, 270, 270);
    g.addColorStop(0, color("black"));
    g.addColorStop(0.55, color("black"));
    g.addColorStop(0.97, color("black", 0));
    g.addColorStop(1, color("black", 0));
    cx.globalCompositeOperation = "destination-in";
    cx.fillStyle = g;
    cx.fillRect(0, 0, 540, 540);
    masked.set(im, c);
    return c;
  }

  let rays = null,
    gold = null,
    res = null,
    icon = null,
    sparks = [],
    rings = [];
  // a shock ring from any point; k = how wide it grows
  function ringAt(px, py, dur = 0.7, delay = 0, k = 1) {
    const o = { x: px, y: py, p: 0, k };
    rings.push(o);
    gsap.to(o, { p: 1, duration: dur, delay, ease: E.out });
  }
  // particles: the shared engine and recipes, aimed at this window's hero point
  const burst = {
    ring: ringAt,
    cannon: (side, n = 22) => fly.cannon(ps, art, { side, n, width: W, height: H }),
    fountain: (n, power, behind) => fly.fountain(ps, art, CX, HY + 20, n, power, behind),
    confetti: (n) => fly.confetti(ps, art, { n, width: W }),
    dust: () => fly.dust(ps, art, CX, HY + 70),
    // a firework in the sky: a ring and a round spray of stars and glints that hang and fall
    firework: (px, py) => {
      ringAt(px, py, 0.6, 0, 0.42);
      fly.firework(ps, art, px, py);
    },
  };

  /** A new window: the prize stands on its sector at `from`, the light is out. */
  function reset(r, tone, from) {
    icon =
      r.kind === "video" && r.n >= 10 && art.ic_vchest
        ? art.ic_vchest
        : r.kind === "video" && r.n >= 2 && art.ic_vstack
          ? art.ic_vstack
          : r.kind === "empty" && art.ic_emptybox
            ? art.ic_emptybox
            : art[`ic_${r.kind}`] || art.ic_ticket;
    w.t = 0;
    ps.clear();
    res = r;
    gold = soft(art.winrays);
    rays = tone === "legend" || tone === "common" ? gold : soft(art[`rays_${tone}`]);
    sparks = [...Array(14)].map(() => {
      const a = Math.random() * TAU,
        rr = 70 + Math.random() * 110;
      return {
        x: CX + Math.cos(a) * rr,
        y: HY + Math.sin(a) * rr * 0.8,
        s: 22 + Math.random() * 34,
        w: 1.4 + Math.random() * 2.4,
        p: Math.random() * 6,
      };
    });
    w.A = { rays: 0, raysS: 0.25, shine: -1, flash: 0, pull: 0, charge: 0 };
    rings = [];
    w.h = { x: from.x, y: from.y, s: from.s, rot: from.rot || 0, sx: 1, sy: 1, a: 1, float: 0 };
  }

  // hero: the prize itself, with a light band sweeping over it
  function drawHero() {
    const { A, t } = w,
      rigs = art.rigs && art.rigs.ready ? art.rigs : null;
    hx.setTransform(DPR, 0, 0, DPR, 0, 0);
    hx.globalCompositeOperation = "source-over";
    hx.clearRect(0, 0, HS, HS);
    if (rigs && res.kind === "empty") {
      hx.save();
      hx.translate(HS / 2, HS / 2 + 14);
      hx.scale(1.25, 1.25);
      rigs.drawBox(hx, REDUCED ? 99 : t < 0.7 ? 99 : (t - 0.7) % 4.2, REDUCED ? 0 : 1, t);
      hx.restore();
    } else if (rigs && res.pi !== undefined) {
      // the prize itself, assembled from its parts and replaying its number every few seconds
      const pi = res.pi,
        hk = pi === 7 ? 1.26 : pi === 4 ? 1.04 : 1.16;
      hx.save();
      hx.translate(HS / 2, HS / 2 + (pi === 7 ? 20 : pi === 4 ? 22 : pi === 0 ? 14 : 6));
      hx.scale(hk, hk);
      rigs.draw(hx, pi, REDUCED ? 99 : t < 0.9 ? 99 : (t - 0.9) % 3.4, REDUCED ? 0 : 1, t);
      hx.restore();
    } else {
      const k = 172 / Math.max(icon.width, icon.height),
        iw = icon.width * k,
        ih = icon.height * k;
      hx.drawImage(icon, (HS - iw) / 2, (HS - ih) / 2, iw, ih);
    }
    if (A.shine > 0 && A.shine < 1) {
      hx.globalCompositeOperation = "source-atop";
      hx.translate(-90 + A.shine * (HS + 180), -60);
      hx.rotate(0.38);
      hx.drawImage(band, 0, 0, 90, 320);
    }
  }

  function draw(dt) {
    const { x, A, h, t } = w;
    x.setTransform(DPR, 0, 0, DPR, MX * DPR, MY * DPR);
    x.clearRect(-MX, -MY, W + 2 * MX, H + 2 * MY);
    if (A.rays > 0.01 && rays) {
      x.globalCompositeOperation = "lighter";
      for (const [dir, k, a, im] of [
        [0.13, 1, 0.72, rays],
        [-0.09, 1.2, 0.42, gold],
      ]) {
        if (!im) continue;
        x.setTransform(DPR, 0, 0, DPR, (CX + MX) * DPR, (HY + MY) * DPR);
        x.rotate(t * dir);
        const s = 540 * A.raysS * k * (1 + 0.03 * Math.sin(t * 2.2));
        x.globalAlpha = A.rays * a;
        x.drawImage(im, -s / 2, -s / 2, s, s);
      }
      x.setTransform(DPR, 0, 0, DPR, MX * DPR, MY * DPR);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    }
    x.globalCompositeOperation = "lighter";
    for (let n = rings.length - 1; n >= 0; n--) {
      const o = rings[n];
      if (o.p >= 1) {
        rings.splice(n, 1);
        continue;
      }
      if (o.p <= 0) continue;
      x.globalAlpha = (1 - o.p) * 0.9;
      const s = (120 + o.p * 620) * o.k;
      x.drawImage(ring, o.x - s / 2, o.y - s / 2, s, s);
    }
    // the charge: light is pulled into the prize in closing rings, a hot core grows behind it and flickers
    if (A.pull > 0 && A.pull < 1) {
      x.globalAlpha = A.pull * 0.8;
      const s = 600 - A.pull * 480;
      x.drawImage(ring, h.x - s / 2, h.y - s / 2, s, s);
    }
    if (A.charge > 0.01) {
      x.globalAlpha = Math.min(1, A.charge * (0.85 + 0.15 * Math.sin(t * 34)));
      const s = 130 + 210 * A.charge;
      x.drawImage(glow, h.x - s / 2, h.y - s / 2, s, s);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    ps.step(dt, t);
    ps.draw(x, { dpr: DPR, ox: MX, oy: MY, layer: "back" });
    drawHero();
    const fl = h.float * Math.sin(t * 1.7);
    x.setTransform(DPR, 0, 0, DPR, (h.x + MX) * DPR, (h.y + MY + fl * 6) * DPR);
    x.rotate(h.rot + fl * 0.025);
    x.scale(h.s * h.sx, h.s * h.sy);
    x.globalAlpha = h.a;
    x.drawImage(hero, -HS / 2, -HS / 2, HS, HS);
    x.globalAlpha = 1;
    x.setTransform(DPR, 0, 0, DPR, MX * DPR, MY * DPR);
    x.globalCompositeOperation = "lighter";
    for (const s of sparks) {
      const v = Math.pow(Math.max(0, Math.sin(t * s.w + s.p)), 8) * A.rays;
      if (v > 0.02) {
        const d = s.s * v;
        x.globalAlpha = v;
        x.drawImage(art.fx_glint, s.x - d / 2, s.y - d / 2, d, d);
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    ps.draw(x, { dpr: DPR, ox: MX, oy: MY, layer: "front" });
    if (A.flash > 0.01) {
      x.globalCompositeOperation = "lighter";
      x.globalAlpha = Math.min(1, A.flash * 1.7);
      const s = 1500;
      x.drawImage(glow, CX - s / 2, HY - s / 2, s, s);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    }
  }

  return { band, burst, reset, draw };
}
