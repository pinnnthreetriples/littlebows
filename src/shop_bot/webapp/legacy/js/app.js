// Boot, state, router, lobby, tries and the play flow.
import * as api from './api.js';
import { initFx, RM, loadConfetti, DUR, LIFT } from './fx.js';
import { SFX, haptic, unlock } from './sfx.js';
import { ART, ICON, ticketSvg } from './art.js';
import { $, esc, setHtml, tierBg, HINT, wait, uuid, until } from './ui.js';
import { prizeBlock } from './prizes.js';
import { renderTicker } from './ticker.js';
import { showWin, showBuy, toast } from './modals.js';
import { badge, openBot, setOffer, showOffer, tickBadge } from './offer.js';
import { T, TH, setUi } from './i18n.js';
import * as wheel from './games/wheel-arc.js';
import * as dice from './games/dice.js';
import * as mines from './games/mines.js';
import * as samples from './samples.js';

const g = window.gsap;
const TICKET = ticketSvg('#fff', 'currentColor', 30);
const tg = window.Telegram && window.Telegram.WebApp;
const MODS = { wheel, dice, mines };
const ORDER = ['wheel', 'dice', 'mines'];
const LAST_KEY = 'lb_last_play';
const OFFER_KEY = 'lb_offer_play'; // the play whose offer was shown: it is shown once

// tries: the player's bought tries and the price terms; resetAt: when the free tries come back;
// admin: the player is an admin and may switch edit mode (edit) on
const S = {
  games: [], view: 'lobby', game: null, tierIdx: 0, busy: false, tries: { balance: 0, packs: [] },
  resetAt: 0, admin: false, edit: false, sedit: false,
};
let mod = null, token = 0, cta = null, hintEl = null;
// What index.html shows in #view until the state arrives (the lobby's shape): kept to show it again
// while the state is loaded after an error or a win.
const SKELETON = $('#view').innerHTML;
let booted = false;
// The sample whose editor opens with the page (?p=samples&edit=<id>: the bot's «Открыть в редакторе»).
let openSample = 0;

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
  setOffer(st.offer);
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
      if (mod && mod.onState) mod.onState(); // the wheel redraws sectors the owner changed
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
  tickBadge();
  if (left() > 0) { zero = false; return; }
  if (!zero && S.games.length && !anyFree()) { zero = true; refresh(); }
}

function show(view, game) {
  token++;
  const my = token;
  if (mod) { mod.destroy(); mod = null; }
  S.view = view;
  if (view !== 'lobby') S.edit = false;
  if (view !== 'samples') S.sedit = false;
  const on = view === 'samples' ? S.sedit : S.edit;
  $('#edt').setAttribute('aria-pressed', String(on));
  $('#edt').classList.toggle('on', on);
  S.game = game || null;
  try { view === 'lobby' ? tg.BackButton.hide() : tg.BackButton.show(); } catch (e) { /* no BackButton */ }
  $('#bk').hidden = view === 'lobby';
  $('#bk').setAttribute('aria-label', T('Назад'));
  const el = $('#view');
  g.killTweensOf(el);
  g.to(el, {
    opacity: 0, y: LIFT, duration: DUR.fast, ease: 'power2.in',
    onComplete: () => {
      if (my !== token) return;
      el.replaceChildren();
      el.scrollTop = 0;
      if (view === 'lobby' && S.edit) openEditor(el, my);
      else if (view === 'lobby') lobby(el);
      else if (view === 'samples') samplesView(el, my);
      else gameView(el, game, my);
      g.fromTo(el, { opacity: 0, y: -LIFT }, { opacity: 1, y: 0, duration: DUR.base, ease: 'power3.out' });
    },
  });
}
const openGame = game => show(game.kind, game);

// The editor is the owner's: its code is loaded only when an admin opens it, never for a player.
// The server gives it only to an admin, from a signed address (the local preview: the file itself).
let editorCode = null;
function loadEditor() {
  if (!editorCode) {
    const code = api.isMock ? import('./editor.js') : api.admin.module().then(r => import(r.url));
    editorCode = code.catch(e => { editorCode = null; throw e; });
  }
  return editorCode;
}
async function openEditor(el, my) {
  if (!S.admin) return;
  let editor;
  try { editor = await loadEditor(); } catch (e) { toast(T('Что-то пошло не так. Попробуйте ещё раз')); return; }
  if (my !== token) return;
  const m = await editor.mount(el, () => api.getState().then(applyState).catch(() => {}));
  if (my !== token) m.destroy(); else mod = m;
}

