// The owner's editor (✏️ mode, admins only): the one prize pool every game draws from with its
// chances, the games' switches, the price of a try, the reminder (switch and hour), the streak's
// bonus try, the newbies' scenarios (scenarios.js) and the secret room's star wheel (room-editor.js). Every change goes to /api/admin/*, which
// answers with what it changed (the game or the pool) as it is now; the page and the wheel are
// drawn from that answer. Texts are Russian: it is the owner's.
import * as api from './api.js';
import * as wheel from './games/wheel.js';
import { $, esc, setHtml, rar } from './ui.js';
import { openSheet } from './sheet.js';
import { toast } from './modals.js';
import { mountSelect } from './select.js';
import { scenarios } from './scenarios.js';
import { roomWheel } from './room-editor.js';

const ICONS = { wheel: '🎡', dice: '🎲', mines: '💣' };
const pct = c => (c * 100).toFixed(1).replace(/\.0$/, '') + '%';

const row = (p, i, last) => `<div class="er" data-p="${p.id}" role="button" tabindex="0">`
  + `<i style="background:${rar(p.rarity).c}"></i><div class="en"><b>${esc(p.name)}</b>`
  + `<small>${p.discount ? 'скидка ' + p.discount + '%' : p.videos ? p.videos + ' видео' : p.tries > 1 ? '🎟 попыток: ' + p.tries : p.tries ? '🎟 попытка' : 'пусто'} · вес ${p.weight}${p.paid_weight === p.weight ? '' : ' · за купленные ' + p.paid_weight}${p.active ? '' : ' · не выпадает: мало видео в архиве'}</small></div><em>${p.active ? pct(p.chance) : '—'}</em>`
  + `<button class="mv" data-mv="up" aria-label="Выше"${i ? '' : ' disabled'}>↑</button>`
  + `<button class="mv" data-mv="down" aria-label="Ниже"${last ? ' disabled' : ''}>↓</button></div>`;

// What one free try gives with the won tries it chains into (services/games/economics.py).
const chain = pool => pool.endless
  ? '<p class="hint nx">⚠️ Попытка в среднем выигрывает не меньше одной попытки: цепочка выигранных попыток не кончается. Уменьшите вес призов-попыток.</p>'
  : pool.tries_per_play > 0
    ? `<p class="em">С выигранными попытками бесплатная попытка даёт: <b>${pool.per_free_try.toFixed(2)}</b> видео, без учёта ограничений</p>`
    : '';

// The prizes of every game: one list, the wheel shows it as sectors.
const poolCard = (pool, anyOn) => '<section class="ec" id="pool"><div class="eh"><h3>🎁 Призы игр</h3></div>'
  + '<p class="hint nx">Общие для всех игр: колесо, сапёр и кости разыгрывают эти призы с этими шансами.</p>'
  + `<p class="em">В среднем за попытку: <b>${pool.average.toFixed(2)}</b> видео, без учёта ограничений · секторов: ${pool.prizes.length}</p>`
  + `<p class="em">За купленную попытку: <b>${pool.paid_average.toFixed(2)}</b> видео</p>`
  + chain(pool)
  + (anyOn && !pool.playable ? '<p class="hint nx">Игроки сейчас игры не видят: в архиве мало видео.</p>' : '')
  + '<div class="ed-wheel"></div>'
  + `<div class="el">${pool.prizes.map((p, i) => row(p, i, i === pool.prizes.length - 1)).join('')}</div>`
  + '<button class="btn btn-secondary" data-add>➕ Сектор</button></section>';

const gameCard = game => `<section class="ec" data-g="${game.id}"><div class="eh"><h3>${ICONS[game.kind] || ''} ${esc(game.title)}</h3>`
  + `<button class="sw-row" data-en role="switch" aria-checked="${game.enabled}" aria-label="Игра включена"><i class="sw${game.enabled ? ' on' : ''}"></i></button></div>`
  + (game.week_plays
    ? `<p class="em">На деле за 7 дней: <b>${(game.week_videos / game.week_plays).toFixed(2)}</b> видео за бесплатную или выигранную игру (${game.week_videos} за ${game.week_plays})</p>`
    : '<p class="em">За 7 дней бесплатных и выигранных игр не было</p>')
  + '</section>';

const settingsCard = E => '<section class="ec"><div class="eh"><h3>Попытки</h3></div>'
  + '<div class="two"><label class="fld">Цена в ⭐ Stars'
  + `<input id="ep-s" type="number" inputmode="numeric" min="1" value="${E.tries.price_stars}"></label>`
  + '<label class="fld">Цена в $'
  + `<input id="ep-c" type="number" inputmode="decimal" min="0.01" step="0.01" value="${(E.tries.price_cents / 100).toFixed(2)}"></label></div>`
  + '<button class="btn btn-secondary" id="ep-save">Сохранить цену</button>'
  + '<button class="rm" id="ep-rem" role="switch" aria-checked="' + E.reminder_enabled + '"><span>Напоминание о бесплатной попытке</span>'
  + `<i class="sw${E.reminder_enabled ? ' on' : ''}"></i></button>`
  + '<div class="fld"><span class="fl" id="ep-h-l">Напоминание приходит с (по Москве)</span><div class="sel" id="ep-h"></div></div>'
  + '<button class="rm" id="ep-str" role="switch" aria-checked="' + E.streak_enabled + '"><span>🔥 Попытка за дни подряд (3-й, 7-й день…)</span>'
  + `<i class="sw${E.streak_enabled ? ' on' : ''}"></i></button></section>`;

