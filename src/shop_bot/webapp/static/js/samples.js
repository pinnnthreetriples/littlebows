// «Пробники»: a column of preview videos (GET /api/samples). A tile is the cover, a round play button
// and the title; a tap opens the bottom card, where the video plays (loaded only then, unloaded when
// the card closes) with «Купить видео», which opens the regular videos in the bot. The owner's
// editing (✏️) is in samples-edit.js, served to admins only and passed in as `owner`.
import * as api from './api.js';
import { setCovered } from './fx.js';
import { ICON } from './art.js';
import { SFX, haptic } from './sfx.js';
import { $, esc, setHtml } from './ui.js';
import { T } from './i18n.js';
import { toast } from './modals.js';

const g = window.gsap;
const tg = window.Telegram && window.Telegram.WebApp;
const STALE = 3600 * 1000; // the files' signed addresses live 3 hours: an older list is asked again
export const PLAY = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
let list = null, buyUrl = '', loadedAt = 0;

const head = () => `<h2 class="h1">${esc(T('Пробники'))}</h2><p class="sub">${esc(T('Нажми на видео, чтобы посмотреть.'))}</p>`;
const skeleton = () => `<div class="sk" role="status" aria-busy="true" aria-label="${esc(T('Загрузка'))}">`
  + '<div class="sk-b sk-h1"></div><div class="sk-b sk-sub"></div>'
  + '<div class="smp-list"><div class="sk-b sk-smp"></div><div class="sk-b sk-smp"></div><div class="sk-b sk-smp"></div></div></div>';

// One tile; `extra` is the owner's tools and mark (samples-edit.js) in edit mode.
export const tile = (s, extra = '') => `<div class="smp${s.visible === false ? ' off' : ''}" data-id="${s.id}">`
  + `<button class="smp-t" aria-label="${esc(s.title)}">`
  + (s.cover ? `<img class="smp-cv" src="${esc(s.cover)}" alt="" loading="lazy" decoding="async">` : '')
  + `<span class="smp-pl">${PLAY}</span><span class="smp-nm">${esc(s.title)}</span></button>${extra}</div>`;

async function fetchList(force) {
  if (!force && list && Date.now() - loadedAt < STALE) return;
  const body = await api.samples();
  setList(body);
}

// The list as the server sent it (an owner's change answers with it too).
export function setList(body) {
  list = body.samples || [];
  if (body.buy_url !== undefined) buyUrl = body.buy_url;
  loadedAt = Date.now();
}

// opts: owner (the editor module while ✏️ is on, else null), alive() (false once the page left),
// openId (a sample whose editor opens at once: the bot's «Открыть в редакторе»).
export async function mount(el, opts) {
  setHtml(el, skeleton());
  try { await fetchList(!!opts.owner); } catch (e) {
    if (!opts.alive()) return;
    setHtml(el, `<div class="retry"><div class="h1">${esc(T('Нет связи'))}</div>`
      + `<button class="btn btn-primary" id="rt">${esc(T('Повторить'))}</button></div>`);
    $('#rt', el).onclick = () => mount(el, opts);
    return;
  }
  if (opts.alive()) draw(el, opts);
}

function draw(el, opts) {
  const { owner } = opts;
  const shown = owner ? list : list.filter(s => s.visible !== false);
  const tiles = shown.map((s, i) => tile(s, owner ? owner.extra(s, i, shown.length) : '')).join('');
  setHtml(el, head() + (owner ? owner.addButton() : '')
    + (shown.length ? `<div class="smp-list">${tiles}</div>` : `<p class="hint smp-none">${esc(T('Пробники скоро появятся'))}</p>`));
  const redraw = body => { setList(body); if (opts.alive()) draw(el, { ...opts, openId: 0 }); };
  el.querySelectorAll('.smp-cv').forEach(i => { i.onerror = () => i.remove(); }); // a lost cover: no broken-image icon
  if (owner) owner.bind(el, shown, redraw);
  el.querySelectorAll('.smp-t').forEach(b => {
    b.onclick = () => {
      const s = shown.find(x => x.id === +b.closest('.smp').dataset.id);
      if (owner) owner.open(s, redraw); else preview(s);
    };
  });
  const asked = opts.openId && owner && shown.find(s => s.id === opts.openId);
  if (asked) owner.open(asked, redraw);
}

// «Купить видео»: the bot opens the regular videos (/start videos); the Mini App closes.
function buy() {
  if (!tg || !tg.initData || !buyUrl) { toast(T('Что-то пошло не так. Попробуйте ещё раз')); return; }
  try { tg.openTelegramLink(buyUrl); } catch (e) { /* older client */ }
  setTimeout(() => { try { tg.close(); } catch (e) { /* not in Telegram */ } }, 300);
}

function preview(s) {
  if (Date.now() - loadedAt > STALE) { fetchList(true).then(() => preview(list.find(x => x.id === s.id) || s)).catch(() => toast(T('Нет связи'))); return; }
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', s.title);
  setHtml(ov, '<div class="pc sheet smp-pv"><div class="smp-vd"><video playsinline controls preload="none"'
    + (s.cover ? ` poster="${esc(s.cover)}"` : '') + '></video></div>'
    + `<div class="pn">${esc(s.title)}</div>` + (s.description ? `<p class="sub">${esc(s.description)}</p>` : '')
    + `<div class="note">${ICON.check}<div>${esc(T('Видео приходит в чат сразу после оплаты'))}</div></div>`
    + `<div class="acts"><button class="btn btn-primary" id="smp-b">${esc(T('Купить видео'))}</button>`
    + `<button class="btn btn-tertiary" id="smp-x">${esc(T('Закрыть'))}</button></div></div>`);
  document.getElementById('layer').appendChild(ov);
  setCovered(true);
  haptic.impact('light');
  const video = $('video', ov);
  video.src = s.video; // only now: nothing is downloaded before the card opens
  video.play().catch(() => { /* no autoplay here: the player's own button starts it */ });
  let closing = false;
  const close = then => {
    if (closing) return;
    closing = true;
    video.pause();
    video.removeAttribute('src');
    video.load(); // drops what was downloaded
    document.removeEventListener('keydown', onKey);
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); setCovered(false); if (then) then(); } });
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.onclick = e => { if (e.target === ov) close(); };
  $('#smp-x', ov).onclick = () => close();
  $('#smp-b', ov).onclick = () => { SFX.coin(); close(buy); };
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });
}