// «Пробники» (samples.js): the page of preview videos; its ✏️ mode loads the owner's samples-edit.js
// the way the games' editor is loaded.
let samplesEditor = null;
function loadSamplesEditor() {
  if (!samplesEditor) {
    const code = api.isMock ? import('./samples-edit.js')
      : api.admin.module().then(r => import(r.url.replace(/editor\.js$/, 'samples-edit.js')));
    samplesEditor = code.catch(e => { samplesEditor = null; throw e; });
  }
  return samplesEditor;
}
async function samplesView(el, my) {
  let owner = null;
  if (S.sedit && S.admin) {
    try { owner = await loadSamplesEditor(); } catch (e) { toast(T('Что-то пошло не так. Попробуйте ещё раз')); }
    if (my !== token) return;
  }
  const openId = openSample;
  openSample = 0;
  await samples.mount(el, { owner, openId, alive: () => my === token });
}

function toggleEdit() {
  if (S.busy || !S.admin) return;
  if (S.view === 'samples') {
    S.sedit = !S.sedit;
    show('samples');
    return;
  }
  S.edit = !S.edit;
  show('lobby');
}

// The page the Mini App opens on: the bot's «🎞 Пробники» asks for ?p=samples.
function startView() {
  const asked = new URLSearchParams(location.search);
  if (asked.get('p') !== 'samples') return 'lobby';
  openSample = S.admin ? +asked.get('edit') || 0 : 0;
  S.sedit = !!openSample;
  return 'samples';
}

function card(game, i) {
  const next = TH('Следующая бесплатная — через {time}', { time: `<span class="cd">${esc(until(left()))}</span>` });
  // A ribbon with the number of tries: the free one (green, 1) first, else the bought ones (violet).
  const free = game.free_available, bought = S.tries.balance;
  const ribbon = free ? `<div class="rb"><div class="rbs"><div class="rbi">${TICKET}<b>1</b><span class="sr-only">${esc(T('Бесплатно'))}</span></div></div></div>`
    : bought > 0 ? `<div class="rb buy"><div class="rbs"><div class="rbi">${TICKET}<b>${bought}</b></div></div></div>` : '';
  const line = free ? `<div class="fr on">${esc(T('Есть бесплатная попытка'))}</div>`
    : bought > 0 ? `<div class="fr on buy">${esc(T('Играть · попыток: {n}', { n: bought }))}</div>`
      : `<div class="fr">${ICON.clock}<span>${next}</span></div>`;
  return `<button class="gc k-${game.kind}${i === 0 ? ' hero' : ''}" data-id="${game.id}" style="--d:${(i * .9).toFixed(1)}s">`
    + ribbon + `<div class="art"><div class="ash" aria-hidden="true">${ART[game.kind]}</div>${ART[game.kind]}</div><div class="meta"><div class="tx"><div class="nm">${esc(game.title)}</div>`
    + `${line}</div></div></button>`;
}

const triesBar = () => '<div class="tb"><div class="tn">🎟 ' + TH('Попыток: {n}', { n: '<b id="tn">' + S.tries.balance + '</b>' }) + '</div>'
  + `<button class="tbuy" id="tbuy">${esc(T('Купить'))}</button></div>`;

