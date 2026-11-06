// Boot, state, router, lobby, tier switch and the play flow.
import * as api from './api.js';
import { initFx, RM } from './fx.js';
import { SFX, haptic, unlock } from './sfx.js';
import { ART, ICON } from './art.js';
import { $, esc, setHtml, rar, tierBg, HINT, wait, uuid } from './ui.js';
import { showWin, toast } from './modals.js';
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

const S = { games: [], view: 'lobby', game: null, tierIdx: 0, busy: false };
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
  const html = list.map(w => `${esc(w.who)} выиграл(а) <b>${esc(w.product_name)}</b>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  setHtml($('#tk'), html + '&nbsp;&nbsp;·&nbsp;&nbsp;' + html);
  box.hidden = false;
}

function applyState(st) {
  S.games = (st.games || []).filter(x => MODS[x.kind] && x.tiers && x.tiers.length)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  renderTicker(st.recent_wins);
}

// Quiet refresh (returning from a payment, app resumed): keep screen state, update numbers.
async function refresh() {
  try {
    const st = await api.getState();
    let changed = false;
    st.games.forEach(n => {
      const o = S.games.find(x => x.id === n.id);
      if (o && o.free_available !== n.free_available) { o.free_available = n.free_available; changed = true; }
    });
    renderTicker(st.recent_wins);
    if (changed && S.view === 'lobby' && !S.busy) lobby($('#view'), false);
  } catch (e) { /* offline: keep what we have */ }
}

function show(view, game) {
  token++;
  const my = token;
  if (mod) { mod.destroy(); mod = null; }
  S.view = view;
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
      if (view === 'lobby') lobby(el); else gameView(el, game, my);
      g.fromTo(el, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: RM ? 0 : .3, ease: 'power2.out' });
    },
  });
}
const openGame = game => show(game.kind, game);

function card(game, i) {
  return `<button class="gc${i === 0 ? ' hero' : ''}" data-id="${game.id}" style="background:${CARD_BG[game.kind]}">`
    + (game.free_available ? '<div class="free">Бесплатно</div>' : '')
    + `<div class="art">${ART[game.kind]}</div><div class="meta"><div class="nm">${esc(game.title)}</div>`
    + `<div class="fr">${game.free_available ? 'Есть бесплатная попытка' : 'Попытка использована'}</div></div></button>`;
}

function lobby(el, animate = true) {
  setHtml(el, '<h2 class="h1">Испытай удачу</h2><p class="sub">Призы — видео из архива</p>'
    + `<div class="grid">${S.games.map(card).join('')}</div>`
    + `<div class="note">${ICON.gift}<div>В каждой игре — бесплатная попытка.</div></div>`);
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
  if (animate && !RM) g.from(el.querySelectorAll('.gc'), { y: 40, opacity: 0, scale: .9, stagger: .07, duration: .6, ease: 'back.out(1.6)' });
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

function renderCta() {
  const free = !!S.game.free_available;
  cta.disabled = !free;
  cta.className = free ? 'btn btn-success' : 'btn btn-tertiary';
  cta.textContent = free ? 'Бесплатная попытка' : 'Попытка использована';
}

async function gameView(el, game, my) {
  S.tierIdx = Math.min(S.tierIdx, game.tiers.length - 1);
  setHtml(el, `<div class="top"><button class="back" id="bk" aria-label="Назад">${ICON.back}</button>`
    + `<div class="seg" id="seg"><div class="pill" id="pill"></div>${game.tiers.map((t, i) =>
      `<button data-i="${i}"><span>${esc(t.title)}</span></button>`).join('')}</div></div>`
    + `<div class="strip" id="strip"></div><div class="stage" id="stage"></div><div class="hint" id="hint">${HINT[game.kind]}</div><button class="btn" id="cta"></button>`);
  cta = $('#cta');
  hintEl = $('#hint');
  cta.disabled = true;
  $('#bk').onclick = () => { if (!S.busy) show('lobby'); };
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
  if (e instanceof api.NetError) toast('Нет связи. Результат сохранится — откройте игру снова');
  else toast(e instanceof api.ApiError && e.message && e.error === 'notice' ? e.message : 'Что-то пошло не так. Попробуйте ещё раз');
  unbusy();
}

async function press() {
  if (S.busy || !mod || !S.game.free_available) return;
  const game = S.game;
  S.busy = true;
  cta.disabled = true;
  unlock();
  let res;
  try {
    res = await api.play({ game_id: game.id, tier_id: null, request_id: uuid() });
  } catch (e) { fail(e); return; }
  haptic.impact('medium');
  game.free_available = false;
  try { await mod.run(res); } catch (e) { console.error(e); }
  await wait(400);
  lsSet(LAST_KEY, res.play_id);
  presentWin(res);
}

function presentWin(res) {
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
  setHtml(el, '<div class="spin" style="margin:auto" role="status" aria-label="Загрузка"></div>');
  try {
    applyState(await api.getState());
  } catch (e) {
    setHtml(el, '<div class="retry"><div class="h1">Нет связи</div><p class="sub">Не удалось загрузить игры. Проверьте интернет и попробуйте снова.</p>'
      + '<button class="btn btn-primary" id="rt">Повторить</button></div>');
    $('#rt').onclick = load;
    return;
  }
  show('lobby');
  recoverLast();
}

setupTelegram();
initFx();
window.addEventListener('resize', movePill);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.games.length) refresh(); });
load();
