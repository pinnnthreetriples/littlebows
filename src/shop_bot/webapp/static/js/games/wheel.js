// Golden wheel of fortune: LED bulbs, bouncing pointer, server-decided landing segment.
import { DPR, RM, onFrame, isCovered, COVER_EVENT } from '../fx.js';
import { SFX, haptic } from '../sfx.js';
import { ICON } from '../art.js';
import { rar, shade, setHtml, DISC_C } from '../ui.js';
import { T } from '../i18n.js';
import { drawnSectors } from './sectors.js';

const g = window.gsap;
const SZ = 310, C = SZ / 2, R = 128, CSS_MAX = 400;

// min: the fewest sectors; a short prize list is repeated to reach it (the arc wheel wants more).
export function buildSegments(tier, min = 6) {
  const L = tier.prizes, n = L.length;
  const reps = n < min ? Math.ceil(min / n) : 1;
  return [...Array(n * reps)].map((_, i) => {
    const p = L[i % n];
    return { id: p.id, idx: i % n, name: p.name, price_cents: p.price_cents, rarity: p.rarity, color: p.discount ? DISC_C : null };
  });
}

function fitText(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  c.font = '700 11px Manrope, sans-serif';
  if (c.measureText(text).width <= maxW) return text;
  while (text.length > 1 && c.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text + '…';
}

// The inner and outer colour of sector i's gradient (neighbours differ a little).
export function sectorStops(s, i) {
  const col = s.color || rar(s.rarity).c;
  return [shade(col, -.62), i % 2 ? shade(col, -.12) : shade(col, -.34)];
}

function paintSegment(c, s, i, m) {
  const A = Math.PI * 2 / m, a0 = i * A - Math.PI / 2, a1 = a0 + A;
  const gr = c.createRadialGradient(0, 0, 18, 0, 0, R), [c0, c1] = sectorStops(s, i);
  gr.addColorStop(0, c0);
  gr.addColorStop(1, c1);
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, R, a0, a1);
  c.closePath();
  c.fillStyle = gr;
  c.fill();
  c.strokeStyle = 'rgba(255,220,140,.95)';
  c.lineWidth = 2;
  c.stroke();
  c.save();
  c.rotate(a0 + A / 2);
  c.textAlign = 'right';
  c.fillStyle = '#fff';
  c.shadowColor = 'rgba(0,0,0,.75)';
  c.shadowBlur = 4;
  c.font = '700 13px Manrope, sans-serif';
  c.fillText(fitText(c, s.name, R - 14 - 44), R - 14, 5);
  c.restore();
}

function paintStuds(c, m) {
  for (let i = 0; i < m; i++) {
    const a = i * Math.PI * 2 / m - Math.PI / 2, px = Math.cos(a) * (R - 7), py = Math.sin(a) * (R - 7);
    const pg = c.createRadialGradient(px - 1, py - 1, 0, px, py, 5);
    pg.addColorStop(0, '#fff');
    pg.addColorStop(1, '#c58a12');
    c.beginPath();
    c.arc(px, py, 4.5, 0, 7);
    c.fillStyle = pg;
    c.fill();
  }
}

function paintFace(segs, pixels, k) {
  const o = document.createElement('canvas');
  o.width = o.height = pixels;
  const c = o.getContext('2d');
  c.scale(k, k);
  c.translate(C, C);
  segs.forEach((s, i) => paintSegment(c, s, i, segs.length));
  const gl = c.createRadialGradient(-30, -50, 10, 0, 0, R);
  gl.addColorStop(0, 'rgba(255,255,255,.2)');
  gl.addColorStop(.6, 'rgba(255,255,255,0)');
  c.fillStyle = gl;
  c.beginPath();
  c.arc(0, 0, R, 0, 7);
  c.fill();
  paintStuds(c, segs.length);
  return o;
}

const BULBS = 24;

// Everything below is baked once into offscreen canvases with the transforms the old per-frame
// drawing used (scale k, translate C, scale .94), so blitting them at identity gives the same
// pixels. Nothing here assumes the whole circle is drawn: a frame is a blit of layers.
function offscreen(w, h) {
  const o = document.createElement('canvas');
  o.width = w;
  o.height = h;
  return o;
}

