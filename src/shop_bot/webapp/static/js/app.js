// Boot, state, router, lobby, tries and the play flow.
import * as api from './api.js';
import { initFx, RM } from './fx.js';
import { SFX, haptic, unlock } from './sfx.js';
import { ART, ICON } from './art.js';
import { $, esc, setHtml, rar, tierBg, HINT, wait, uuid, until } from './ui.js';
import { showWin, showBuy, toast } from './modals.js';
import { T, TH, setUi } from './i18n.js';
import * as editor from './editor.js';
import * as wheel from './games/wheel.js';
import * as dice from './games/dice.js';
import * as mines from './games/mines.js';

const g = window.gsap;
const tg = window.Telegram && window.Telegram.WebApp;
const MODS = { wheel, dice, mines };
const ORDER = ['wheel', 'dice', 'mines'];
const CARD_BG = {
  wheel: 'linear-gradient(160deg,#b8327a,#4a1a9e)',
  dice: 'linear-gradient(160deg,#c2562a,#8e1a3c)',
  mines: 'linear-gradient(160deg,#b8861a,#8a3a0a)',
};
const LAST_KEY = 'lb_last_play';

// tries: the player's bought tries and the price terms; resetAt: when the free tries come back;
// admin: the player is an admin and may switch edit mode (edit) on
const S = {
  games: [], view: 'lobby', game: null, tierIdx: 0, busy: false, tries: { balance: 0, packs: [] },
  reminder: { on: true, enabled: true }, resetAt: 0, admin: false, edit: false,
};
let mod = null, token = 0, cta = null, hintEl = null;

function setupTelegram() {
  if (!tg) return;
  const t = (v, f) => { try { if (tg.isVersionAtLeast(v)) f(); } catch (e) { /* older client */ } };
  tg.ready();
  tg.expand();
  t('7.7', () => tg.disableVerticalSwipes());
  t('6.1', () => tg.setHeaderColor('#170b3a'));
  t('6.1', () => tg.setBackgroundColor('#08061a'));
  t('7.10', () => tg.setBottomBarColor('#08061a'));
  t('6.1', () => tg.BackButton.onClick(() => { if (!S.busy && S.view !== 'lobby') show('lobby'); }));
}
const lsGet = k => { try { return +localStorage.getItem(k) || 0; } catch (e) { return 0; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* private mode */ } };

function renderTicker(wins) {
  const box = $('#tkw');
  if (!wins || !wins.length) { box.hidden = true; return; }
  let list = [];
  while (list.length < 12) list = list.concat(wins);
  const html = list.map(w => TH('{who} выиграл(а) {prize}', { who: esc(w.who), prize: `<b>${esc(w.product_name)}</b>` })).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  setHtml($('#tk'), html + '&nbsp;&nbsp;·&nbsp;&nbsp;' + html);
  box.hidden = false;
}

function setAdmin(on) {
  S.admin = on;
  $('#edt').hidden = !on;
}

function applyState(st) {
  setUi(st.ui, st.lang);
  setAdmin(!!st.admin);
  $('#ttl').textContent = 'LittleBows Luck — ' + T('Мини-игры с призами');
  S.games = (st.games || []).filter(x => MODS[x.kind] && x.tiers && x.tiers.length)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  S.tries = st.tries || S.tries;
  S.reminder = st.reminder || S.reminder;
  S.resetAt = Date.now() + 1000 * Math.min(...S.games.map(x => x.free_resets_in || 86400), 86400);
  renderTicker(st.recent_wins);
}

// Quiet refresh (returning from a payment, app resumed, the free tries came back): keep the
// screen, update the numbers.
async function refresh() {
  try {
    applyState(await api.getState());
    if (S.busy) return;
    if (S.view === 'lobby') { if (!S.edit) lobby($('#view'), false); }
    else if (S.game) {
      S.game = S.games.find(x => x.id === S.game.id) || S.game;
      if (cta) renderCta();
    }
  } catch (e) { /* offline: keep what we have */ }
}

const left = () => Math.max(0, Math.round((S.resetAt - Date.now()) / 1000));
const anyFree = () => S.games.some(x => x.free_available);

