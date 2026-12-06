// The player's wheel: a big arc. The wheel is wider than the screen, so only its top rim with about
// three sectors shows, the pointer stays at the top centre and the won sector stops under it. The
// editor keeps the full circle (wheel.js). A frame draws the sectors that are on screen as vector
// wedges filled with gradients baked once (a radial gradient about the wheel's centre does not
// change when the wheel turns), puts one baked label sprite on each, and blits the baked gold rim
// and bulbs. The sector logic (segments, landing, scheduler) is wheel.js's.
import { DPR, RM } from '../fx.js';
import { SFX, haptic } from '../sfx.js';
import { ICON } from '../art.js';
import { setHtml } from '../ui.js';
import { T } from '../i18n.js';
import { drawnSectors } from './sectors.js';
import { buildSegments, pickTarget, animateSpin, scheduler, sectorStops, bulbLit } from './wheel.js';

const g = window.gsap;
const MIN_SECTORS = 16, TOP = 48, RAD = Math.PI / 180;
const FONT = s => `700 ${s}px Manrope, sans-serif`;

// Canvas size, wheel radius and the layers' sizes for a stage W by boxH css px. The radius comes
// from the width (about three sectors across); the canvas takes the stage's height, but no deeper
// than the wheel allows. The wheel's centre is below the canvas: rIn is the nearest radius that is
// on screen (the bottom centre).
function geometry(W, boxH, m) {
  const A = 360 / m, k = DPR;
  // ~3 sectors across the width; on a tall stage the wheel grows (up to 1.2 W) to reach its bottom
  const byWidth = W / (2 * Math.sin(1.5 * A * RAD)), byHeight = Math.min(1.2 * W, (boxH - TOP) / .97);
  const R = Math.min(1.7 * W, Math.max(.85 * W, byWidth, byHeight));
  const H = Math.round(Math.min(Math.max(boxH, TOP + 60), TOP + .97 * R));
  const rimW = Math.round(Math.min(26, Math.max(16, W * .052)));
  const cy = TOP + R, rMin = cy - H;
  // the rim layer: its rows from the top to the rim's lowest visible edge and its glow
  const rimH = Math.min(H, Math.ceil(TOP + R - Math.sqrt(R * R - W * W / 4) + rimW + 40));
  return {
    W, H, k, A, R, rimW, rimH, Ro: R - rimW, Rb: R - rimW / 2, br: Math.max(3.4, rimW * .24), cx: W / 2, cy,
    rIn: Math.floor(rMin) - 2, half: Math.atan2(W / 2, rMin) / RAD, pw: Math.round(W * k), ph: Math.round(H * k), rph: Math.round(rimH * k),
  };
}

function offscreen(w, h) {
  const o = document.createElement('canvas');
  o.width = w;
  o.height = h;
  return o;
}

// ---- the label: horizontal along the tangent; 16px down to 11px, then two lines, then an ellipsis

function ellipsis(x, t, maxW) {
  while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

// The two-line split whose longer line is the shortest (null for a single word).
function twoLines(x, text) {
  const w = text.split(' ');
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const lines = [w.slice(0, i).join(' '), w.slice(i).join(' ')];
    const m = Math.max(...lines.map(l => x.measureText(l).width));
    if (!best || m < best.m) best = { lines, m };
  }
  return best;
}

function fitLabel(x, text, maxW) {
  for (let s = 16; s >= 11; s--) {
    x.font = FONT(s);
    if (x.measureText(text).width <= maxW) return { size: s, lines: [text] };
  }
  for (let s = 13; s >= 11; s--) {
    x.font = FONT(s);
    const t = twoLines(x, text);
    if (t && t.m <= maxW) return { size: s, lines: t.lines };
  }
  x.font = FONT(11);
  const t = twoLines(x, text);
  const cut = l => (x.measureText(l).width <= maxW ? l : ellipsis(x, l, maxW));
  return { size: 11, lines: (t ? t.lines : [text]).map(cut) };
}

const scratch = offscreen(1, 1).getContext('2d');

