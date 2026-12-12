// Frame loop (paused when the page is hidden), still starfield, particles (a loop only while they
// exist), confetti, gift artwork.
import { shade, rar } from './ui.js';
import { SFX } from './sfx.js';

const g = window.gsap;
export const DPR = Math.min(2, window.devicePixelRatio || 1);
export const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// The motion tokens of tokens.css, for gsap: durations in seconds, the rise in px.
const tok = getComputedStyle(document.documentElement);
const sec = (name, ms) => (parseFloat(tok.getPropertyValue(name)) || ms) / 1000;
export const DUR = { fast: sec('--dur-fast', 120), base: sec('--dur-base', 180), slow: sec('--dur-slow', 220) };
export const LIFT = parseFloat(tok.getPropertyValue('--lift')) || 0;
// A sheet comes: the dim fades in, the card rises; it goes: all of it fades out, quickly.
export function sheetIn(ov, card) {
  g.from(ov, { opacity: 0, duration: DUR.base });
  g.from(card, { y: 2 * LIFT, opacity: 0, duration: DUR.slow, ease: 'power3.out' });
}
export const sheetOut = (ov, done) => g.to(ov, { opacity: 0, duration: DUR.fast, ease: 'power2.in', onComplete: done });

const subs = new Set();
let raf = 0;
function tick(t) {
  raf = 0;
  if (document.hidden || !subs.size) return;
  for (const fn of [...subs]) fn(t);
  raf = requestAnimationFrame(tick);
}
function kick() { if (!raf && !document.hidden && subs.size) raf = requestAnimationFrame(tick); }
export function onFrame(fn) {
  subs.add(fn);
  kick();
  return () => subs.delete(fn);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

let bg, bx, fxc, fc, parts = [];
const stars = [...Array(60)].map(() => ({ x: Math.random(), y: Math.random(), s: Math.random() * 1.4 + .3, p: Math.random() * 6 }));
const fit = c => { c.width = Math.round(c.clientWidth * DPR); c.height = Math.round(c.clientHeight * DPR); };

// The starfield is one still frame: drawn at start and on resize, never per frame.
function drawStars() {
  bx.clearRect(0, 0, bg.width, bg.height);
  for (const s of stars) {
    const a = RM ? .5 : .2 + .8 * Math.abs(Math.sin(s.p));
    bx.fillStyle = `rgba(210,190,255,${a * .5})`;
    bx.beginPath();
    bx.arc(s.x * bg.width, s.y * bg.height, s.s * DPR, 0, 7);
    bx.fill();
  }
}

// The particle loop runs only while particles exist; the last one clears the canvas and stops it.
let offParts = null;
function stepParts() {
  fc.clearRect(0, 0, fxc.width, fxc.height);
  parts = parts.filter(p => p.l > 0);
  if (!parts.length) {
    if (offParts) offParts();
    offParts = null;
    return;
  }
  for (const p of parts) {
    p.x += p.vx; p.y += p.vy; p.vy += .22 * DPR; p.vx *= .98; p.l -= .017;
    fc.globalAlpha = Math.max(p.l, 0);
    fc.fillStyle = p.c;
    fc.beginPath();
    fc.arc(p.x, p.y, p.s, 0, 7);
    fc.fill();
  }
  fc.globalAlpha = 1;
}

export function initFx() {
  bg = document.getElementById('bg');
  fxc = document.getElementById('fx');
  bx = bg.getContext('2d');
  fc = fxc.getContext('2d');
  const resize = () => { fit(bg); fit(fxc); drawStars(); };
  resize();
  window.addEventListener('resize', resize);
  if (g && g.config && RM) g.globalTimeline.timeScale(2);
}

export function burst(x, y, cols, n = 40, sp = 6) {
  if (RM) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = Math.random() * sp + 1;
    parts.push({ x: x * DPR, y: y * DPR, vx: Math.cos(a) * v * DPR, vy: Math.sin(a) * v * DPR - 2 * DPR, l: 1, c: cols[i % cols.length], s: (Math.random() * 3 + 1.2) * DPR });
  }
  if (!offParts) offParts = onFrame(stepParts);
}

export function flash(o = .7, d = .6) {
  if (RM) return;
  g.fromTo('#flash', { opacity: o }, { opacity: 0, duration: d });
}

// The confetti is for a prize: it loads once in the background when the first game opens (or before
// a recovered win is shown), not with the page; celebrate() in fx.js does nothing until
// window.confetti exists. Resolves when it is there or failed (the next call tries again).
let confetti = null;
export function loadConfetti() {
  confetti = confetti || new Promise(done => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/confetti.browser.min.js', import.meta.url).href;
    s.onload = done;
    s.onerror = () => { confetti = null; s.remove(); done(); };
    document.head.append(s);
  });
  return confetti;
}

let cf, cfTimers = [], cfIv = 0;
export function celebrate(r) {
  if (RM || !window.confetti) return;
  cf = cf || window.confetti.create(document.getElementById('cf'), { resize: true, useWorker: false, disableForReducedMotion: true });
  const c = rar(r).c;
  cf({ particleCount: 60 + r * 45, spread: 75 + r * 15, startVelocity: 36 + r * 4, origin: { y: .55 }, colors: [c, '#ffffff', '#ffd76a'], scalar: .9 + r * .1 });
  if (r >= 2) {
    cfTimers.push(setTimeout(() => cf({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0, y: .75 }, colors: [c, '#fff'] }), 220));
    cfTimers.push(setTimeout(() => cf({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1, y: .75 }, colors: [c, '#fff'] }), 320));
  }
  if (r === 3) {
    let n = 0;
    clearInterval(cfIv);
    cfIv = setInterval(() => {
      cf({ particleCount: 5, angle: 270, spread: 30, startVelocity: 6, gravity: 1.3, origin: { x: Math.random(), y: -.05 }, colors: ['#ffd76a', '#ffb21f', '#fff3b0'], shapes: ['circle'], scalar: 1.4 });
      SFX.coin();
      if (++n > 22) clearInterval(cfIv);
    }, 90);
  }
}

