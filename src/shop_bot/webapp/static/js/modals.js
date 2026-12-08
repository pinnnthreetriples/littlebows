// Overlays: win modal (3D gift box), toast.
import { SFX, haptic } from './sfx.js';
import { burst, celebrate, flash, giftSVG, RM, setCovered, stopCelebrate } from './fx.js';
import { ICON } from './art.js';
import { $, esc, setHtml, rar, center, DISC_C } from './ui.js';
import { T, TH } from './i18n.js';
import { counts, optionText, tipText } from './offer.js';

const g = window.gsap;
const layer = () => document.getElementById('layer');

let toastTimer = 0;
export function toast(msg) {
  let t = $('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  g.fromTo(t, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: .3, ease: 'power2.out' });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => g.to(t, { opacity: 0, duration: .3, onComplete: () => t.remove() }), 4000);
}

// The line under the prize: why a discount is worth more than one video, nothing won, a try on
// the balance (no videos are sent for it), or the videos that are already in the chat.
const sentLine = (res, empty, gotTry) => {
  if (res.discount) return esc(res.offer && res.offer.tip ? tipText(res.offer.tip) : T('Применится сама при оплате'));
  if (empty) return esc(T('В этот раз без видео — повезёт в следующий'));
  if (gotTry) return '🎟 ' + esc(T('Попыток на балансе: {n}', { n: res.tries }));
  return ICON.check + esc(T('Видео уже в чате с ботом'));
};

// A won discount (services/game_discount_offer.py): what it is for, and the way to spend it at
// once — the recommended count buys in one tap, the other counts are a tap away. When a bigger
// discount is already the player's, the prices are that one's and the window says so.
function discountParts(res) {
  const o = res.offer || {}, { main, rest } = counts(o), later = `<button class="btn btn-tertiary" id="lb">${esc(T('Позже'))}</button>`;
  const cond = o.percent > res.discount
    ? T('У тебя уже есть скидка {percent}% — она больше, цены ниже посчитаны с ней.', o)
    : T('Действует 24 часа на любое количество обычных видео');
  const buy = (url, text) => `<button class="btn btn-primary" id="lv" data-u="${esc(url)}">${esc(text)}</button>`;
  if (main) {
    const more = rest.length || o.videos_url ? `<button class="btn btn-secondary" id="lm">${esc(T('Другое количество'))}</button>` : '';
    return { cond, acts: buy(main.url, optionText(main)) + more + later };
  }
  if (o.videos_url) return { cond, acts: buy(o.videos_url, T('Купить видео −{p}%', { p: o.percent })) + later };
  return { cond, acts: `<button class="btn btn-primary" id="lb">${esc(T('Отлично'))}</button>` };
}

// opts: res (the play), onDone (back to the lobby); for a won discount onBuy(url) (a count was
// picked: the bot opens its payment) and onMore() (the other counts).
export function showWin({ res, onDone, onBuy, onMore }) {
  const R = rar(res.rarity), ov = document.createElement('div');
  SFX.win();
  haptic.notify('success');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', T('Выигрыш'));
  const gotTry = res.won_tries > 0, disc = res.discount > 0, empty = !res.videos && !gotTry && !disc;
  ov.style.setProperty('--rc', disc ? DISC_C : R.c);
  const deal = disc ? discountParts(res) : null;
  const acts = deal ? deal.acts : `<button class="btn btn-primary" id="lb">${empty ? T('Понятно') : T('Отлично')}</button>`;
  const title = disc ? T('Выигрыш') : empty ? T('Не повезло') : R.n;
  setHtml(ov, `<div class="rays"></div><div class="pc"><div class="gift${RM ? '' : ' gfl'}" id="gift">${giftSVG(res.rarity, disc ? DISC_C : '')}</div>`
    + `<div class="rt ${res.rarity === 2 && !disc ? 'ep' : ''}">${esc(title)}</div><div class="pn">${esc(res.product_name)}</div>`
    + (deal ? `<div class="pv">${esc(deal.cond)}</div>` : '')
    + (empty || gotTry || disc ? '' : `<div class="pv">${TH('Цена в магазине {price}', { price: '<b id="pvv">$0.00</b>' })}</div>`)
    + (gotTry ? `<div class="pv"><b>${esc(T('🎟 Попытки: +{n}', { n: res.won_tries }))}</b></div>` : '')
    + `<div class="sent">${sentLine(res, empty, gotTry)}</div><div class="acts">${acts}</div></div>`);
  layer().appendChild(ov);
  setCovered(true);
  const card = $('.pc', ov), lid = $('#glid', ov), gift = $('#gift', ov), rays = $('.rays', ov);
  rays.style.top = center(gift)[1] + 'px';

  g.from(ov, { opacity: 0, duration: .24 });
  g.from(card, { scale: .92, y: 24, opacity: 0, duration: .42, ease: 'back.out(1.5)' });
  g.from(gift, { y: -60, scale: .4, rotation: -14, duration: .9, delay: .12, ease: 'elastic.out(1,.5)' });
  g.timeline({ delay: .9 })
    .to(lid, {
      y: -16, x: -4, rotation: -9, transformOrigin: '20% 100%', duration: .35, ease: 'power3.out',
      onStart: () => { const [px, py] = center(gift); burst(px, py + 6, [R.c, '#fff', '#ffd76a'], 36 + res.rarity * 12, 5); SFX.coin(); },
    })
    .to(lid, { y: -6, x: 0, rotation: -3, duration: .9, ease: 'elastic.out(1,.4)' });
  g.from(card.querySelectorAll('.rt,.pn,.pv,.sent,.btn'), { y: 12, opacity: 0, stagger: .05, delay: .3, duration: .35, ease: 'power2.out' });
  const o = { v: 0 };
  if (res.videos) g.to(o, { v: res.price_cents / 100, duration: 1.2, delay: .45, ease: 'power2.out', onUpdate: () => { $('#pvv', ov).textContent = '$' + o.v.toFixed(2); } });
  if (res.rarity >= 2 && !empty) flash();
  if (!empty) celebrate(res.rarity);

  let closing = false; // a second tap during the fade-out must not close it twice
  const close = then => {
    if (closing) return;
    closing = true;
    g.killTweensOf(gift);
    stopCelebrate();
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); setCovered(false); then(); } });
  };
  const bind = (id, fn) => { const b = $(id, ov); if (b) b.onclick = () => close(fn); };
  bind('#lb', onDone);
  bind('#lm', () => { onDone(); onMore(); });
  const buy = $('#lv', ov);
  if (buy) buy.onclick = () => close(() => { onDone(); onBuy(buy.dataset.u); });
  const first = $('.btn-primary', ov);
  if (first) first.focus({ preventScroll: true });
}

