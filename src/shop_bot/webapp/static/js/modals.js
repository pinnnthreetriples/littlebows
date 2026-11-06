// Overlays: win modal (3D gift box), payment bottom sheet, toast.
import * as api from './api.js';
import { SFX, haptic } from './sfx.js';
import { burst, celebrate, flash, giftSVG, RM } from './fx.js';
import { ICON } from './art.js';
import { $, wait, esc, setHtml, money2, rar, tagHtml, center } from './ui.js';

const g = window.gsap;
const tg = window.Telegram && window.Telegram.WebApp;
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

// opts: res, tier, next (next tier or null), onUp, onAgain, onLobby. Without tier = recovered result.
export function showWin({ res, tier, next, onUp, onAgain, onLobby }) {
  const R = rar(res.rarity), ov = document.createElement('div');
  SFX.win();
  haptic.notify('success');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'Выигрыш');
  ov.style.setProperty('--rc', R.c);
  let acts;
  if (!tier) {
    acts = '<button class="btn btn-primary" id="lb">Отлично</button>';
  } else {
    const again = `<button class="btn ${next ? 'btn-secondary' : 'btn-primary'} split" id="ag"><span>Ещё раз</span>${tagHtml(tier)}</button>`;
    acts = (next ? `<button class="btn btn-primary split" id="up"><span>Повысить ставку</span>${tagHtml(next)}</button>` : '')
      + again + '<button class="btn btn-tertiary" id="lb">Вернуться в лобби</button>';
  }
  setHtml(ov, `<div class="rays"></div><div class="pc"><div class="gift" id="gift">${giftSVG(res.rarity)}</div>`
    + `<div class="rt ${res.rarity === 2 ? 'ep' : ''}">${R.n.toUpperCase()}</div><div class="pn">${esc(res.product_name)}</div>`
    + '<div class="pv">Цена в магазине <b id="pvv">$0.00</b></div>'
    + `<div class="sent">${ICON.check}Товар уже в чате с ботом</div><div class="acts">${acts}</div></div>`);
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
  g.to(o, { v: res.price_cents / 100, duration: 1.2, delay: .45, ease: 'power2.out', onUpdate: () => { $('#pvv', ov).textContent = '$' + o.v.toFixed(2); } });
  if (res.rarity >= 2) flash();
  celebrate(res.rarity);

  const close = then => {
    g.killTweensOf(gift);
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); then(); } });
  };
  const bind = (id, fn) => { const b = $(id, ov); if (b) b.onclick = () => close(fn); };
  bind('#up', onUp);
  bind('#ag', onAgain);
  bind('#lb', onLobby);
  const first = $('.btn-primary', ov);
  if (first) first.focus({ preventScroll: true });
}

function openPayLink(url) {
  if (api.isMock || !url) return;
  try {
    if (/^https:\/\/t\.me\//i.test(url)) tg.openTelegramLink(url);
    else tg.openLink(url);
  } catch (e) { window.open(url, '_blank'); }
}

const WAIT_HTML = '<div class="spin"></div><div>Ждём оплату…<small>Окно оплаты открыто в Telegram</small></div>';
const PAID_HTML = `${ICON.checkW}<div>Оплачено<small>Баланс пополнен</small></div>`;

// opts: needCents, stakeCents, starUsdCents, onBalance(cents), onPaid(), onClose()
export function openPaySheet({ needCents, stakeCents, starUsdCents, onBalance, onPaid, onClose }) {
  const stars = Math.ceil(needCents / (starUsdCents || 1.3));
  const d = document.createElement('div');
  setHtml(d, '<div class="dim"></div><div class="sh" role="dialog" aria-label="Пополнение баланса"><div class="grab"></div>'
    + `<div><div class="sht">Не хватает <span>${money2(needCents)}</span></div><div class="shs">Пополните баланс — игра продолжится сама</div></div>`
    + `<button class="btn btn-pay stars" data-m="stars">${ICON.star}<div>Оплатить звёздами<small>${stars} звёзд · зачисление сразу</small></div></button>`
    + `<button class="btn btn-pay crypto" data-m="cryptobot">${ICON.crypto}<div>Оплатить криптой<small>CryptoBot · USDT, TON, BTC</small></div></button>`
    + '<button class="btn btn-tertiary" id="cx">Отмена</button></div>');
  layer().appendChild(d);
  const sh = $('.sh', d), dm = $('.dim', d), pays = [...d.querySelectorAll('.btn-pay')];
  g.from(dm, { opacity: 0, duration: .24 });
  g.from(sh, { yPercent: 100, duration: .5, ease: 'power3.out' });
  g.from(pays, { y: 24, opacity: 0, stagger: .07, delay: .18, duration: .35 });
  SFX.whoosh();
  haptic.impact('rigid');

  let closed = false, working = null, timer = 0;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    g.to(sh, { yPercent: 100, duration: .28 });
    g.to(dm, { opacity: 0, duration: .28, onComplete: () => d.remove() });
  };
  const cancel = () => { close(); onClose(); };
  $('#cx', d).onclick = cancel;
  dm.onclick = cancel;

  function poll(btn, deadline) {
    timer = setTimeout(async () => {
      if (closed) return;
      try {
        const st = await api.getState();
        if (closed) return;
        if (st.wallet_cents >= stakeCents) return paid(btn, st.wallet_cents);
      } catch (e) { /* keep waiting */ }
      if (Date.now() < deadline) poll(btn, deadline);
      else { toast('Оплата не найдена. Попробуйте ещё раз'); reset(); }
    }, 3000);
  }
  async function paid(btn, balance) {
    setHtml(btn, PAID_HTML);
    g.fromTo(btn, { scale: 1.04 }, { scale: 1, duration: .5, ease: 'back.out(3)' });
    SFX.coin();
    haptic.notify('success');
    onBalance(balance);
    await wait(800);
    close();
    await wait(360);
    onPaid();
  }
  function reset() {
    working = null;
    pays.forEach(b => { b.disabled = false; b.replaceChildren(...b._orig.map(n => n.cloneNode(true))); });
  }
  pays.forEach(b => {
    b._orig = [...b.childNodes];
    b.onclick = async () => {
      if (working) return;
      working = b;
      pays.forEach(x => { if (x !== b) x.disabled = true; });
      setHtml(b, WAIT_HTML);
      try {
        const { pay_url } = await api.topup(b.dataset.m, needCents);
        openPayLink(pay_url);
        poll(b, Date.now() + 10 * 60 * 1000);
      } catch (e) {
        haptic.notify('error');
        toast(e instanceof api.ApiError && e.message && e.error === 'notice' ? e.message : 'Не удалось создать платёж. Попробуйте ещё раз');
        reset();
      }
    };
  });
  return { close };
}
