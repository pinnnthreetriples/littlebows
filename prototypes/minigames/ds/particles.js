// The one particle engine of the games: coins, stars, glints and confetti on a canvas.
// A screen makes an engine, calls step() once a frame and draw() for each layer; what flies is described by the
// recipes below (sparks, coinBurst, fountain, cannon, confetti, firework, dust), so a salvo looks the same everywhere.
import { TAU } from "./env.js";

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * @param bottom  y (stage pixels) below which a particle is gone
 * @param glint   optional image flashed on a coin as it turns face-on
 */
export function makeParticles({ bottom, glint = null }) {
  let list = [];
  const BLANK = { g: 900, drag: 0, z: 1, rot: 0, vr: 0, flip: 0, vf: 0, flipY: false, life: 1, delay: 0, sway: 0, phase: 0, fade: 4 };
  return {
    get size() {
      return list.length;
    },
    clear() {
      list = [];
    },
    /**
     * x, y, vx, vy — place and speed · g — gravity · drag — air · z — depth (size factor; below 1 is the back layer)
     * rot, vr — spin · flip, vf — coin turn (flipY: turn like falling paper) · s — width · img · life — seconds
     * delay — seconds before it starts · sway, phase — sideways flutter · fade — how fast it fades at the end
     */
    add(p) {
      list.push({ ...BLANK, ...p });
    },
    step(dt, t = 0) {
      for (let n = list.length - 1; n >= 0; n--) {
        const p = list[n];
        if (p.delay > 0) {
          p.delay -= dt;
          continue;
        }
        p.life -= dt;
        if (p.life <= 0 || p.y > bottom) {
          list.splice(n, 1);
          continue;
        }
        p.vy += p.g * dt;
        if (p.drag) {
          p.vx -= p.vx * p.drag * dt;
          p.vy -= p.vy * p.drag * 0.5 * dt;
        }
        p.x += (p.vx + (p.sway ? Math.sin(t * 3 + p.phase) * p.sway : 0)) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.flip += p.vf * dt;
      }
    },
    /** layer: "back" (z < 1), "front" (z ≥ 1) or nothing for all. ox, oy shift the stage inside the canvas. */
    draw(ctx, { dpr, ox = 0, oy = 0, layer = null }) {
      for (let n = list.length - 1; n >= 0; n--) {
        const p = list[n];
        if (p.delay > 0 || (layer && p.z >= 1 !== (layer === "front"))) continue;
        const c = Math.cos(p.flip);
        const s = p.s * p.z;
        ctx.setTransform(dpr, 0, 0, dpr, (p.x + ox) * dpr, (p.y + oy) * dpr);
        ctx.rotate(p.rot);
        ctx.scale(p.vf && !p.flipY ? c : 1, p.flipY ? c : 1);
        ctx.globalAlpha = Math.min(1, p.life * p.fade);
        ctx.drawImage(p.img, -s / 2, (-s * p.img.height) / p.img.width / 2, s, (s * p.img.height) / p.img.width);
        if (glint && p.vf && !p.flipY && c > 0.93) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = (c - 0.93) * 12;
          ctx.drawImage(glint, -s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
          ctx.globalCompositeOperation = "source-over";
        }
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
    },
  };
}

// ---- recipes: `ps` is an engine, `art` holds fx_coin, fx_star, fx_glint (and c0…c5 for confetti) ----------------

/** A quick spray of stars and glints from a point: the answer to a tap, a tick, a small event. */
export function sparks(ps, art, x, y, n, power = 1) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, TAU),
      v = rnd(120, 340) * power;
    ps.add({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 120,
      s: rnd(12, 30),
      img: i % 2 ? art.fx_glint : art.fx_star,
      life: rnd(0.45, 0.75),
      fade: 3,
    });
  }
}

