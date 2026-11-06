// Overlays: win modal (3D gift box), toast.
import { SFX, haptic } from './sfx.js';
import { burst, celebrate, flash, giftSVG, RM } from './fx.js';
import { ICON } from './art.js';
import { $, esc, setHtml, rar, center } from './ui.js';
import { T, TH } from './i18n.js';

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

// opts: res (the play), onDone (back to the lobby).
export function showWin({ res, onDone }) {
  const R = rar(res.rarity), ov = document.createElement('div');
  SFX.win();
  haptic.notify('success');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', T('Выигрыш'));
  ov.style.setProperty('--rc', R.c);
  const empty = !res.videos;
  const acts = `<button class="btn btn-primary" id="lb">${empty ? T('Понятно') : T('Отлично')}</button>`;
  setHtml(ov, `<div class="rays"></div><div class="pc"><div class="gift" id="gift">${giftSVG(res.rarity)}</div>`
    + `<div class="rt ${res.rarity === 2 ? 'ep' : ''}">${esc(empty ? T('Не повезло') : R.n)}</div><div class="pn">${esc(res.product_name)}</div>`
    + (empty ? '' : `<div class="pv">${TH('Цена в магазине {price}', { price: '<b id="pvv">$0.00</b>' })}</div>`)
    + `<div class="sent">${empty ? esc(T('В этот раз без видео — повезёт в следующий')) : ICON.check + esc(T('Видео уже в чате с ботом'))}</div><div class="acts">${acts}</div></div>`);
  layer().appendChild(ov);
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
  if (!RM) g.to(gift, { y: -5, duration: 1.2, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 1.9 });
  g.from(card.querySelectorAll('.rt,.pn,.pv,.sent,.btn'), { y: 12, opacity: 0, stagger: .05, delay: .3, duration: .35, ease: 'power2.out' });
  const o = { v: 0 };
  if (!empty) g.to(o, { v: res.price_cents / 100, duration: 1.2, delay: .45, ease: 'power2.out', onUpdate: () => { $('#pvv', ov).textContent = '$' + o.v.toFixed(2); } });
  if (res.rarity >= 2 && !empty) flash();
  if (!empty) celebrate(res.rarity);

  const close = then => {
    g.killTweensOf(gift);
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); then(); } });
  };
  const bind = (id, fn) => { const b = $(id, ov); if (b) b.onclick = () => close(fn); };
  bind('#lb', onDone);
  const first = $('.btn-primary', ov);
  if (first) first.focus({ preventScroll: true });
}

const money = cents => '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');

// The packs of tries to buy. opts.tries: the balance and packs; opts.onPick(count) resolves true
// once the bot has put the payment screen in the player's chat.
export function showBuy({ tries, onPick }) {
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', T('Купить попытки'));
  const packs = tries.packs.map(p => `<button class="btn btn-secondary" data-n="${p.count}">🎟 ×${p.count} · ⭐ ${p.stars} · ${money(p.cents)}</button>`).join('');
  setHtml(ov, `<div class="pc sheet"><div class="pn">${esc(T('Купить попытки'))}</div>`
    + `<p class="sub">${esc(T('Подходят для любой игры. Оплата — Stars или CryptoBot, счёт придёт в чат с ботом.'))}</p>`
    + `<div class="acts">${packs}<button class="btn btn-tertiary" id="bx">${esc(T('Закрыть'))}</button></div></div>`);
  layer().appendChild(ov);
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });
  const close = () => g.to(ov, { opacity: 0, duration: .2, onComplete: () => ov.remove() });
  $('#bx', ov).onclick = close;
  ov.querySelectorAll('[data-n]').forEach(b => {
    b.onclick = async () => {
      const all = ov.querySelectorAll('.btn');
      all.forEach(x => { x.disabled = true; });
      if (await onPick(+b.dataset.n)) close();
      else all.forEach(x => { x.disabled = false; });
    };
  });
}