function lobby(el, animate = true) {
  setHtml(el, `<h2 class="h1">${esc(T('Испытай удачу'))}</h2><p class="sub">${esc(T('Призы — видео из архива'))}</p>${badge()}`
    + `<div class="note">${ICON.gift}<div>${esc(T('В каждой игре — одна бесплатная попытка в день, она обновляется в 00:00 по Москве.'))}</div></div>`
    + triesBar() + `<div class="grid">${S.games.map(card).join('')}</div>`);
  el.querySelectorAll('.gc').forEach(c => {
    c.onclick = () => {
      const game = S.games.find(x => x.id === +c.dataset.id);
      unlock();
      SFX.coin();
      haptic.impact('light');
      g.to(c, { scale: .95, duration: .1, yoyo: true, repeat: 1 });
      openGame(game); // the press and the screen's fade run together: the tap never waits
    };
  });
  $('#tbuy').onclick = () => buy();
  const ofb = $('#ofb');
  if (ofb) ofb.onclick = () => { if (!S.busy) openOffer(); };
  if (animate && !RM) g.from(el.querySelectorAll('.gc'), { y: 40, opacity: 0, scale: .9, stagger: .07, duration: .6, ease: 'back.out(1.6)' });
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

function buy(count) {
  if (S.busy) return;
  unlock();
  haptic.impact('light');
  showBuy({
    tries: S.tries,
    count,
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
  setHtml($('#strip'), ord.map(prizeBlock).join(''));
  if (!RM) g.from('#strip .pz', { x: 28, y: 10, scale: .85, opacity: 0, stagger: .05, duration: .5, ease: 'back.out(1.5)' });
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
  // Waiting for a press: the button sits in the middle over a dimmed game (.gw.idle).
  $('#gw')?.classList.toggle('idle', !S.busy);
  const nx = $('#nx');
  if (nx) setHtml(nx, free ? '' : TH('Следующая бесплатная попытка — через {time}', { time: `<span class="cd">${esc(until(left()))}</span>` }));
}

async function gameView(el, game, my) {
  loadConfetti();
  S.tierIdx = Math.min(S.tierIdx, game.tiers.length - 1);
  const seg = game.tiers.length > 1
    ? `<div class="top"><div class="seg" id="seg"><div class="pill" id="pill"></div>${game.tiers.map((t, i) =>
      `<button data-i="${i}"><span>${esc(t.title)}</span></button>`).join('')}</div></div>`
    : '';
  setHtml(el, seg
    + `<div class="gw idle" id="gw"><div class="strip" id="strip"></div><div class="stage" id="stage"></div><div class="hint" id="hint">${HINT[game.kind]}</div>`
    + '<div class="hint nx" id="nx"></div><button class="btn" id="cta"></button></div>');
  cta = $('#cta');
  hintEl = $('#hint');
  cta.disabled = true;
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
  $('#gw')?.classList.remove('idle');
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

// The daily streak's bonus try (services/games/streak.py), told once the prize is closed.
const streakNote = res => {
  if (res.streak_bonus > 0) toast(T('🔥 Дней подряд: {n}. Подарок: +{k} 🎟', { n: res.streak_days, k: res.streak_bonus }));
};

const openOffer = () => showOffer({ onPack: buy });

// The offer of the play that made it, once: the newbie's one (services/newbie_offer.py) opens its
// screen; a won discount was offered by the win window itself, so only the lobby's badge is set.
function offerAfter(res) {
  if (!res.offer || lsGet(OFFER_KEY) >= res.play_id) return;
  lsSet(OFFER_KEY, res.play_id);
  setOffer(res.offer);
  if (!res.discount) openOffer();
}

// The win window: a won discount buys from it (the bot opens the payment) or shows its counts.
const win = (res, onDone) => showWin({ res, onDone, onBuy: openBot, onMore: openOffer });

function presentWin(res) {
  if (res.order_id || res.discount) api.shown(res.order_id, res.play_id).catch(() => { /* the bot sends it a bit later anyway */ });
  win(res, () => { S.busy = false; load(); streakNote(res); offerAfter(res); });
}

async function recoverLast() {
  try {
    const lp = await api.lastPlay();
    if (!lp || !(lp.play_id > lsGet(LAST_KEY)) || S.busy) return;
    lsSet(LAST_KEY, lp.play_id);
    S.busy = true;
    await loadConfetti();
    win(lp, () => { S.busy = false; offerAfter(lp); });
  } catch (e) { /* nothing to recover */ }
}

async function load() {
  const el = $('#view');
  if (booted) { // the first time index.html's skeleton is already there
    setHtml(el, SKELETON);
    el.firstElementChild.setAttribute('aria-label', T('Загрузка'));
  }
  if (!booted) booted = 1; // the first load: the page asked for may be another one
  try {
    applyState(await api.getState());
  } catch (e) {
    setHtml(el, `<div class="retry"><div class="h1">${esc(T('Нет связи'))}</div><p class="sub">${esc(T('Не удалось загрузить игры. Проверьте интернет и попробуйте снова.'))}</p>`
      + `<button class="btn btn-primary" id="rt">${esc(T('Повторить'))}</button></div>`);
    $('#rt').onclick = load;
    return;
  }
  show(booted === 1 ? startView() : 'lobby');
  booted = 2;
  recoverLast();
}

setupTelegram();
$('#edt').onclick = toggleEdit;
setHtml($('#bk'), ICON.back);
$('#bk').onclick = () => { if (!S.busy) show('lobby'); };
initFx();
window.addEventListener('resize', movePill);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.games.length) return;
  if (payWait !== null) paidOutside(); else refresh();
});
setInterval(() => { if (!document.hidden) tickClock(); }, 1000);
load();