/** Coins and stars thrown up from a point and raining down: a prize has landed. */
export function coinBurst(ps, art, x, y, n = 54) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rnd(-1.25, 1.25),
      v = rnd(260, 740),
      coin = i % 3 !== 2;
    ps.add({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 120,
      rot: rnd(0, 6),
      vr: rnd(-4, 4),
      flip: rnd(0, 6),
      vf: coin ? rnd(7, 13) : 0,
      s: coin ? rnd(26, 42) : rnd(18, 36),
      img: coin ? art.fx_coin : i % 2 ? art.fx_star : art.fx_glint,
      life: rnd(1.5, 2.5),
      fade: 3,
    });
  }
}

/** A fountain of coins and stars from under the prize. behind = most of it flies behind the prize. */
export function fountain(ps, art, x, y, n, power = 1, behind = false) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rnd(-0.95, 0.95),
      v = rnd(300, 720) * power,
      coin = i % 4 !== 3;
    ps.add({
      x: x + rnd(-30, 30),
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 950,
      z: behind ? rnd(0.5, 0.95) : rnd(0.55, 1.5),
      rot: rnd(0, 6),
      vr: rnd(-3.5, 3.5),
      flip: rnd(0, 6),
      vf: coin ? rnd(6, 13) : 0,
      s: coin ? 34 : rnd(24, 38),
      img: coin ? art.fx_coin : art.fx_star,
      life: 2.6,
    });
  }
}

/** A coin cannon from a lower corner (side −1 left, 1 right): a tight jet across the screen. */
export function cannon(ps, art, { side, n = 22, width, height }) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 - side * rnd(0.42, 0.92),
      v = rnd(760, 1280),
      coin = i % 4 !== 3;
    ps.add({
      x: side < 0 ? -14 : width + 14,
      y: height - 70 + rnd(0, 50),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 980,
      z: rnd(0.7, 1.55),
      rot: rnd(0, 6),
      vr: rnd(-4, 4),
      flip: rnd(0, 6),
      vf: coin ? rnd(7, 14) : 0,
      s: coin ? 34 : rnd(24, 38),
      img: coin ? art.fx_coin : art.fx_star,
      life: 2.8,
    });
  }
}

/** Paper confetti blown in from both sides at height y; it flutters down slowly. */
export function confetti(ps, art, { n, width, y = 330 }) {
  const paper = ["c0", "c1", "c2", "c3", "c4", "c5"].map((k) => art[k]).filter(Boolean);
  if (!paper.length) return;
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0,
      a = left ? -0.9 - rnd(0, 0.5) : -2.25 + rnd(0, 0.5),
      v = rnd(380, 800);
    ps.add({
      x: left ? -10 : width + 10,
      y: y + rnd(0, 80),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 260,
      drag: 1.6,
      z: rnd(0.6, 0.99),
      rot: rnd(0, 6),
      vr: rnd(-3, 3),
      flip: rnd(0, 6),
      vf: rnd(3, 8),
      flipY: true,
      s: rnd(40, 62),
      img: paper[i % paper.length],
      life: 4.5,
      sway: rnd(30, 70),
      phase: rnd(0, 6),
    });
  }
}

/** A firework in the sky: a round spray of stars and glints that hang and fall. (The ring is the caller's.) */
export function firework(ps, art, x, y, n = 18) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(0, 0.3),
      v = rnd(130, 340);
    ps.add({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 170,
      drag: 2.3,
      z: 1.05,
      rot: rnd(0, 6),
      vr: rnd(-2.5, 2.5),
      s: i % 3 ? rnd(15, 27) : rnd(26, 40),
      img: i % 3 ? art.fx_star : art.fx_glint,
      life: 1.15,
      fade: 1.2,
    });
  }
}

/** A low puff of glints at the feet of something heavy that has just landed. */
export function dust(ps, art, x, y, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = Math.PI + rnd(0, Math.PI);
    ps.add({
      x,
      y,
      vx: Math.cos(a) * rnd(60, 180),
      vy: Math.sin(a) * 40 - 20,
      g: -30,
      drag: 2.5,
      z: 1.2,
      s: rnd(22, 42),
      img: art.fx_glint,
      life: 0.9,
      fade: 1.2,
    });
  }
}
