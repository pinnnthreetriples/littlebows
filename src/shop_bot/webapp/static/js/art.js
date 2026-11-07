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
  ptr: '<svg width="40" height="56" viewBox="0 -4 40 56" aria-hidden="true"><defs><linearGradient id="pg" x1="0" x2="1"><stop offset="0" stop-color="#fff3c0"/><stop offset=".5" stop-color="#ffc93c"/><stop offset="1" stop-color="#b8790a"/></linearGradient></defs><path d="M20 50 L5 18 A16 16 0 1 1 35 18 Z" fill="url(#pg)" stroke="#7a4b00" stroke-width="1.5"/><circle cx="20" cy="15" r="6" fill="#ff3d7f" stroke="#fff" stroke-width="2"/></svg>',
  q: '<svg width="24" height="24" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 14 L14 6 H26 L32 14 L20 36 Z" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.3)" stroke-width="2"/></svg>',
  gem: `<svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true">${GDEF}${GEM}</svg>`,
  bomb: '<svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true"><circle cx="18" cy="23" r="12" fill="#1a1a22" stroke="#666"/><circle cx="14" cy="19" r="3" fill="rgba(255,255,255,.35)"/><path d="M26 13 Q30 6 35 7" stroke="#c9a46a" stroke-width="2" fill="none"/><circle cx="35" cy="7" r="3" fill="#ffb21f"/></svg>',
  gift: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="12" rx="2" fill="none" stroke="#20e3a2" stroke-width="2"/><path d="M12 9v12M3 13h18M12 9C9 3 5 6 8 9M12 9c3-6 7-3 4 0" stroke="#20e3a2" stroke-width="2" fill="none"/></svg>',
};

// A try is a ticket everywhere: fill is the body, ink the perforation and the star.
export const ticketSvg = (fill, ink, size = 40) => `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">`
  + `<path d="M7 10h26a3 3 0 0 1 3 3v4a3 3 0 0 0 0 6v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 0 0-6v-4a3 3 0 0 1 3-3z" fill="${fill}" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>`
  + `<path d="M14 13v14" stroke="${ink}" stroke-opacity=".6" stroke-width="1.6" stroke-dasharray="2.4 2.4" stroke-linecap="round"/>`
  + `<path d="m25 14.5 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="${ink}"/></svg>`;
ICON.clock = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>';

export const PIP = {
  1: [[.5, .5]],
  2: [[.27, .27], [.73, .73]],
  3: [[.27, .27], [.5, .5], [.73, .73]],
  4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
  5: [[.27, .27], [.73, .27], [.5, .5], [.27, .73], [.73, .73]],
  6: [[.27, .25], [.73, .25], [.27, .5], [.73, .5], [.27, .75], [.73, .75]],
};

const WCOL = ['#ff4fa3', '#ffc93c', '#7b3dff', '#20e3a2', '#3fa9ff', '#ff7a1a', '#b65cff', '#ffe58a'];
const polar = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
const wedge = (i, r) => {
  const a0 = (i * 45 - 90) * Math.PI / 180, a1 = a0 + Math.PI / 4;
  const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r);
  return `<path d="M0 0 L${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${WCOL[i]}"/>`;
};
const seam = i => {
  const [x, y] = polar((i * 45 - 90) * Math.PI / 180, 45);
  return `<path d="M0 0 L${x.toFixed(1)} ${y.toFixed(1)}" stroke="#ffe9b0" stroke-opacity=".85" stroke-width=".9"/>`;
};
const stud = i => {
  const [x, y] = polar(i * Math.PI / 8, 48.5);
  return `<circle class="bl${i % 2 ? ' b2' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8" fill="#fff6d0"/>`;
};