// The win modal was closed: no more confetti is launched and the flying pieces vanish.
export function stopCelebrate() {
  cfTimers.forEach(clearTimeout);
  cfTimers = [];
  clearInterval(cfIv);
  cfIv = 0;
  if (cf) cf.reset();
}

// An overlay covers the page: its animations pause (css `.ovl`) and canvases stop drawing. Each
// overlay calls setCovered(true) when it opens and setCovered(false) when it closes; the page is
// covered while any is open. COVER_EVENT tells the canvases the page changed.
export const COVER_EVENT = 'lb:cover';
let covers = 0;
export function setCovered(on) {
  covers = Math.max(0, covers + (on ? 1 : -1));
  document.documentElement.classList.toggle('ovl', covers > 0);
  document.dispatchEvent(new Event(COVER_EVENT));
}
export const isCovered = () => document.documentElement.classList.contains('ovl');

export function giftSVG(r, col) {
  const c = col || rar(r).c, rb = r === 3 ? ['#ff6b8b', '#c8123d', '#8e0a2a'] : ['#fff1b8', '#e0a52a', '#9a6a0c'];
  const L = (a, b, id) => `<linearGradient id="${id}" x1="0" y1="0" x2="${a}" y2="${b}">`;
  return `<svg viewBox="0 0 160 160" width="164" height="164" style="overflow:visible" aria-hidden="true"><defs><filter id="bl"><feGaussianBlur stdDeviation="4"/></filter>
${L(1, 1, 'gf')}<stop offset="0" stop-color="${shade(c, .05)}"/><stop offset="1" stop-color="${shade(c, -.38)}"/></linearGradient>
${L(1, 0, 'gs')}<stop offset="0" stop-color="${shade(c, -.5)}"/><stop offset="1" stop-color="${shade(c, -.62)}"/></linearGradient>
${L(1, 1, 'gt')}<stop offset="0" stop-color="${shade(c, .4)}"/><stop offset="1" stop-color="${shade(c, .05)}"/></linearGradient>
${L(0, 1, 'rb')}<stop offset="0" stop-color="${rb[0]}"/><stop offset=".55" stop-color="${rb[1]}"/><stop offset="1" stop-color="${rb[2]}"/></linearGradient>
<radialGradient id="lp" cx=".35" cy=".35"><stop offset="0" stop-color="${rb[0]}"/><stop offset=".7" stop-color="${rb[1]}"/><stop offset="1" stop-color="${rb[2]}"/></radialGradient></defs>
<ellipse cx="82" cy="146" rx="56" ry="8" fill="#000" opacity=".55" filter="url(#bl)"/>
<g><polygon points="26,80 100,93 100,142 26,129" fill="url(#gf)"/><polygon points="100,93 134,81 134,129 100,142" fill="url(#gs)"/>
<polygon points="56,85.3 70,87.7 70,136.7 56,134.3" fill="url(#rb)"/><polygon points="112,88.8 122,85.2 122,133.6 112,137.4" fill="${rb[2]}"/>
<path d="M26 80 L100 93" stroke="rgba(0,0,0,.35)" stroke-width="3"/></g>
<g id="glid"><polygon points="20,66 100,80 140,66 60,54" fill="url(#gt)"/><polygon points="20,66 100,80 100,94 20,80" fill="${shade(c, -.12)}"/><polygon points="100,80 140,66 140,80 100,94" fill="${shade(c, -.45)}"/>
<polygon points="56,72.3 70,74.75 110,62.75 96,60.3" fill="url(#rb)"/><polygon points="112,75.8 122,72.3 42,58.3 32,61.8" fill="url(#rb)"/>
<polygon points="56,72.3 70,74.75 70,88.75 56,86.3" fill="${rb[1]}"/><polygon points="112,75.8 122,72.3 122,86.3 112,89.8" fill="${rb[2]}"/>
<path d="M20 66 L100 80 L140 66" stroke="rgba(255,255,255,.55)" stroke-width="1.2" fill="none"/>
<path d="M80 66 L66 86 L73 84 L75 92 Z" fill="${rb[2]}"/><path d="M86 66 L100 84 L93 83 L92 91 Z" fill="${rb[1]}"/>
<path d="M83 63 C62 36 34 52 58 68 C66 72 76 68 83 63 Z" fill="url(#lp)"/><path d="M80 63 C66 50 52 56 62 64 C68 67 75 66 80 63 Z" fill="${rb[2]}" opacity=".55"/>
<path d="M83 63 C104 34 134 50 108 68 C100 72 90 68 83 63 Z" fill="url(#lp)"/><path d="M86 63 C100 49 116 55 105 64 C99 67 92 66 86 63 Z" fill="${rb[2]}" opacity=".55"/>
<ellipse cx="83" cy="64" rx="8" ry="6" fill="url(#lp)" stroke="${rb[2]}" stroke-width="1"/><ellipse cx="80.5" cy="62" rx="3" ry="1.6" fill="#fff" opacity=".7"/></g></svg>`;
}