// The gold ring with its glow and the dark disc inside it. glow: 2 = landed, else idle/spinning.
function bakeRim(pixels, k, glow) {
  const o = offscreen(pixels, pixels), x = o.getContext('2d');
  x.setTransform(k, 0, 0, k, 0, 0);
  x.translate(C, C);
  x.scale(.94, .94);
  const rg = x.createLinearGradient(-C, -C, C, C);
  rg.addColorStop(0, '#fff0b8'); rg.addColorStop(.35, '#d79b1f'); rg.addColorStop(.65, '#8a5a05'); rg.addColorStop(1, '#ffd76a');
  x.beginPath();
  x.arc(0, 0, 153, 0, 7);
  x.fillStyle = rg;
  x.shadowColor = glow === 2 ? 'rgba(255,220,120,.9)' : 'rgba(255,170,40,.45)';
  x.shadowBlur = glow === 2 ? 28 : 16;
  x.fill();
  x.shadowBlur = 0;
  x.beginPath();
  x.arc(0, 0, 139, 0, 7);
  x.fillStyle = '#22113a';
  x.fill();
  return o;
}

// One lit and one unlit sprite per bulb, each baked at its own sub-pixel position so that
// blitting at whole pixels equals drawing the bulb in place (with its glow when lit).
function bakeBulbs(k) {
  const pad = Math.ceil(k * .94 * 3.8) + 40, size = pad * 2;
  return [...Array(BULBS)].map((_, i) => {
    const a = i / BULBS * Math.PI * 2, bx = Math.cos(a) * 146, by = Math.sin(a) * 146;
    const ox = Math.floor(k * (C + .94 * bx)) - pad, oy = Math.floor(k * (C + .94 * by)) - pad;
    const bake = on => {
      const o = offscreen(size, size), x = o.getContext('2d');
      x.setTransform(k, 0, 0, k, -ox, -oy);
      x.translate(C, C);
      x.scale(.94, .94);
      x.beginPath();
      x.arc(bx, by, 3.8, 0, 7);
      x.fillStyle = on ? '#fffbe0' : '#6e5018';
      if (on) { x.shadowColor = '#ffd76a'; x.shadowBlur = 12; }
      x.fill();
      return o;
    };
    return { ox, oy, on: bake(true), off: bake(false) };
  });
}

// Is bulb i lit at time t? The pattern per mode: 0 idle, 1 spinning, 2 landed (all blink together).
export function bulbLit(mode, i, t) {
  const q = Math.floor(t / (mode === 1 ? 55 : mode === 2 ? 130 : 420));
  return mode === 2 ? q % 2 === 0 : (i + q) % (mode === 1 ? 3 : 2) === 0;
}

// Blit the baked rim and the bulbs that are lit now.
function drawRim(x, W, t, rims, bulbs) {
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.drawImage(rims[W.mode === 2 ? 1 : 0], 0, 0);
  bulbs.forEach((b, i) => {
    x.drawImage(bulbLit(W.mode, i, t) ? b.on : b.off, b.ox, b.oy);
  });
  x.restore();
}

function drawHighlight(x, W, A, t) {
  if (W.win < 0 || Math.floor(t / 170) % 2 !== 0) return;
  const a0 = (W.win * A - 90) * Math.PI / 180;
  x.beginPath();
  x.moveTo(0, 0);
  x.arc(0, 0, R, a0, a0 + A * Math.PI / 180);
  x.closePath();
  x.fillStyle = 'rgba(255,255,255,.28)';
  x.fill();
  x.strokeStyle = '#fff';
  x.lineWidth = 3;
  x.stroke();
}

export function pickTarget(W, segs, res) {
  const m = segs.length, A = 360 / m;
  const want = res.params.segment;
  const cand = segs.map((s, i) => ((res.prize_id == null ? s.idx === want : s.id === res.prize_id) ? i : -1)).filter(i => i >= 0);
  const j = cand.length ? cand[Math.floor(Math.random() * cand.length)] : Math.floor(Math.random() * m);
  const near = Math.random() < .4;
  const off = near ? A * (Math.random() < .5 ? .1 + Math.random() * .06 : .84 + Math.random() * .06) : A * (.22 + Math.random() * .56);
  const base = W.r - (W.r % 360);
  return { j, target: base + 360 * 7 + (360 - (j * A + off)) };
}

export function animateSpin(W, target, stop) {
  if (RM) { g.to(W, { r: target, duration: 1.4, ease: 'power2.out', onComplete: stop }); return; }
  g.timeline()
    .to(W, { r: W.r - 16, duration: .45, ease: 'power2.inOut' })
    .to(W, { r: target + 2.5, duration: 6.2, ease: 'power4.out' })
    .to(W, { r: target, duration: .7, ease: 'power2.inOut', onComplete: stop });
}