// The hour the reminders start from: a dropdown of 0:00 … 23:00, saved on pick.
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: h + ':00' }));

// The limits of the free and won tries (services/games/policy.py); the bot's admin explains them.
const LIMITS = [
  ['week_video_cap', 'Видео в неделю на игрока'],
  ['day_bonus_cap', 'Выигранных попыток в день'],
  ['week_video_budget', 'Бюджет видео в неделю на всех'],
];
const limitsCard = E => '<section class="ec"><div class="eh"><h3>Ограничения бесплатной игры</h3></div>'
  + '<p class="hint nx">Для бесплатных и выигранных попыток: приз сверх ограничения не выпадает, его доля уходит «Пусто». Бюджет на всех открывается по дням с понедельника: 1/7, 2/7 … в воскресенье весь; что не выиграли, переходит дальше. Купленные попытки — без ограничений. 0 — без ограничения. Подробнее — в боте, «🍀 Зона удачи».</p>'
  + LIMITS.map(([key, label]) => `<label class="fld">${label}`
    + `<input id="el-${key}" type="number" inputmode="numeric" min="0" max="10000" value="${E.limits[key]}"></label>`).join('')
  + '<button class="btn btn-secondary" id="el-save">Сохранить лимиты</button></section>';

// Mounts the editor in `el`; onChange runs after every saved change (the page reloads its state).
export async function mount(el, onChange) {
  let E, wheels = [], dead = false;
  const killWheels = () => { wheels.forEach(w => w.destroy()); wheels = []; };

  const fail = e => toast(e && e.message ? e.message : 'Не получилось сохранить');
  const gameOf = id => E.games.find(x => x.id === id);
  const apply = answer => {
    if (answer.game) E.games = E.games.map(x => (x.id === answer.game.id ? answer.game : x));
    else Object.assign(E, answer);
    draw();
    onChange();
  };
  const save = job => job().then(apply);
  const scn = scenarios({ save, fail });
  // The room's spin price is the try's price in Stars: a save of either card shows in both.
  const room = roomWheel({ fail, onChange: answer => { E.tries.price_stars = answer.spin_price; draw(); onChange(); } });

  function edit(prize) {
    openSheet({
      pool: E.pool,
      prize,
      onSave: body => {
        if (prize && !Object.keys(body).length) return Promise.resolve();
        return save(() => (prize ? api.admin.editPrize(prize.id, body) : api.admin.addPrize(body)));
      },
      onDelete: () => save(() => api.admin.deletePrize(prize.id)),
    });
  }

  function mountWheels() {
    const pool = E.pool;
    if (!pool.prizes.length) return;
    const ctx = { game: pool, tier: () => pool, hint() {}, onPick: i => edit(pool.prizes[i]) };
    Promise.resolve(wheel.mount($('#pool .ed-wheel', el), ctx)).then(m => { if (dead) m.destroy(); else wheels.push(m); });
  }

  function draw() {
    const top = el.scrollTop;
    killWheels();
    setHtml(el, '<h2 class="h1">Редактор</h2><p class="sub">Нажмите на сектор, чтобы изменить его. Игроки увидят правки сразу.</p>'
      + settingsCard(E) + limitsCard(E) + '<section class="ec" id="scn"></section>'
      + poolCard(E.pool, E.games.some(x => x.enabled)) + '<section class="ec" id="room"></section>'
      + E.games.map(gameCard).join(''));
    scn.render($('#scn', el), E.scenarios);
    room.render($('#room', el), E.tries.price_stars);
    mountWheels();
    mountSelect($('#ep-h', el), {
      options: HOURS, value: E.reminder_hour, label: 'ep-h-l',
      onChange: h => save(() => api.admin.settings({ reminder_hour: h })).then(() => toast('Время сохранено')).catch(fail),
    });
    el.scrollTop = top;
  }

  const onClick = e => {
    if (!E || scn.click(e) || room.click(e)) return;
    const card = e.target.closest('[data-g]'), game = card && gameOf(+card.dataset.g);
    const inPool = e.target.closest('#pool');
    const mv = inPool && e.target.closest('[data-mv]'), line = inPool && e.target.closest('[data-p]');
    if (e.target.closest('#ep-save')) save(() => api.admin.settings({
      price_stars: Number($('#ep-s', el).value), price_cents: Math.round(Number($('#ep-c', el).value) * 100),
    })).then(() => toast('Цена сохранена')).catch(fail);
    else if (e.target.closest('#el-save')) save(() => api.admin.settings(Object.fromEntries(
      LIMITS.map(([key]) => [key, Number($(`#el-${key}`, el).value)])))).then(() => toast('Лимиты сохранены')).catch(fail);
    else if (e.target.closest('#ep-rem')) save(() => api.admin.settings({ reminder_enabled: !E.reminder_enabled })).catch(fail);
    else if (e.target.closest('#ep-str')) save(() => api.admin.settings({ streak_enabled: !E.streak_enabled })).catch(fail);
    else if (game && e.target.closest('[data-en]')) save(() => api.admin.setEnabled(game.id, !game.enabled)).catch(fail);
    else if (inPool && e.target.closest('[data-add]')) edit(null);
    else if (mv) save(() => api.admin.movePrize(+line.dataset.p, mv.dataset.mv)).catch(fail);
    else if (line) edit(E.pool.prizes.find(p => p.id === +line.dataset.p));
  };
  const onInput = e => room.input(e) || scn.input(e);
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  E = await api.admin.editor().catch(e => { fail(e); return null; });
  if (E && !dead) draw();
  return { destroy() { dead = true; killWheels(); el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); } };
}