// Once a second: the "next free try in 9 ч 54 мин" texts; at 00:00 the state is loaded again.
let zero = false;
function tickClock() {
  const text = until(left());
  document.querySelectorAll('.cd').forEach(el => { el.textContent = text; });
  if (left() > 0) { zero = false; return; }
  if (!zero && S.games.length && !anyFree()) { zero = true; refresh(); }
}

function show(view, game) {
  token++;
  const my = token;
  if (mod) { mod.destroy(); mod = null; }
  S.view = view;
  if (view !== 'lobby') S.edit = false;
  S.game = game || null;
  try { view === 'lobby' ? tg.BackButton.hide() : tg.BackButton.show(); } catch (e) { /* no BackButton */ }
  const el = $('#view');
  g.killTweensOf(el);
  g.to(el, {
    opacity: 0, y: 8, duration: RM ? 0 : .16,
    onComplete: () => {
      if (my !== token) return;
      el.replaceChildren();
      el.scrollTop = 0;
      if (view === 'lobby' && S.edit) openEditor(el, my);
      else if (view === 'lobby') lobby(el);
      else gameView(el, game, my);
      g.fromTo(el, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: RM ? 0 : .3, ease: 'power2.out' });
    },
  });
}
const openGame = game => show(game.kind, game);

async function openEditor(el, my) {
  const m = await editor.mount(el, () => api.getState().then(applyState).catch(() => {}));
  if (my !== token) m.destroy(); else mod = m;
}

function toggleEdit() {
  if (S.busy) return;
  S.edit = !S.edit;
  const b = $('#edt');
  b.setAttribute('aria-pressed', String(S.edit));
  b.classList.toggle('on', S.edit);
  show('lobby');
}

function card(game, i) {
  const next = TH('Следующая бесплатная — через {time}', { time: `<span class="cd">${esc(until(left()))}</span>` });
  return `<button class="gc${i === 0 ? ' hero' : ''}" data-id="${game.id}" style="background:${CARD_BG[game.kind]}">`
    + (game.free_available ? `<div class="free">${esc(T('Бесплатно'))}</div>` : '')
    + `<div class="art">${ART[game.kind]}</div><div class="meta"><div class="nm">${esc(game.title)}</div>`
    + `<div class="fr">${game.free_available ? esc(T('Есть бесплатная попытка')) : next}</div></div></button>`;
}

const triesBar = () => '<div class="tb"><div class="tn">🎟 ' + TH('Куплено попыток: {n}', { n: '<b id="tn">' + S.tries.balance + '</b>' }) + '</div>'
  + `<button class="tbuy" id="tbuy">${esc(T('Купить'))}</button></div>`;

const remindRow = () => (S.reminder.enabled
  ? '<button class="rm" id="rm" role="switch" aria-checked="' + !!S.reminder.on + '">'
    + '<span>' + esc(T('Напоминать о бесплатной попытке')) + '</span><i class="sw' + (S.reminder.on ? ' on' : '') + '"></i></button>'
  : '');

function lobby(el, animate = true) {
  setHtml(el, `<h2 class="h1">${esc(T('Испытай удачу'))}</h2><p class="sub">${esc(T('Призы — видео из архива'))}</p>` + triesBar()
    + `<div class="grid">${S.games.map(card).join('')}</div>`
    + `<div class="note">${ICON.gift}<div>${esc(T('В каждой игре — одна бесплатная попытка в день, она обновляется в 00:00 по Москве.'))}</div></div>`
    + remindRow());
  el.querySelectorAll('.gc').forEach(c => {
    c.onclick = () => {
      const game = S.games.find(x => x.id === +c.dataset.id);
      unlock();
      SFX.coin();
      haptic.impact('light');
      g.to(c, { scale: .95, duration: .1, yoyo: true, repeat: 1 });
      setTimeout(() => openGame(game), 140);
    };
  });
  $('#tbuy').onclick = buy;
  const rm = $('#rm');
  if (rm) rm.onclick = toggleReminder;
  if (animate && !RM) g.from(el.querySelectorAll('.gc'), { y: 40, opacity: 0, scale: .9, stagger: .07, duration: .6, ease: 'back.out(1.6)' });
}

async function toggleReminder() {
  const on = !S.reminder.on;
  try {
    await api.setReminder(on);
  } catch (e) { fail(e); return; }
  S.reminder.on = on;
  const rm = $('#rm');
  rm.setAttribute('aria-checked', String(on));
  $('.sw', rm).classList.toggle('on', on);
  toast(on ? T('Напоминания включены') : T('Напоминания выключены'));
}

