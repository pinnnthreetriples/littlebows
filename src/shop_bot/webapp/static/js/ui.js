// Shared constants and tiny helpers (no side effects).
export const $ = (s, root = document) => root.querySelector(s);
// Replaces children with parsed markup. Callers pass only static markup or values run through esc().
export const setHtml = (el, markup) => el.replaceChildren(document.createRange().createContextualFragment(markup));
export const wait = ms => new Promise(r => setTimeout(r, ms));

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export const money = cents => {
  const c = Math.round(cents);
  return c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`;
};
export const money2 = cents => `$${(cents / 100).toFixed(2)}`;

// rarity 0..3: common / rare / epic / legendary
export const RAR = [
  { n: 'Обычный', s: 'Обычный', c: '#8fa3c7' },
  { n: 'Редкий', s: 'Редкий', c: '#3fa9ff' },
  { n: 'Эпический', s: 'Эпик', c: '#b65cff' },
  { n: 'Легендарный', s: 'Легенда', c: '#ffc93c' },
];
export const rar = r => RAR[Math.max(0, Math.min(3, r | 0))];

export const TIER_BG = [
  'linear-gradient(180deg,#ffd2a8,#c97a3a)',
  'linear-gradient(180deg,#ffffff,#a9b6cf)',
  'linear-gradient(180deg,#ffe58a,#ffb21f)',
];
export const tierBg = t => TIER_BG[Math.max(0, Math.min(2, (t.level || 1) - 1))];

export const tagHtml = t =>
  `<span class="tag"><i style="background:${tierBg(t)}"></i><span class="tn">${esc(t.title)} · </span>${money(t.price_cents)}</span>`;

export const VERB = { wheel: 'Крутить', dice: 'Бросить', mines: 'Играть' };
export const HINT = {
  wheel: 'Колесо остановится на вашем призе',
  dice: 'Сумма очков определяет редкость приза',
  mines: 'Нажмите «Играть», затем откройте 3 клетки',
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
