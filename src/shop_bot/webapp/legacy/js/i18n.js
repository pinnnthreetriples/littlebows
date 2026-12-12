// The page's texts. The server sends them in the player's language (GET /api/state, key `ui`),
// keyed by the Russian text; a text it does not know, or no server at all (mock mode), reads in
// Russian. The last answer is kept, so the first screen of the next visit speaks the language too.
const KEEP = 'lb_ui';
let UI = {};

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

try {
  const kept = JSON.parse(localStorage.getItem(KEEP) || 'null');
  if (kept && kept.ui) { UI = kept.ui; document.documentElement.lang = kept.lang || 'ru'; }
} catch (e) { /* private mode: Russian until the server answers */ }

export function setUi(ui, lang) {
  if (!ui) return;
  UI = ui;
  document.documentElement.lang = lang || 'ru';
  try { localStorage.setItem(KEEP, JSON.stringify({ ui, lang })); } catch (e) { /* private mode */ }
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (m, k) => (values && k in values ? values[k] : m));
// Plain text, for textContent and attributes.
export const T = (ru, values) => fill(UI[ru] || ru, values);
// Markup: the text is escaped, the values are markup the caller has made safe.
export const TH = (ru, values) => fill(esc(UI[ru] || ru), values);