// The player pays inside Telegram: Stars in the invoice window, CryptoBot in its own chat. The
// bot credits the tries once the payment is settled, so the page looks at the balance again
// until it grows. payWait: the balance before a payment that is paid outside the page.
let payWait = null;

async function watchBalance(before) {
  for (let i = 0; i < 8; i++) {
    await wait(i ? 2000 : 800);
    await refresh();
    if (S.tries.balance > before) return true;
  }
  return false;
}

function openLink(url) {
  try { tg.openTelegramLink(url); } catch (e) { window.open(url, '_blank'); }
}

function startPayment({ url, method }) {
  const before = S.tries.balance;
  if (api.isMock) {
    toast(T('Оплачено! Попытки начислены'));
    refresh();
    return;
  }
  if (method === 'stars') {
    try {
      tg.openInvoice(url, status => {
        // An invoice of the stars bot the client would not open here: the link opens in the chat.
        if (status === 'failed') { payWait = before; openLink(url); return; }
        if (status !== 'paid') return;
        haptic.notify('success');
        toast(T('Оплачено! Попытки начислены'));
        watchBalance(before);
      });
      return;
    } catch (e) { /* an older client: the link opens in the chat */ }
  }
  payWait = before;
  openLink(url);
  if (method === 'cryptobot') toast(T('Оплатите счёт в CryptoBot — попытки появятся здесь'));
}

// Back from the payment outside the page.
async function paidOutside() {
  const before = payWait;
  payWait = null;
  if (await watchBalance(before)) toast(T('Оплачено! Попытки начислены'));
}

function buy() {
  if (S.busy) return;
  unlock();
  haptic.impact('light');
  showBuy({
    tries: S.tries,
    onPay: async (count, method) => {
      try {
        startPayment(await api.buyTries(count, method));
      } catch (e) { fail(e); return false; }
      return true;
    },
  });
}

const curTier = () => S.game.tiers[S.tierIdx];

function movePill() {
  const seg = $('#seg');
  if (!seg) return;
  const btns = [...seg.querySelectorAll('button')], a = btns[S.tierIdx], p = $('#pill');
  p.style.left = a.offsetLeft + 'px';
  p.style.width = a.offsetWidth + 'px';
  p.style.background = tierBg(curTier());
  btns.forEach((b, i) => b.classList.toggle('on', i === S.tierIdx));
}

function renderStrip() {
  const ord = [...curTier().prizes].sort((a, b) => b.rarity - a.rarity);
  setHtml($('#strip'), ord.map(p => `<div class="chip"><i style="background:${rar(p.rarity).c}"></i>${esc(p.name)}`
    + (p.chance != null ? `<em>${+(p.chance * 100).toFixed(1)}%</em>` : '') + '</div>').join(''));
  if (!RM) g.from('#strip .chip', { x: 24, opacity: 0, stagger: .03, duration: .35 });
}

// Free try first, then a bought one; with neither the button offers to buy.
function renderCta() {
  const free = !!S.game.free_available, bought = S.tries.balance;
  cta.disabled = false;
  if (free) {
    cta.className = 'btn btn-success';
    cta.textContent = T('Бесплатная попытка');
  } else if (bought > 0) {
    cta.className = 'btn btn-primary';
    cta.textContent = T('Играть · попыток: {n}', { n: bought });
  } else {
    cta.className = 'btn btn-secondary';
    cta.textContent = T('Купить попытки');
  }
  const nx = $('#nx');
  if (nx) setHtml(nx, free ? '' : TH('Следующая бесплатная попытка — через {time}', { time: `<span class="cd">${esc(until(left()))}</span>` }));
}

