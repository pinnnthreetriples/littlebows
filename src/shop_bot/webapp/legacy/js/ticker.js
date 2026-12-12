// The line of the latest wins over the lobby: it scrolls past (css .tk), with reduced motion too
// (the system's "animations off", often on Windows PCs, and Telegram Desktop follows it): the
// owner wants the line to run for everyone, so css exempts it from the reduced-motion rule.
import { $, esc, setHtml } from './ui.js';
import { TH } from './i18n.js';

let shown = '';

const line = w => TH('{who} выиграл(а) {prize}', { who: esc(w.who), prize: `<b>${esc(w.product_name)}</b>` });

export function renderTicker(wins) {
  const box = $('#tkw'), tk = $('#tk'), key = JSON.stringify(wins || []);
  if (key === shown) return; // a refresh with the same wins keeps the line where it is
  shown = key;
  if (!wins || !wins.length) { box.hidden = true; return; }
  box.hidden = false;
  let list = [];
  while (list.length < 12) list = list.concat(wins);
  const html = list.map(line).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  setHtml(tk, html + '&nbsp;&nbsp;·&nbsp;&nbsp;' + html);
}