// Draw on demand. Spinning: every frame. Idle and landed: only when a bulb or the highlight
// changes (a timer). While the page is hidden or an overlay covers the wheel nothing runs; it
// starts again when the wheel shows.
export function scheduler(W, draw) {
  let offFrame = null, timer = 0;
  const now = () => performance.now();
  const shown = () => !document.hidden && !isCovered();
  const nextDelay = t => (W.mode === 2 ? Math.min(130 - t % 130, 170 - t % 170) : 420 - t % 420) + 1;
  function stop() {
    clearTimeout(timer);
    timer = 0;
    if (offFrame) offFrame();
    offFrame = null;
  }
  function schedule() {
    stop();
    if (W.mode === 1) { offFrame = onFrame(draw); return; }
    if (shown()) timer = setTimeout(() => { draw(now()); schedule(); }, nextDelay(now()));
  }
  const wake = () => { if (shown()) { schedule(); draw(now()); } };
  document.addEventListener('visibilitychange', wake);
  document.addEventListener(COVER_EVENT, wake);
  return {
    setMode(m) { W.mode = m; schedule(); draw(now()); },
    destroy() {
      stop();
      document.removeEventListener('visibilitychange', wake);
      document.removeEventListener(COVER_EVENT, wake);
    },
  };
}

// One frame: the baked rim and bulbs, the face turned to W.r, the landed highlight. L holds the
// baked layers (rims, bulbs) and the sectors on screen (segs, face).
function drawFrame(x, k, W, t, L) {
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, x.canvas.width, x.canvas.height);
  drawRim(x, W, t, L.rims, L.bulbs);
  x.setTransform(k, 0, 0, k, 0, 0);
  x.save();
  x.translate(C, C);
  x.scale(.94, .94);
  x.rotate(W.r * Math.PI / 180);
  x.drawImage(L.face, -C, -C, SZ, SZ);
  drawHighlight(x, W, 360 / L.segs.length, t);
  x.restore();
}

// The editor passes ctx.onPick: a tap on a sector gives its prize's index.
function bindPick(cv, W, L, onPick) {
  cv.style.cursor = 'pointer';
  cv.onclick = e => {
    const a = cv.getBoundingClientRect(), u = a.width / SZ * .94;
    const dx = (e.clientX - a.left - a.width / 2) / u, dy = (e.clientY - a.top - a.height / 2) / u;
    if (Math.hypot(dx, dy) > R) return;
    const A = 360 / L.segs.length, deg = (Math.atan2(dx, -dy) * 180 / Math.PI - W.r + 3600) % 360;
    onPick(L.segs[Math.floor(deg / A)].idx);
  };
}

export function mount(stage, ctx) {
  setHtml(stage, `<div class="wb"><canvas></canvas><div class="ptr">${ICON.ptr}</div><div class="hub">LB</div></div>`);
  const wb = stage.querySelector('.wb'), ptr = stage.querySelector('.ptr'), cv = wb.querySelector('canvas');
  cv.width = cv.height = Math.round(CSS_MAX * DPR);
  const k = cv.width / SZ, x = cv.getContext('2d');
  const W = { r: 0, win: -1, mode: 0, last: 0 };
  // drawn: the prizes the sectors on screen show (not the page's state, which a refresh changes).
  const drawn = drawnSectors(ctx.tier().prizes);
  const L = { rims: [bakeRim(cv.width, k, 0), bakeRim(cv.width, k, 2)], bulbs: bakeBulbs(k), segs: null, face: null };
  const paint = prizes => {
    if (!prizes) return;
    L.segs = buildSegments({ prizes });
    L.face = paintFace(L.segs, cv.width, k);
    if (drawing) draw(performance.now());
  };
  let drawing = false;
  paint(ctx.tier().prizes);
  drawing = true;

  function draw(t) {
    drawFrame(x, k, W, t, L);
    const kk = Math.floor(W.r / (360 / L.segs.length));
    if (kk === W.last) return;
    W.last = kk;
    if (W.mode !== 1) return;
    SFX.tick();
    haptic.impact('light');
    if (!RM) g.fromTo(ptr, { rotation: -28 }, { rotation: 0, duration: .45, ease: 'elastic.out(1,.3)' });
  }
  if (ctx.onPick) bindPick(cv, W, L, ctx.onPick);

  const sched = scheduler(W, draw), setMode = m => sched.setMode(m);
  if (document.fonts) document.fonts.ready.then(() => { L.face = paintFace(L.segs, cv.width, k); draw(performance.now()); });
  setMode(0);

  return {
    onTier() {
      g.to(cv, {
        scale: .88, rotation: '+=30', duration: .18, yoyo: true, repeat: 1, ease: 'power2.in',
        onRepeat: () => paint(drawn.tier(ctx.tier().prizes)),
      });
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
          haptic.impact('heavy');
          g.fromTo(wb, { scale: 1.04 }, { scale: 1, duration: .6, ease: 'elastic.out(1,.4)' });
          done();
        });
      });
    },
    destroy() {
      sched.destroy();
      g.killTweensOf([W, cv, wb, ptr]);
    },
  };
}