async function gameView(el, game, my) {
  S.tierIdx = Math.min(S.tierIdx, game.tiers.length - 1);
  const seg = game.tiers.length > 1
    ? `<div class="seg" id="seg"><div class="pill" id="pill"></div>${game.tiers.map((t, i) =>
      `<button data-i="${i}"><span>${esc(t.title)}</span></button>`).join('')}</div>`
    : '';
  setHtml(el, `<div class="top"><button class="back" id="bk" aria-label="${esc(T('Назад'))}">${ICON.back}</button>${seg}</div>`
    + `<div class="strip" id="strip"></div><div class="stage" id="stage"></div><div class="hint" id="hint">${HINT[game.kind]}</div>`
    + '<div class="hint nx" id="nx"></div><button class="btn" id="cta"></button>');
  cta = $('#cta');
  hintEl = $('#hint');
  cta.disabled = true;
  $('#bk').onclick = () => { if (!S.busy) show('lobby'); };
  if (seg) {
    $('#seg').onclick = e => {
      const b = e.target.closest('button');
      if (!b || S.busy || +b.dataset.i === S.tierIdx) return;
      S.tierIdx = +b.dataset.i;
      unlock();
      SFX.tick();
      haptic.impact('light');
      movePill();
      renderStrip();
      renderCta();
      mod && mod.onTier && mod.onTier();
    };
    requestAnimationFrame(movePill);
  }
  renderStrip();
  renderCta();
  cta.disabled = true;
  const ctx = { game, tier: curTier, hint: t => { hintEl.textContent = t; }, cta };
  const m = await MODS[game.kind].mount($('#stage'), ctx);
  if (my !== token) { m.destroy(); return; }
  mod = m;
  renderCta();
  cta.onclick = press;
}

function unbusy() {
  S.busy = false;
  if (cta && S.view !== 'lobby') renderCta();
}

function fail(e) {
  haptic.notify('error');
  if (e instanceof api.NetError) toast(T('Нет связи. Результат сохранится — откройте игру снова'));
  else toast(e instanceof api.ApiError && e.message && e.error === 'notice' ? e.message : T('Что-то пошло не так. Попробуйте ещё раз'));
  unbusy();
}

async function press() {
  if (S.busy || !mod) return;
  const game = S.game, free = !!game.free_available;
  if (!free && S.tries.balance <= 0) { buy(); return; }
  S.busy = true;
  cta.disabled = true;
  unlock();
  let res;
  try {
    res = await api.play({ game_id: game.id, tier_id: curTier().id, request_id: uuid() });
  } catch (e) {
    if (e instanceof api.ApiError && e.error === 'no_tries') {
      S.tries.balance = 0;
      game.free_available = false;
      unbusy();
      buy();
      return;
    }
    fail(e);
    return;
  }
  haptic.impact('medium');
  if (res.free) game.free_available = false;
  if (res.tries != null) S.tries.balance = res.tries;
  try { await mod.run(res); } catch (e) { console.error(e); }
  await wait(400);
  lsSet(LAST_KEY, res.play_id);
  presentWin(res);
}

function presentWin(res) {
  if (res.order_id) api.shown(res.order_id).catch(() => { /* the bot sends it a bit later anyway */ });
  showWin({ res, onDone: () => { S.busy = false; show('lobby'); } });
}

async function recoverLast() {
  try {
    const lp = await api.lastPlay();
    if (!lp || !(lp.play_id > lsGet(LAST_KEY)) || S.busy) return;
    lsSet(LAST_KEY, lp.play_id);
    S.busy = true;
    showWin({ res: lp, onDone: () => { S.busy = false; } });
  } catch (e) { /* nothing to recover */ }
}

async function load() {
  const el = $('#view');
  setHtml(el, `<div class="spin" style="margin:auto" role="status" aria-label="${esc(T('Загрузка'))}"></div>`);
  try {
    applyState(await api.getState());
  } catch (e) {
    const needsCaptcha = e instanceof api.ApiError && e.error === 'captcha_required';
    const title = needsCaptcha ? e.message : T('Нет связи');
    const detail = needsCaptcha ? '' : T('Не удалось загрузить игры. Проверьте интернет и попробуйте снова.');
    setHtml(el, `<div class="retry"><div class="h1">${esc(title)}</div><p class="sub">${esc(detail)}</p>`
      + `<button class="btn btn-primary" id="rt">${esc(T('Повторить'))}</button></div>`);
    $('#rt').onclick = load;
    return;
  }
  show('lobby');
  recoverLast();
}

setupTelegram();
$('#edt').onclick = toggleEdit;
initFx();
window.addEventListener('resize', movePill);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.games.length) return;
  if (payWait !== null) paidOutside(); else refresh();
});
setInterval(tickClock, 1000);
load();
