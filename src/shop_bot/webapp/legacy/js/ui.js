// Shared constants and tiny helpers (no side effects).
import { T, esc } from './i18n.js';

export { esc };
export const $ = (s, root = document) => root.querySelector(s);
// Replaces children with parsed markup. Callers pass only static markup or values run through esc().
export const setHtml = (el, markup) => el.replaceChildren(document.createRange().createContextualFragment(markup));
export const wait = ms => new Promise(r => setTimeout(r, ms));
// Seconds as «9 ч 54 мин» («54 мин» in the last hour), rounded up to the minute: the time to the
// next free try. Plain text: callers put it into markup through esc().
export const until = sec => {
  const m = Math.ceil(Math.max(0, sec) / 60);
  const h = Math.floor(m / 60);
  return h ? T('{h} ч {m} мин', { h, m: m % 60 }) : T('{m} мин', { m });
};

// rarity 0..3: common / rare / epic / legendary
export const RAR = [
  { get n() { return T('Обычный'); }, c: '#8fa3c7' },
  { get n() { return T('Редкий'); }, c: '#3fa9ff' },
  { get n() { return T('Эпический'); }, c: '#b65cff' },
  { get n() { return T('Легендарный'); }, c: '#ffc93c' },
];
export const rar = r => RAR[Math.max(0, Math.min(3, r | 0))];
// A discount prize has its own colour: it is not a rarity of videos.
export const DISC_C = '#ff5c8a';

export const TIER_BG = [
  'linear-gradient(180deg,#ffd2a8,#c97a3a)',
  'linear-gradient(180deg,#ffffff,#a9b6cf)',
  'linear-gradient(180deg,#ffe58a,#ffb21f)',
];
export const tierBg = t => TIER_BG[Math.max(0, Math.min(2, (t.level || 1) - 1))];

export const HINT = {
  get wheel() { return T('Колесо остановится на вашем призе'); },
  get dice() { return T('Сумма очков определяет редкость приза'); },
  get mines() { return T('Нажмите «Играть», затем откройте 3 клетки'); },
};

export function shade(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = a < 0 ? 0 : 255, p = Math.abs(a);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

export const center = el => {
  const a = el.getBoundingClientRect();
  return [a.left + a.width / 2, a.top + a.height / 2];
};

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));