const money = cents => '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');

// The packs of tries to buy, then the way to pay for the picked pack. opts.tries: the balance,
// the packs and the payment methods that are on; opts.onPay(count, method) resolves true once the
// payment has been started, and the sheet closes. opts.count: a pack already picked (the offer's).
export function showBuy({ tries, onPay, count }) {
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', T('Купить попытки'));
  // With every method off the server says so on the first tap, in the player's language.
  const methods = tries.methods && tries.methods.length ? tries.methods : ['stars'];
  const sheet = (sub, buttons, last) => setHtml(ov, `<div class="pc sheet"><div class="pn">${esc(T('Купить попытки'))}</div>`
    + `<p class="sub">${esc(sub)}</p><div class="acts">${buttons}<button class="btn btn-tertiary" id="bx">${esc(last)}</button></div></div>`);
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); setCovered(false); } });
  };
  const lock = busy => ov.querySelectorAll('.btn').forEach(x => { x.disabled = busy; });

  const label = (m, p) => (m === 'stars' ? `⭐ ${T('Звёзды')} · ${p.stars} ⭐` : `💲 CryptoBot · ${money(p.cents)}`);
  const methodsStep = pack => {
    sheet(T('Выберите способ оплаты'), methods.map(m => `<button class="btn btn-secondary" data-m="${m}">${esc(label(m, pack))}</button>`).join(''), T('Назад'));
    $('#bx', ov).onclick = packsStep;
    ov.querySelectorAll('[data-m]').forEach(b => {
      b.onclick = async () => {
        lock(true);
        if (await onPay(pack.count, b.dataset.m)) close();
        else lock(false);
      };
    });
  };
  const packsStep = () => {
    sheet(T('Подходят для любой игры.'), tries.packs.map(p => `<button class="btn btn-secondary" data-n="${p.count}">🎟 ×${p.count} · ⭐ ${p.stars} · ${money(p.cents)}</button>`).join(''), T('Закрыть'));
    $('#bx', ov).onclick = close;
    ov.querySelectorAll('[data-n]').forEach(b => { b.onclick = () => methodsStep(tries.packs.find(p => p.count === +b.dataset.n)); });
  };
  const picked = tries.packs.find(p => p.count === count);
  if (picked) methodsStep(picked); else packsStep();
  layer().appendChild(ov);
  setCovered(true);
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });
}
