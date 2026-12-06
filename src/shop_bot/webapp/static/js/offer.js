// The newbie's offer (services/newbie_offer.py) while the personal discount lasts: its screen right
// after the scenario's video and from the lobby's badge. The time left counts down from the
// seconds the server gave: the screen ticks once a second only while it is open, the badge shows
// minutes and is updated by the lobby's clock.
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

// «Купить видео −50%»: the bot opens the regular videos (/start videos), where the discount is
// applied; the Mini App closes so the chat is in front.
function toVideos() {
  if (!tg || !tg.initData) return;
  try { if (offer.videos_url) tg.openTelegramLink(offer.videos_url); } catch (e) { /* older client */ }
  setTimeout(() => { try { tg.close(); } catch (e) { /* not in Telegram */ } }, 300);
}

const markup = o => `<div class="pc offer"><div class="of-tag">${esc(T('Подарок новичку'))}</div>`
  + `<div class="pn">${esc(T('Видео твоё!'))}</div><p class="sub">${esc(T('А ещё — личная скидка на сутки'))}</p>`
  + `<div class="of-deal"><div class="of-pct">−${o.percent}%</div><div class="of-what">${esc(T('на обычные видео'))}</div>`
  + `<div class="of-cond">${esc(T('Первая покупка, любое количество'))}</div>`
  + `<div class="of-tm"><span>${esc(T('Осталось'))}</span><b id="oft" role="timer">${hms(offerLeft())}</b></div></div>`
  + (o.pack ? `<button class="of-pack" id="ofp">${TICKET}<span class="of-pt"><b>${esc(T('{n} попыток', { n: o.pack.count }))}</b>`
    + `<small>${esc(T('По обычной цене'))}</small></span><span class="of-pr">⭐ ${o.pack.stars}</span></button>` : '')
  + `<div class="acts"><button class="btn btn-primary" id="ofv">${esc(T('Купить видео −{p}%', { p: o.percent }))}</button>`
  + `<button class="btn btn-tertiary" id="ofl">${esc(T('Позже'))}</button></div></div>`;

// opts.onPack(count): the pack's card was tapped (the page opens its payment).
export function showOffer({ onPack }) {
  if (!offerLeft() || $('.pc.offer')) return;
  const o = offer, ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', T('Личная скидка'));
  setHtml(ov, markup(o));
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
  $('#ofv', ov).onclick = () => close(toVideos);
  $('#ofl', ov).onclick = () => close();
  if (o.pack) $('#ofp', ov).onclick = () => close(() => onPack(o.pack.count));

  g.from(ov, { opacity: 0, duration: .24 });
  g.from($('.pc', ov), { scale: .92, y: 24, opacity: 0, duration: .42, ease: 'back.out(1.5)' });
  if (!RM) g.from($('.of-pct', ov), { scale: .5, opacity: 0, duration: .55, delay: .3, ease: 'back.out(2.2)' });
  $('#ofv', ov).focus({ preventScroll: true });
}
