// The player's own discount while it lasts, on its screen and on the lobby's badge: the newbie's
// offer (services/newbie_offer.py), shown right after the scenario's video, or a discount won in a
// game (`won`, services/game_discount_offer.py) with a button per count to buy. The time left
// counts down from the seconds the server gave: the screen ticks once a second only while it is
// open, the badge shows minutes and is updated by the lobby's clock.
import { SFX, haptic } from './sfx.js';
import { RM, setCovered } from './fx.js';
import { ticketSvg } from './art.js';
import { $, esc, setHtml } from './ui.js';
import { T, TH } from './i18n.js';

const g = window.gsap;
const tg = window.Telegram && window.Telegram.WebApp;
const TICKET = ticketSvg('currentColor', '#fff', 36);
let offer = null, ends = 0;

export function setOffer(o) {
  offer = o || null;
  ends = offer ? Date.now() + offer.left * 1000 : 0;
}
export const offerLeft = () => (offer ? Math.max(0, Math.ceil((ends - Date.now()) / 1000)) : 0);

const two = n => String(n).padStart(2, '0');
const hms = s => `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
const hm = s => { const m = Math.ceil(s / 60); return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };

// The lobby's badge, '' when there is nothing to offer.
export const badge = () => (offerLeft() > 0
  ? `<button class="ofb" id="ofb"><i>−${offer.percent}%</i><span>${TH('на видео · осталось {time}', { time: `<b class="ofc">${hm(offerLeft())}</b>` })}</span></button>`
  : '');

export function tickBadge() {
  const el = $('.ofc');
  if (!el) return;
  const s = offerLeft();
  if (!s) { $('#ofb')?.remove(); return; }
  const text = hm(s);
  if (el.textContent !== text) el.textContent = text;
}

// A buy button: the bot opens on what the link says (/start videos: the regular videos,
// videos_<count>: the payment of that count), where the discount is applied; the Mini App closes
// so the chat is in front.
export function openBot(url) {
  if (!tg || !tg.initData) return;
  try { if (url) tg.openTelegramLink(url); } catch (e) { /* older client */ }
  setTimeout(() => { try { tg.close(); } catch (e) { /* not in Telegram */ } }, 300);
}

// A count of a won discount: the recommended one says what is saved.
export const optionText = o => (o.hot ? T('🔥 {count} видео — {price} вместо {was}', o) : T('{count} видео — {price}', o));
// Why to take more than one video: the discount is spent by one purchase.
export const tipText = tip => T('💡 Скидка одна на всю покупку. На 1 видео она сэкономит {one}, на {count} видео — уже {many}. Бери от {count}!', tip);
// The count the screen pushes, and the other ones.
export function counts(o) {
  const all = (o && o.options) || [], main = all.find(x => x.hot) || all[0] || null;
  return { main, rest: all.filter(x => x !== main) };
}

const deal = (o, cond) => `<div class="of-deal"><div class="of-pct">−${o.percent}%</div><div class="of-what">${esc(T('на обычные видео'))}</div>`
  + `<div class="of-cond">${esc(cond)}</div>`
  + `<div class="of-tm"><span>${esc(T('Осталось'))}</span><b id="oft" role="timer">${hms(offerLeft())}</b></div></div>`;
const later = () => `<button class="btn btn-tertiary" id="ofl">${esc(T('Позже'))}</button>`;
const link = (cls, url, text) => `<button class="btn ${cls}" data-u="${esc(url)}">${esc(text)}</button>`;

const newbie = o => `<div class="pc offer"><div class="of-tag">${esc(T('Подарок новичку'))}</div>`
  + `<div class="pn">${esc(T('Видео твоё!'))}</div><p class="sub">${esc(T('А ещё — личная скидка на сутки'))}</p>`
  + deal(o, T('Первая покупка, любое количество'))
  + (o.pack ? `<button class="of-pack" id="ofp">${TICKET}<span class="of-pt"><b>${esc(T('{n} попыток', { n: o.pack.count }))}</b>`
    + `<small>${esc(T('По обычной цене'))}</small></span><span class="of-pr">⭐ ${o.pack.stars}</span></button>` : '')
  + `<div class="acts">${link('btn-primary', o.videos_url, T('Купить видео −{p}%', { p: o.percent }))}${later()}</div></div>`;

// A won discount: the recommended count is the main button, the other counts stand two in a row.
// Without counts (Discord has no bot to open) the screen only tells about the discount.
function won(o) {
  const { main, rest } = counts(o);
  const buttons = main
    ? link('btn-primary', main.url, optionText(main))
      + (rest.length ? `<div class="of-opts">${rest.map(x => link('btn-secondary', x.url, optionText(x))).join('')}</div>` : '')
      + (o.videos_url ? link('btn-tertiary', o.videos_url, T('Своё количество')) : '') + later()
    : `<button class="btn btn-primary" id="ofl">${esc(T('Понятно'))}</button>`;
  return `<div class="pc offer"><div class="of-tag">${esc(T('Твой выигрыш'))}</div>`
    + `<div class="pn">${esc(T('Скидка {percent}%', o))}</div><p class="sub">${esc(T('Применится сама при оплате'))}</p>`
    + deal(o, T('Одна покупка, любое количество'))
    + (o.tip ? `<p class="of-tip">${esc(tipText(o.tip))}</p>` : '')
    + `<div class="acts">${buttons}</div></div>`;
}

// opts.onPack(count): the pack's card was tapped (the page opens its payment).
export function showOffer({ onPack }) {
  if (!offerLeft() || $('.pc.offer')) return;
  const o = offer, ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', T('Личная скидка'));
  setHtml(ov, o.won ? won(o) : newbie(o));
  document.getElementById('layer').appendChild(ov);
  setCovered(true);
  SFX.coin();
  haptic.notify('success');

  let closing = false;
  const close = then => {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); setCovered(false); if (then) then(); } });
  };
  const timer = setInterval(() => {
    if (document.hidden) return;
    const s = offerLeft();
    $('#oft', ov).textContent = hms(s);
    if (!s) close();
  }, 1000);
  ov.querySelectorAll('[data-u]').forEach(b => { b.onclick = () => close(() => openBot(b.dataset.u)); });
  $('#ofl', ov).onclick = () => close();
  if (!o.won && o.pack) $('#ofp', ov).onclick = () => close(() => onPack(o.pack.count));

  g.from(ov, { opacity: 0, duration: .24 });
  g.from($('.pc', ov), { scale: .92, y: 24, opacity: 0, duration: .42, ease: 'back.out(1.5)' });
  if (!RM) g.from($('.of-pct', ov), { scale: .5, opacity: 0, duration: .55, delay: .3, ease: 'back.out(2.2)' });
  $('.btn-primary', ov).focus({ preventScroll: true });
}
