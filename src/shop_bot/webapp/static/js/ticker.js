// The line of the latest wins over the lobby. Normally it scrolls past (css .tk). With reduced motion
// (the system's "animations off", often on Windows PCs, and Telegram Desktop follows it) nothing may
// move: the wins are shown one at a time, each fading in, the next every TICK_MS, not while the page
// is hidden or covered by a window.
import { RM, isCovered } from './fx.js';
import { $, esc, setHtml } from './ui.js';
import { TH } from './i18n.js';

const TICK_MS = 4000;
let timer = 0, shown = '';

const line = w => TH('{who} выиграл(а) {prize}', { who: esc(w.who), prize: `<b>${esc(w.product_name)}</b>` });

function oneByOne(tk, wins) {
  let i = 0;
  const next = () => {
    tk.classList.remove('in');
    setHtml(tk, line(wins[i++ % wins.length]));
    requestAnimationFrame(() => requestAnimationFrame(() => tk.classList.add('in')));
  };
  tk.classList.add('one');
  next();
  if (wins.length > 1) timer = setInterval(() => { if (!document.hidden && !isCovered()) next(); }, TICK_MS);
}

export function renderTicker(wins) {
  const box = $('#tkw'), tk = $('#tk'), key = JSON.stringify(wins || []);
  if (key === shown) return; // a refresh with the same wins keeps the line where it is
  shown = key;
  clearInterval(timer);
  if (!wins || !wins.length) { box.hidden = true; return; }
  box.hidden = false;
  if (RM) { oneByOne(tk, wins); return; }
  let list = [];
  while (list.length < 12) list = list.concat(wins);
  const html = list.map(line).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  setHtml(tk, html + '&nbsp;&nbsp;·&nbsp;&nbsp;' + html);
}