// Isometric ivory dice: three faces, the pips lie on them by an affine map of the unit square.
const K = .866;
const pips = (v, m) => `<g transform="${m}">${PIP[v].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="${v === 1 ? .13 : .09}" fill="${v === 1 ? '#e0193f' : '#2a1d55'}"/>`).join('')}</g>`;
function cube(o) {
  const r = o.r, [t, l, rt] = o.faces, k = K * r, h = r / 2;
  const face = (pts, fill, edge) => `<polygon points="${pts}" fill="${fill}" stroke="${edge}" stroke-width="2.4" stroke-linejoin="round"/>`;
  return `<g transform="translate(${o.cx} ${o.cy}) rotate(${o.rot})"><ellipse cx="0" cy="${(r * 1.15).toFixed(1)}" rx="${(r * 1.05).toFixed(1)}" ry="${(r * .3).toFixed(1)}" fill="url(#ads)"/>`
    + `<g class="dc ${o.cls}">${face(`${-k},${-h} 0,0 0,${r} ${-k},${h}`, 'url(#adl)', '#dccaa2')}${face(`0,0 ${k},${-h} ${k},${h} 0,${r}`, 'url(#adr)', '#c2ad86')}`
    + face(`0,${-r} ${k},${-h} 0,0 ${-k},${-h}`, 'url(#adt)', '#f6eedb')
    + pips(t, `matrix(${k} ${-h} ${k} ${h} ${-k} ${-h})`) + pips(l, `matrix(${k} ${h} 0 ${r} ${-k} ${-h})`) + pips(rt, `matrix(${k} ${-h} 0 ${r} 0 0)`)
    + `<path d="M${-k} ${-h} L0 ${-r} L${k} ${-h}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1" stroke-linecap="round"/></g></g>`;
}

const tile = (r, c) => {
  const x = 7 + c * 32, y = 7 + r * 32;
  return `<g class="tl" style="animation-delay:${((r + c) * .4).toFixed(1)}s"><rect x="${x}" y="${y + 2.5}" width="28" height="28" rx="8" fill="rgba(0,0,0,.3)"/>`
    + `<rect x="${x}" y="${y}" width="28" height="28" rx="8" fill="url(#amt)"/>`
    + `<rect x="${x + .5}" y="${y + .5}" width="27" height="27" rx="7.5" fill="none" stroke="rgba(255,255,255,.5)" stroke-width=".8"/></g>`;
};
const spark = (x, y, d) => `<g transform="translate(${x} ${y})"><path class="sp" style="animation-delay:${d}s" d="M0 -4.5 L1.1 -1.1 L4.5 0 L1.1 1.1 L0 4.5 L-1.1 1.1 L-4.5 0 L-1.1 -1.1Z" fill="#fff"/></g>`;

export const ART = {
  wheel: '<svg viewBox="-60 -60 120 120" aria-hidden="true"><defs>'
    + '<radialGradient id="awg"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset=".5" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity=".24"/></radialGradient>'
    + '<linearGradient id="awr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".4" stop-color="#f2b632"/><stop offset=".75" stop-color="#9a6205"/><stop offset="1" stop-color="#ffd76a"/></linearGradient>'
    + '<radialGradient id="awh" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff6c8"/><stop offset=".5" stop-color="#ffc93c"/><stop offset="1" stop-color="#a86a00"/></radialGradient></defs>'
    + `<g class="a-spin">${[...Array(8)].map((_, i) => wedge(i, 45)).join('')}${[...Array(8)].map((_, i) => seam(i)).join('')}`
    + '<circle r="45" fill="url(#awg)"/><circle r="48.5" fill="none" stroke="url(#awr)" stroke-width="7"/><circle r="45" fill="none" stroke="#3a1c00" stroke-opacity=".5" stroke-width=".8"/>'
    + `${[...Array(16)].map((_, i) => stud(i)).join('')}</g>`
    + '<path d="M-37 -17 A41 41 0 0 1 -12 -39" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/>'
    + '<circle r="10.5" fill="url(#awh)" stroke="#7a4b00"/><circle r="4.2" fill="#fff6d0" opacity=".85"/>'
    + '<path d="M0 -39 L-5.2 -48 A6 6 0 1 1 5.2 -48 Z" fill="url(#awr)" stroke="#7a4b00" stroke-width=".8"/><circle cy="-51" r="2.3" fill="#ff3d7f" stroke="#fff" stroke-width="1"/></svg>',
  dice: '<svg viewBox="0 0 120 100" aria-hidden="true"><defs>'
    + '<linearGradient id="adt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f1e6cf"/></linearGradient>'
    + '<linearGradient id="adl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecdfc4"/><stop offset="1" stop-color="#d6c39d"/></linearGradient>'
    + '<linearGradient id="adr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfbd98"/><stop offset="1" stop-color="#b39d74"/></linearGradient>'
    + '<radialGradient id="ads"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>'
    + `${cube({ cx: 88, cy: 40, r: 22, rot: 9, faces: [6, 5, 1], cls: 'd2' })}${cube({ cx: 40, cy: 58, r: 27, rot: -8, faces: [4, 2, 3], cls: 'd1' })}</svg>`,
  mines: `<svg viewBox="0 0 110 110" aria-hidden="true">${GDEF}<defs>`
    + '<linearGradient id="amt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity=".14"/></linearGradient>'
    + '<radialGradient id="amg"><stop offset="0" stop-color="#7ff3ff" stop-opacity=".95"/><stop offset=".45" stop-color="#3fa9ff" stop-opacity=".45"/><stop offset="1" stop-color="#3fa9ff" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="amo" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#14566b"/><stop offset="1" stop-color="#06202c"/></radialGradient></defs>'
    + [0, 1, 2].map(r => [0, 1, 2].map(c => (r === 1 && c === 1 ? '' : tile(r, c))).join('')).join('')
    + '<rect x="39" y="39" width="28" height="28" rx="8" fill="url(#amo)" stroke="rgba(127,243,255,.7)" stroke-width="1"/>'
    + '<circle class="gmg" cx="53" cy="53" r="30" fill="url(#amg)"/>'
    + '<g transform="translate(53 54) scale(.78) translate(-20 -21)"><g class="gmf">' + GEM + '</g></g>'
    + `${spark(26, 28, 0)}${spark(84, 24, 1.1)}${spark(86, 84, .6)}</svg>`,
};
