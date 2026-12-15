// «Колесо комнаты» of the owner's editor: the secret room's star wheel, its sectors (as many as the
// server has, 4 to 12) in a fixed order: the owner sets each one's stars (0 is «пусто») and weight;
// the chance is the weight's share of all the weights and is shown live while typing. Below: the
// spin price and the packs of stars a player can buy. One «Сохранить» sends them to PUT
// /api/admin/room (services/games/room_editor.py), which checks them and answers with the wheel as
// saved; the spin price goes only when it was changed here (it is the live price of a try).
// Texts are Russian: it is the owner's.
import * as api from './api.js';
import { $, esc, setHtml } from './ui.js';
import { toast } from './modals.js';

const pct = c => c.toFixed(2).replace(/\.?0+$/, '') + '%';
const num = (el, sel) => Number($(sel, el).value);

// The packs field: «50, 100, 250, 500» -> [50, 100, 250, 500]; anything not a number stays NaN,
// so the server refuses it with its own words.
const parsePacks = text => text.split(/[\s,;]+/).filter(Boolean).map(Number);

const sectorRow = (s, i) => `<div class="two" data-s="${i}">`
  + `<label class="fld">Сектор ${s.id} · ⭐ звёзд${s.stars ? '' : ' (пусто)'}`
  + `<input data-st type="number" inputmode="numeric" min="0" step="1" value="${s.stars}"></label>`
  + `<label class="fld">Вес · <b data-ch>${pct(s.chance)}</b>`
  + `<input data-w type="number" inputmode="numeric" min="0" step="1" value="${s.weight}"></label></div>`;

const card = R => '<div class="eh"><h3>🗝 Колесо комнаты</h3></div>'
  + '<p class="hint nx">Звёздное колесо секретной комнаты: сектора по порядку. Звёзды 0 — «пусто». Шанс сектора — его вес от суммы весов. Уже сделанные прокруты не меняются.</p>'
  + `<p class="em" data-sum>Сумма весов: <b>${R.sectors.reduce((a, s) => a + s.weight, 0)}</b></p>`
  + R.sectors.map(sectorRow).join('')
  + '<label class="fld">Цена прокрута, ⭐ (она же цена попытки в Stars)'
  + `<input id="rw-price" type="number" inputmode="numeric" min="1" step="1" value="${R.spin_price}"></label>`
  + `<label class="fld">Пакеты звёзд для пополнения, через запятую (до ${R.limits.packs_max}, от 1 до ${R.limits.pack_max})`
  + `<input id="rw-packs" type="text" inputmode="numeric" value="${esc(R.packs.join(', '))}"></label>`
  + '<button class="btn btn-secondary" id="rw-save">Сохранить колесо комнаты</button>';

// The chances as the server counts them, from the weights typed so far.
function liveChances(el) {
  const rows = [...el.querySelectorAll('[data-s]')];
  const weights = rows.map(r => Math.max(0, Number($('[data-w]', r).value) || 0));
  const total = weights.reduce((a, w) => a + w, 0);
  rows.forEach((r, i) => { $('[data-ch]', r).textContent = pct(total ? weights[i] * 100 / total : 0); });
  setHtml($('[data-sum]', el), `Сумма весов: <b>${total}</b>${total ? '' : ' — ничего не выпадет'}`);
}

// The body of PUT /api/admin/room from the fields; `price` is the spin price the card was drawn with.
export function bodyOf(el, price) {
  const sectors = [...el.querySelectorAll('[data-s]')].map(r => ({
    stars: Number($('[data-st]', r).value), weight: Number($('[data-w]', r).value),
  }));
  const body = { sectors, packs: parsePacks($('#rw-packs', el).value) };
  const typed = num(el, '#rw-price');
  return typed === price ? body : { ...body, spin_price: typed };
}

// The card's controller: `render(section, price)` draws it (the editor redraws the page often, so
// the wheel read once is kept here; `price` is the try's price in Stars as the editor has it, the
// same setting as the spin price); `click(e)` / `input(e)` handle its events and say if they did.
// `onChange(answer)` runs after a save.
export function roomWheel({ fail, onChange }) {
  let R = null, el = null;
  const draw = () => { if (el && R) setHtml(el, card(R)); };
  return {
    async render(section, price) {
      el = section;
      if (!R) R = await api.admin.room().catch(e => { fail(e); return null; });
      if (R && price) R.spin_price = price;
      draw();
    },
    click(e) {
      if (!el || !e.target.closest('#rw-save')) return false;
      api.admin.saveRoom(bodyOf(el, R.spin_price)).then(answer => {
        R = answer;
        toast('Колесо комнаты сохранено');
        onChange(answer);
      }).catch(fail);
      return true;
    },
    input(e) {
      if (!el || !e.target.closest('#room [data-w]')) return false;
      liveChances(el);
      return true;
    },
  };
}
