// The edit sheet of one prize (a wheel sector), for the owner's editor. Texts are Russian: the
// editor is for the owner.
import { ApiError } from './errors.js';
import { mountSelect } from './select.js';
import { SFX, haptic } from './sfx.js';
import { $, esc, setHtml } from './ui.js';

const g = window.gsap;
const layer = () => document.getElementById('layer');
const TITLE_MAX = 40;
const SKEW = 80; // percent: a sector with this share or more takes the wheel
const SKEW_RARE = 1; // percent: under this (as shown) is almost never
const WEIGHT_MAX = 100; // the same as services/games/editor.py
const DISCOUNT_MAX = 90; // the same as services/games/editor.py

const num = (el, fallback) => (el.value.trim() === '' ? fallback : Number(el.value));

// The fields of the sheet; a sector the game cannot lose has no delete button.
function markup(game, prize) {
  const isNew = !prize;
  const del = isNew || game.prizes.length <= game.min_sectors ? '' : '<button class="btn btn-tertiary dng" id="sd">🗑 Удалить</button>';
  return `<div class="pc sheet"><div class="pn">${isNew ? '➕ Новый сектор' : '✏️ Сектор'}</div>`
    + '<label class="fld">Название<input id="sf-t" maxlength="' + TITLE_MAX + '" autocomplete="off" placeholder="Пусто / N видео / Скидка N%"'
    + ` value="${esc(prize ? prize.title || '' : '')}"></label>`
    + '<div class="two"><div class="fld"><span class="fl" id="sf-kl">Приз</span><div class="sel" id="sf-k"></div></div>'
    + '<label class="fld" id="sf-vl">Видео<input id="sf-v" type="number" inputmode="numeric" min="1" max="100"'
    + ` value="${prize && prize.videos ? prize.videos : 1}"></label>`
    + '<label class="fld" id="sf-nl">Попыток<input id="sf-n" type="number" inputmode="numeric" min="1" max="100"'
    + ` value="${prize && prize.tries ? prize.tries : 1}"></label>`
    + `<label class="fld" id="sf-dl">Скидка, %<input id="sf-d" type="number" inputmode="numeric" min="1" max="${DISCOUNT_MAX}"`
    + ` value="${prize && prize.discount ? prize.discount : 25}"></label></div>`
    + '<p class="hint nx" id="sf-dh">Скидка на одну покупку обычных видео, действует 24 часа и применяется сама.</p>'
    + '<div class="two">'
    + '<label class="fld">Вес<input id="sf-w" type="number" inputmode="numeric" min="1" max="100"'
    + ` value="${prize ? prize.weight : 10}"></label>`
    + '<label class="fld">Вес для купленных попыток<input id="sf-p" type="number" inputmode="numeric" min="0" max="100"'
    + ` placeholder="как вес" value="${prize ? prize.paid_weight : ''}"></label></div>`
    + '<p class="hint nx">Купленная попытка выбирает приз по второму весу, игроки видят шанс по первому. 0 — с купленной попыткой не выпадает.</p>'
    + '<div class="chance" id="sf-c"></div><div class="hint nx" id="sf-h"></div><div class="err" id="sf-e" role="alert"></div>'
    + `<div class="acts"><button class="btn btn-primary" id="ss">Сохранить</button>${del}`
    + '<button class="btn btn-tertiary" id="sx">Закрыть</button></div></div>';
}