// A prize's label as a sprite: the text block only, at device resolution, to be drawn upright at
// radius rl (the horizontal text at the top of a sector).
function bakeLabel(G, name) {
  const rl = G.Ro - Math.min(64, Math.max(26, .11 * G.R));
  const { size, lines } = fitLabel(scratch, name, 2 * (rl - 12) * Math.sin(G.A * RAD / 2) - 14);
  const lh = size * 1.12, pad = 5;
  const w = Math.ceil(Math.max(...lines.map(l => scratch.measureText(l).width))) + 2 * pad;
  const h = Math.ceil(lines.length * lh) + 2 * pad;
  const o = offscreen(Math.ceil(w * G.k), Math.ceil(h * G.k)), x = o.getContext('2d');
  x.setTransform(G.k, 0, 0, G.k, 0, 0);
  x.font = FONT(size);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.lineWidth = 3;
  x.strokeStyle = 'rgba(10,4,30,.7)';
  x.fillStyle = '#fff';
  lines.forEach((l, i) => {
    x.strokeText(l, w / 2, pad + (i + .5) * lh);
    x.fillText(l, w / 2, pad + (i + .5) * lh);
  });
  return { img: o, w: o.width / G.k, h: o.height / G.k, rl };
}

// ---- baked layers

// The wedge of one sector pointing up, centred on the wheel's centre (0, 0).
function wedge(x, G) {
  const h = G.A * RAD / 2, a0 = -Math.PI / 2 - h, a1 = -Math.PI / 2 + h;
  x.beginPath();
  x.arc(0, 0, G.Ro, a0, a1);
  x.arc(0, 0, G.rIn, a1, a0, true);
  x.closePath();
}

// One label sprite per prize, shared by the sectors that repeat it.
function bakeLabels(G, segs) {
  const made = new Map();
  return segs.map(s => {
    if (!made.has(s.idx)) made.set(s.idx, bakeLabel(G, s.name));
    return made.get(s.idx);
  });
}

// One gradient per sector look (prize and shading), shared by the sectors that repeat it. It is a
// radial gradient about the wheel's centre, so it stays right for a sector turned to any angle.
function bakeFills(x, G, segs) {
  const made = new Map();
  return segs.map((s, i) => {
    const key = `${s.idx}:${i % 2}`;
    if (!made.has(key)) {
      const gr = x.createRadialGradient(0, 0, G.rIn, 0, 0, G.Ro), [c0, c1] = sectorStops(s, i);
      gr.addColorStop(0, c0);
      gr.addColorStop(1, c1);
      made.set(key, gr);
    }
    return made.get(key);
  });
}

// The gold ring with its glow (glow 2: landed). Nothing else: the sectors are drawn over its inner half.
function bakeRim(G, glow) {
  const o = offscreen(G.pw, G.rph), x = o.getContext('2d');
  x.setTransform(G.k, 0, 0, G.k, 0, 0);
  const rg = x.createLinearGradient(0, 0, G.W, G.rimW * 5);
  rg.addColorStop(0, '#fff0b8'); rg.addColorStop(.3, '#d79b1f'); rg.addColorStop(.62, '#8a5a05'); rg.addColorStop(1, '#ffd76a');
  x.beginPath();
  x.arc(G.cx, G.cy, G.R, 0, 7);
  x.arc(G.cx, G.cy, G.Ro, 0, 7, true);
  x.fillStyle = rg;
  x.shadowColor = glow === 2 ? 'rgba(255,220,120,.9)' : 'rgba(255,170,40,.45)';
  x.shadowBlur = (glow === 2 ? 28 : 16) * G.k;
  x.fill();
  x.shadowBlur = 0;
  x.lineWidth = 1.5;
  x.strokeStyle = 'rgba(255,248,210,.85)';
  x.beginPath();
  x.arc(G.cx, G.cy, G.R - .75, 0, 7);
  x.stroke();
  x.strokeStyle = 'rgba(58,28,0,.75)';
  x.beginPath();
  x.arc(G.cx, G.cy, G.Ro + .75, 0, 7);
  x.stroke();
  return o;
}

