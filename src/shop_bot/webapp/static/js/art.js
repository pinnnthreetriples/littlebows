// SVG icons and lobby card artwork. No emoji anywhere in the UI.
const GEM = '<path d="M8 14 L14 6 H26 L32 14 L20 36 Z" fill="url(#gm)" stroke="#fff" stroke-width="1"/>'
  + '<path d="M8 14 H32 M14 6 L17 14 L20 36 L23 14 L26 6" fill="none" stroke="rgba(255,255,255,.65)" stroke-width="1"/>';
const GDEF = '<defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8fdff"/>'
  + '<stop offset=".45" stop-color="#5ee7ff"/><stop offset="1" stop-color="#7b3dff"/></linearGradient></defs>';

export const ICON = {
  back: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>',
  check: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" stroke="#20e3a2" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
  checkW: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
  star: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="#fff"/></svg>',
  crypto: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l-8 14z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M12 7v14" stroke="#fff" stroke-width="2"/></svg>',
  ptr: '<svg width="40" height="52" viewBox="0 0 40 52" aria-hidden="true"><defs><linearGradient id="pg" x1="0" x2="1"><stop offset="0" stop-color="#fff3c0"/><stop offset=".5" stop-color="#ffc93c"/><stop offset="1" stop-color="#b8790a"/></linearGradient></defs><path d="M20 50 L5 18 A16 16 0 1 1 35 18 Z" fill="url(#pg)" stroke="#7a4b00" stroke-width="1.5"/><circle cx="20" cy="15" r="6" fill="#ff3d7f" stroke="#fff" stroke-width="2"/></svg>',
  q: '<svg width="24" height="24" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 14 L14 6 H26 L32 14 L20 36 Z" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.3)" stroke-width="2"/></svg>',
  gem: `<svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true">${GDEF}${GEM}</svg>`,
  bomb: '<svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true"><circle cx="18" cy="23" r="12" fill="#1a1a22" stroke="#666"/><circle cx="14" cy="19" r="3" fill="rgba(255,255,255,.35)"/><path d="M26 13 Q30 6 35 7" stroke="#c9a46a" stroke-width="2" fill="none"/><circle cx="35" cy="7" r="3" fill="#ffb21f"/></svg>',
  gift: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="12" rx="2" fill="none" stroke="#20e3a2" stroke-width="2"/><path d="M12 9v12M3 13h18M12 9C9 3 5 6 8 9M12 9c3-6 7-3 4 0" stroke="#20e3a2" stroke-width="2" fill="none"/></svg>',
};

export const PIP = {
  1: [[.5, .5]],
  2: [[.27, .27], [.73, .73]],
  3: [[.27, .27], [.5, .5], [.73, .73]],
  4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
  5: [[.27, .27], [.73, .27], [.5, .5], [.27, .73], [.73, .73]],
  6: [[.27, .25], [.73, .25], [.27, .5], [.73, .5], [.27, .75], [.73, .75]],
};

const WCOL = ['#ff3d7f', '#ffc93c', '#7b3dff', '#20e3a2', '#3fa9ff', '#ff7a00', '#b65cff', '#ffe58a'];
const wedge = (i, r) => {
  const a0 = (i * 45 - 90) * Math.PI / 180, a1 = a0 + Math.PI / 4;
  return `<path d="M0 0 L${(Math.cos(a0) * r).toFixed(1)} ${(Math.sin(a0) * r).toFixed(1)} A${r} ${r} 0 0 1 ${(Math.cos(a1) * r).toFixed(1)} ${(Math.sin(a1) * r).toFixed(1)}Z" fill="${WCOL[i]}"/>`;
};
const die = (x, y, rot, v) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-21" y="-21" width="42" height="42" rx="10" fill="#fffaf0" stroke="#e6d9c2"/>${
  PIP[v].map(([a, b]) => `<circle cx="${((a - .5) * 42).toFixed(1)}" cy="${((b - .5) * 42).toFixed(1)}" r="${v === 1 ? 6.5 : 4.2}" fill="${v === 1 ? '#e0193f' : '#2a1d55'}"/>`).join('')}</g>`;

export const ART = {
  wheel: `<svg viewBox="-54 -54 108 108" class="a-rot">${[...Array(8)].map((_, i) => wedge(i, 44)).join('')}<circle r="47" fill="none" stroke="#ffd76a" stroke-width="6"/>${
    [...Array(16)].map((_, i) => `<circle cx="${(Math.cos(i * Math.PI / 8) * 47).toFixed(1)}" cy="${(Math.sin(i * Math.PI / 8) * 47).toFixed(1)}" r="1.8" fill="#fff"/>`).join('')}<circle r="9" fill="#ffd76a" stroke="#7a4b00"/></svg>`,
  dice: `<svg viewBox="0 0 112 100" class="a-fl">${die(38, 60, -14, 5) + die(74, 40, 12, 6)}</svg>`,
  mines: `<svg viewBox="0 0 100 100">${GDEF}${[0, 1, 2].map(r => [0, 1, 2].map(c => `<rect x="${6 + c * 31}" y="${6 + r * 31}" width="27" height="27" rx="7" fill="${r === 1 && c === 1 ? '#0f3b33' : 'rgba(255,255,255,.22)'}"/>`).join('')).join('')}<g transform="translate(36 35) scale(.72)" class="a-fl">${GEM}</g></svg>`,
};
