// Golden wheel of fortune: LED bulbs, bouncing pointer, server-decided landing segment.
import { DPR, RM, onFrame } from '../fx.js';
import { SFX, haptic } from '../sfx.js';
import { ICON } from '../art.js';
import { rar, shade, setHtml } from '../ui.js';
import { T } from '../i18n.js';
import { drawnSectors } from './sectors.js';

const g = window.gsap;
const SZ = 310, C = SZ / 2, R = 128, CSS_MAX = 400;

function buildSegments(tier) {
  const L = tier.prizes, n = L.length;
  const reps = n < 6 ? Math.ceil(6 / n) : 1;
  return [...Array(n * reps)].map((_, i) => {
    const p = L[i % n];
    return { id: p.id, idx: i % n, name: p.name, price_cents: p.price_cents, rarity: p.rarity };
  });
}

function fitText(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  c.font = '700 11px Manrope, sans-serif';
  if (c.measureText(text).width <= maxW) return text;
  while (text.length > 1 && c.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text + '…';
}

function paintSegment(c, s, i, m) {
  const A = Math.PI * 2 / m, a0 = i * A - Math.PI / 2, a1 = a0 + A, col = rar(s.rarity).c;
  const gr = c.createRadialGradient(0, 0, 18, 0, 0, R);
  gr.addColorStop(0, shade(col, -.62));
  gr.addColorStop(1, i % 2 ? shade(col, -.12) : shade(col, -.34));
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

function drawRim(x, W, t) {
  const rg = x.createLinearGradient(-C, -C, C, C);
  rg.addColorStop(0, '#fff0b8'); rg.addColorStop(.35, '#d79b1f'); rg.addColorStop(.65, '#8a5a05'); rg.addColorStop(1, '#ffd76a');
  x.beginPath();
  x.arc(0, 0, 153, 0, 7);
  x.fillStyle = rg;
  x.shadowColor = W.mode === 2 ? 'rgba(255,220,120,.9)' : 'rgba(255,170,40,.45)';
  x.shadowBlur = W.mode === 2 ? 28 : 16;
  x.fill();
  x.shadowBlur = 0;
  x.beginPath();
  x.arc(0, 0, 139, 0, 7);
  x.fillStyle = '#22113a';
  x.fill();
  const n = 24, q = Math.floor(t / (W.mode === 1 ? 55 : W.mode === 2 ? 130 : 420));
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, on = W.mode === 2 ? q % 2 === 0 : (i + q) % (W.mode === 1 ? 3 : 2) === 0;
    x.beginPath();
    x.arc(Math.cos(a) * 146, Math.sin(a) * 146, 3.8, 0, 7);
    x.fillStyle = on ? '#fffbe0' : '#6e5018';
    if (on) { x.shadowColor = '#ffd76a'; x.shadowBlur = 12; }
    x.fill();
    x.shadowBlur = 0;
  }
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

function pickTarget(W, segs, res) {
  const m = segs.length, A = 360 / m;
  const want = res.params.segment;
  const cand = segs.map((s, i) => ((res.prize_id == null ? s.idx === want : s.id === res.prize_id) ? i : -1)).filter(i => i >= 0);
  const j = cand.length ? cand[Math.floor(Math.random() * cand.length)] : Math.floor(Math.random() * m);
  const near = Math.random() < .4;
  const off = near ? A * (Math.random() < .5 ? .1 + Math.random() * .06 : .84 + Math.random() * .06) : A * (.22 + Math.random() * .56);
  const base = W.r - (W.r % 360);
  return { j, target: base + 360 * 7 + (360 - (j * A + off)) };
}

function animateSpin(W, target, stop) {
  if (RM) { g.to(W, { r: target, duration: 1.4, ease: 'power2.out', onComplete: stop }); return; }
  g.timeline()
    .to(W, { r: W.r - 16, duration: .45, ease: 'power2.inOut' })
    .to(W, { r: target + 2.5, duration: 6.2, ease: 'power4.out' })
    .to(W, { r: target, duration: .7, ease: 'power2.inOut', onComplete: stop });
}

export function mount(stage, ctx) {
  setHtml(stage, `<div class="wb"><canvas></canvas><div class="ptr">${ICON.ptr}</div><div class="hub">LB</div></div>`);
  const wb = stage.querySelector('.wb'), ptr = stage.querySelector('.ptr'), cv = wb.querySelector('canvas');
  cv.width = cv.height = Math.round(CSS_MAX * DPR);
  const k = cv.width / SZ, x = cv.getContext('2d');
  const W = { r: 0, win: -1, mode: 0, last: 0 };
  // drawn: the prizes the sectors on screen show (not the page's state, which a refresh changes).
  const drawn = drawnSectors(ctx.tier().prizes);
  let segs, face;
  const paint = prizes => { if (prizes) { segs = buildSegments({ prizes }); face = paintFace(segs, cv.width, k); } };
  paint(ctx.tier().prizes);

  function draw(t) {
    const A = 360 / segs.length;
    x.setTransform(k, 0, 0, k, 0, 0);
    x.clearRect(0, 0, SZ, SZ);
    x.save();
    x.translate(C, C);
    x.scale(.94, .94);
    drawRim(x, W, t);
    x.rotate(W.r * Math.PI / 180);
    x.drawImage(face, -C, -C, SZ, SZ);
    drawHighlight(x, W, A, t);
    x.restore();
    const kk = Math.floor(W.r / A);
    if (kk === W.last) return;
    W.last = kk;
    if (W.mode !== 1) return;
    SFX.tick();
    haptic.impact('light');
    if (!RM) g.fromTo(ptr, { rotation: -28 }, { rotation: 0, duration: .45, ease: 'elastic.out(1,.3)' });
  }
  // The editor passes ctx.onPick: a tap on a sector gives its prize's index.
  if (ctx.onPick) {
    cv.style.cursor = 'pointer';
    cv.onclick = e => {
      const a = cv.getBoundingClientRect(), u = a.width / SZ * .94;
      const dx = (e.clientX - a.left - a.width / 2) / u, dy = (e.clientY - a.top - a.height / 2) / u;
      if (Math.hypot(dx, dy) > R) return;
      const A = 360 / segs.length, deg = (Math.atan2(dx, -dy) * 180 / Math.PI - W.r + 3600) % 360;
      ctx.onPick(segs[Math.floor(deg / A)].idx);
    };
  }
  const off = onFrame(draw);
  if (document.fonts) document.fonts.ready.then(() => { face = paintFace(segs, cv.width, k); });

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
      W.mode = 0;
      W.win = -1; // the highlighted sector of the last win may be another prize now
      paint(prizes);
    },
    run(res) {
      return new Promise(done => {
        paint(drawn.play(res));
        const { j, target } = pickTarget(W, segs, res);
        W.mode = 1;
        W.win = -1;
        ctx.hint(T('Крутим…'));
        animateSpin(W, target, () => {
          W.mode = 2;
          W.win = j;
          haptic.impact('heavy');
          g.fromTo(wb, { scale: 1.04 }, { scale: 1, duration: .6, ease: 'elastic.out(1,.4)' });
          done();
        });
      });
    },
    destroy() { off(); g.killTweensOf([W, cv, wb, ptr]); },
  };
}