function bakeBulb(G, b, on) {
  const o = offscreen(b.size, b.size), x = o.getContext('2d');
  x.setTransform(G.k, 0, 0, G.k, -b.ox, -b.oy);
  x.beginPath();
  x.arc(b.x, b.y, G.br, 0, 7);
  x.fillStyle = on ? '#fffbe0' : '#6e5018';
  if (on) { x.shadowColor = '#ffd76a'; x.shadowBlur = 10 * G.k; }
  x.fill();
  return o;
}

// The bulbs sit at fixed places along the visible rim, an even number so none is under the pointer.
// Each is baked at its own sub-pixel position: a blit at whole pixels equals drawing it in place.
function bakeBulbs(G) {
  const step = Math.min(38, Math.max(26, G.W * .085)) / G.Rb;
  const lim = Math.asin(Math.min(1, (G.W / 2 + G.br + 6) / G.Rb));
  const K = Math.ceil(lim / step + .5), pad = Math.ceil(G.k * (G.br + 12)), out = [];
  for (let n = -K; n < K; n++) {
    const th = (n + .5) * step, x = G.cx + Math.sin(th) * G.Rb, y = G.cy - Math.cos(th) * G.Rb;
    const b = { x, y, ox: Math.floor(G.k * x) - pad, oy: Math.floor(G.k * y) - pad, size: pad * 2 };
    out.push({ ox: b.ox, oy: b.oy, on: bakeBulb(G, b, true), off: bakeBulb(G, b, false) });
  }
  return out;
}

// ---- one frame

// The angle from the top to a sector's centre, in -180..180, when the wheel is turned to r.
const fromTop = (i, A, r) => ((i * A + A / 2 + r + 180) % 360 + 360) % 360 - 180;

// Turn about the wheel's centre by deg (clockwise) at device scale.
function turn(x, G, deg) {
  const c = Math.cos(deg * RAD) * G.k, s = Math.sin(deg * RAD) * G.k;
  x.setTransform(c, s, -s, c, G.cx * G.k, G.cy * G.k);
}

function drawSectors(x, G, W, L) {
  const lim = G.half + G.A / 2 + 1;
  x.lineWidth = 2;
  x.strokeStyle = 'rgba(255,220,140,.95)';
  L.fills.forEach((fill, i) => {
    const d = fromTop(i, G.A, W.r);
    if (Math.abs(d) > lim) return;
    turn(x, G, d);
    wedge(x, G);
    x.fillStyle = fill;
    x.fill();
    x.stroke();
    const lb = L.labels[i];
    if (Math.abs(lb.rl * Math.sin(d * RAD)) < G.W / 2 + lb.w) x.drawImage(lb.img, -lb.w / 2, -lb.rl - lb.h / 2, lb.w, lb.h);
  });
}

// The landed sector blinks white; it stands under the pointer.
function drawHighlight(x, G, W, t) {
  if (W.win < 0 || Math.floor(t / 170) % 2 !== 0) return;
  turn(x, G, fromTop(W.win, G.A, W.r));
  wedge(x, G);
  x.fillStyle = 'rgba(255,255,255,.28)';
  x.fill();
  x.strokeStyle = '#fff';
  x.lineWidth = 3;
  x.stroke();
}

function drawFrame(x, W, t, L) {
  const G = L.G;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, G.pw, G.ph);
  x.drawImage(L.rims[W.mode === 2 ? 1 : 0], 0, 0);
  drawSectors(x, G, W, L);
  x.setTransform(1, 0, 0, 1, 0, 0);
  L.bulbs.forEach((b, i) => x.drawImage(bulbLit(W.mode, i, t) ? b.on : b.off, b.ox, b.oy));
  drawHighlight(x, G, W, t);
}

// The canvas follows the stage's size (a window resized, the phone turned): rebuild runs once the
// size has settled, and only when changed() says the size is not the baked one. check() looks again
// (a spin held the change back).
function watchSize(wb, changed, rebuild) {
  let timer = 0;
  const check = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (changed()) rebuild(); }, 120);
  };
  const ro = new ResizeObserver(check);
  ro.observe(wb);
  return { check, stop() { clearTimeout(timer); ro.disconnect(); } };
}