// opts: game (its prizes give the live chance), prize (null: a new one), onSave(body) and
// onDelete(), both promises; an ApiError shows its message in the sheet and keeps it open.
export function openSheet({ game, prize, onSave, onDelete }) {
  const ov = document.createElement('div');
  let kind; // the prize dropdown: set once the sheet is in the page
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', prize ? 'Сектор' : 'Новый сектор');
  // Only the sectors the archive can pay out count: the players' wheel hides the rest.
  const others = game.prizes.filter(p => p !== prize && p.active).reduce((s, p) => s + p.weight, 0);
  setHtml(ov, markup(game, prize));
  layer().appendChild(ov);
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });

  // The sector is out of the players' wheel while the archive has fewer videos than it gives.
  const inStock = () => kind.value !== 'videos' || num($('#sf-v', ov), 1) <= game.stock;
  const showChance = () => {
    const w = Math.min(WEIGHT_MAX, Math.max(1, num($('#sf-w', ov), 1))), hint = $('#sf-h', ov);
    if (!inStock()) {
      $('#sf-c', ov).textContent = 'Сейчас не выпадает';
      hint.textContent = `В архиве видео: ${game.stock}. Пока их меньше, игроки этот сектор не видят.`;
      return;
    }
    const percent = (w / (others + w) * 100).toFixed(1), shown = Number(percent);
    $('#sf-c', ov).textContent = `Шанс ≈ ${percent}% (вес ${w} из ${others + w})`;
    hint.textContent = !others ? ''
      : shown >= SKEW ? 'Сектор выпадает почти всегда, остальным почти ничего не достанется.'
        : shown < SKEW_RARE ? 'Сектор почти никогда не выпадет.' : '';
  };
  $('#sf-w', ov).oninput = showChance;
  $('#sf-v', ov).oninput = showChance;
  const showKind = k => {
    $('#sf-vl', ov).style.display = k === 'videos' ? '' : 'none';
    $('#sf-nl', ov).style.display = k === 'try' ? '' : 'none';
    $('#sf-dl', ov).style.display = k === 'discount' ? '' : 'none';
    $('#sf-dh', ov).style.display = k === 'discount' ? '' : 'none';
  };
  kind = mountSelect($('#sf-k', ov), {
    label: 'sf-kl',
    options: [{ value: 'videos', label: 'Видео' }, { value: 'try', label: '🎟 Попытка' }, { value: 'discount', label: '🏷 Скидка' }, { value: 'empty', label: 'Пусто' }],
    value: prize ? kindOf(prize) : 'videos',
    onChange: k => { showKind(k); showChance(); },
  });
  showKind(kind.value);
  showChance();
  const close = () => g.to(ov, { opacity: 0, duration: .2, onComplete: () => ov.remove() });
  const run = async job => {
    const all = ov.querySelectorAll('.btn');
    all.forEach(x => { x.disabled = true; });
    try {
      await job();
      SFX.coin();
      haptic.notify('success');
      close();
    } catch (e) {
      haptic.notify('error');
      $('#sf-e', ov).textContent = e instanceof ApiError ? e.message : 'Нет связи, попробуйте ещё раз';
      all.forEach(x => { x.disabled = false; });
    }
  };
  $('#sx', ov).onclick = close;
  $('#ss', ov).onclick = () => run(() => onSave(body(ov, prize, kind.value)));
  const sd = $('#sd', ov);
  if (sd) {
    sd.onclick = () => {
      if (!sd.dataset.sure) { sd.dataset.sure = 1; sd.textContent = 'Точно удалить?'; return; }
      run(onDelete);
    };
  }
}

const kindOf = p => (p.discount ? 'discount' : p.tries ? 'try' : p.videos ? 'videos' : 'empty');

// What changed: a new sector sends everything, an old one only what differs. A prize gives videos,
// tries or a discount, never two of them: the kind decides which of the numbers is sent.
function body(ov, prize, kind) {
  const next = {
    title: $('#sf-t', ov).value.trim(),
    videos: kind === 'videos' ? num($('#sf-v', ov), NaN) : 0,
    tries: kind === 'try' ? num($('#sf-n', ov), NaN) : 0,
    discount: kind === 'discount' ? num($('#sf-d', ov), NaN) : 0,
    weight: num($('#sf-w', ov), NaN),
    paid_weight: num($('#sf-p', ov), null), // empty on a new sector: the same as the weight
  };
  if (!prize) {
    return {
      videos: next.videos, tries: next.tries, discount: next.discount, weight: next.weight,
      ...(next.paid_weight === null ? {} : { paid_weight: next.paid_weight }),
      ...(next.title ? { title: next.title } : {}),
    };
  }
  const diff = {};
  if (next.videos !== prize.videos) diff.videos = next.videos;
  if (next.tries !== prize.tries) diff.tries = next.tries;
  if (next.discount !== (prize.discount || 0)) diff.discount = next.discount;
  if (next.weight !== prize.weight) diff.weight = next.weight;
  if (next.paid_weight !== null && next.paid_weight !== prize.paid_weight) diff.paid_weight = next.paid_weight;
  if (next.title !== (prize.title || '')) diff.title = next.title || null;
  return diff;
}
