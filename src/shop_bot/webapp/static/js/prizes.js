// A prize as a block of the strip above the game: the picture says what it gives (a try, a stack of
// videos, nothing), the colour is the rarity. The chance is not shown. Plain markup: the name is
// run through esc(), the rest are numbers and our own colours.
import { esc, rar, DISC_C } from './ui.js';
import { ticketSvg } from './art.js';

const TRY_C = '#20e3a2';
const EMPTY_C = '#7d77a8';

const rgb = hex => { const n = parseInt(hex.slice(1), 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; };

const CARD = '<rect x="11" y="5" width="18" height="28" rx="5" fill="var(--c)" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>';
const back = deg => `<g transform="rotate(${deg} 20 34)" opacity=".55">${CARD}</g>`;
const FRONT = CARD
  + '<path d="M13.5 9.5A3 3 0 0 1 16.5 6.5H23" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>'
  + '<path d="M17.5 14 25 19l-7.5 5z" fill="#fff"/>';

// 1 video is one card, 2-4 are two, 5 and more are a fan of three
const videos = n => `<svg viewBox="0 0 40 40" aria-hidden="true">${n >= 5 ? back(-18) + back(18) : n >= 2 ? back(-13) : ''}${FRONT}</svg>`;

const TICKET = ticketSvg('var(--c)', '#fff');

const EMPTY = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="12" fill="none" stroke="var(--c)"'
  + ' stroke-width="2.4" stroke-dasharray="4 4.6" stroke-linecap="round"/>'
  + '<path d="m12.5 27.5 15-15" stroke="var(--c)" stroke-width="2.4" stroke-linecap="round"/></svg>';

// A discount: a price tag with a percent sign
const DISC = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M7 9.5A3.5 3.5 0 0 1 10.5 6h9.6a3.5 3.5 0 0 1 2.5 1l10.9 10.9a3.5 3.5 0 0 1 0 5L23.9 32.5a3.5 3.5 0 0 1-5 0L8 21.6a3.5 3.5 0 0 1-1-2.5z"'
  + ' fill="var(--c)" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/><circle cx="12.5" cy="11.5" r="2" fill="#fff" fill-opacity=".85"/>'
  + '<g stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="m17 25.5 8-9"/><circle cx="16.8" cy="17.6" r="1.9"/><circle cx="25.2" cy="24.4" r="1.9"/></g></svg>';

// i: the place in the strip, it staggers the shine and the float so the blocks do not move in step
export function prizeBlock(p, i = 0) {
  const kind = p.discount ? 'disc' : p.tries ? 'try' : p.videos ? 'vid' : 'empty';
  const c = kind === 'disc' ? DISC_C : kind === 'try' ? TRY_C : kind === 'empty' ? EMPTY_C : rar(p.rarity).c;
  const cls = `pz ${kind}` + (kind === 'vid' ? ` r${Math.max(0, Math.min(3, p.rarity | 0))}` : '');
  const icon = kind === 'disc' ? DISC : kind === 'try' ? TICKET : kind === 'empty' ? EMPTY : videos(p.videos);
  const count = kind === 'vid' && p.videos > 1 ? `<s>×${p.videos}</s>` : '';
  return `<div class="${cls}" style="--c:${c};--cr:${rgb(c)};--d:${((i * 0.37) % 2).toFixed(2)}s" title="${esc(p.name)}">`
    + `<div class="ic">${icon}${count}</div><span class="nm">${esc(p.name)}</span></div>`;
}