export function mount(stage, ctx) {
  setHtml(stage, `<div class="wb arc"><canvas></canvas><div class="ptr">${ICON.ptr}</div></div>`);
  const wb = stage.querySelector('.wb'), ptr = stage.querySelector('.ptr'), cv = wb.querySelector('canvas');
  const x = cv.getContext('2d'), W = { r: 0, win: -1, mode: 0, last: 0 };
  // drawn: the prizes the sectors on screen show (not the page's state, which a refresh changes).
  const drawn = drawnSectors(ctx.tier().prizes);
  let L = null, dead = false, sched = null;

  const box = () => [Math.round(wb.clientWidth) || 360, Math.round(wb.clientHeight) || 250];
  // Size the canvas to the stage and bake the layers for these sectors (clears the canvas). With
  // another number of sectors a sector is centred under the pointer again.
  function bake(segs) {
    const G = geometry(...box(), segs.length);
    if (!L || L.G.A !== G.A) { W.r = -G.A / 2; W.last = Math.floor(W.r / G.A); }
    cv.width = G.pw;
    cv.height = G.ph;
    cv.style.width = G.W + 'px';
    cv.style.height = G.H + 'px';
    L = { segs, G, box: box(), rims: [bakeRim(G, 0), bakeRim(G, 2)], bulbs: bakeBulbs(G), fills: bakeFills(x, G, segs), labels: bakeLabels(G, segs) };
  }
  const paint = prizes => {
    if (!prizes) return;
    bake(buildSegments({ prizes }, MIN_SECTORS));
    if (sched) draw(performance.now());
  };

  function draw(t) {
    drawFrame(x, W, t, L);
    const kk = Math.floor(W.r / L.G.A);
    if (kk === W.last) return;
    W.last = kk;
    if (W.mode !== 1) return;
    SFX.tick();
    haptic.impact('light');
    if (!RM) g.fromTo(ptr, { rotation: -28 }, { rotation: 0, duration: .45, ease: 'elastic.out(1,.3)' });
  }

  paint(ctx.tier().prizes);
  sched = scheduler(W, draw);
  const setMode = m => sched.setMode(m);
  // a spin holds a new size back: the wheel is not baked again under the spinning sectors
  const size = watchSize(wb, () => !dead && W.mode !== 1 && box().join() !== L.box.join(), () => { bake(L.segs); draw(performance.now()); });
  // The label font arrives after the first bake: bake again with it.
  if (document.fonts) {
    Promise.all([document.fonts.load(FONT(16), '\u0410\u0430'), document.fonts.load(FONT(16), 'Aa')])
      .then(() => { if (!dead) { bake(L.segs); draw(performance.now()); } });
  }
  setMode(0);

  return {
    onTier() {
      g.to(cv, { opacity: .1, duration: .16, yoyo: true, repeat: 1, ease: 'power2.in', onRepeat: () => paint(drawn.tier(ctx.tier().prizes)) });
    },
    // The state was loaded again (the tab came back): the owner may have changed the sectors.
    onState() {
      if (W.mode === 1) return; // spinning: run() already holds the won prize
      const prizes = drawn.state(ctx.tier().prizes);
      if (!prizes) return;
      W.win = -1; // the highlighted sector of the last win may be another prize now
      setMode(0);
      paint(prizes);
    },
    run(res) {
      return new Promise(done => {
        paint(drawn.play(res));
        const { j, target } = pickTarget(W, L.segs, res);
        W.win = -1;
        setMode(1);
        ctx.hint(T('Крутим…'));
        animateSpin(W, target, () => {
          W.win = j;
          setMode(2);
          size.check();
          haptic.impact('heavy');
          g.fromTo(wb, { y: 5 }, { y: 0, duration: .6, ease: 'elastic.out(1,.4)' });
          done();
        });
      });
    },
    destroy() {
      dead = true;
      size.stop();
      sched.destroy();
      g.killTweensOf([W, cv, wb, ptr]);
    },
  };
}
