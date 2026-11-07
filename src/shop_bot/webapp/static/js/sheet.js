// The edit sheet of one prize (a wheel sector), for the owner's editor. Texts are Russian: the
// editor is for the owner.
import { ApiError } from './errors.js';
import { mountSelect } from './select.js';
import { SFX, haptic } from './sfx.js';
import { $, esc, setHtml } from './ui.js';

const g = window.gsap;
const layer = () => document.getElementById('layer');
const TITLE_MAX = 40;

const num = (el, fallback) => (el.value.trim() === '' ? fallback : Number(el.value));

// opts: game (its prizes give the live chance), prize (null: a new one), onSave(body) and
// onDelete(), both promises; an ApiError shows its message in the sheet and keeps it open.
export function openSheet({ game, prize, onSave, onDelete }) {
  const ov = document.createElement('div'), isNew = !prize;
  let kind; // the prize dropdown: set once the sheet is in the page
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', isNew ? 'Новый сектор' : 'Сектор');
  const others = game.prizes.filter(p => p !== prize).reduce((s, p) => s + p.weight, 0);
  const del = isNew || game.prizes.length <= game.min_sectors ? '' : '<button class="btn btn-tertiary dng" id="sd">🗑 Удалить</button>';
  setHtml(ov, `<div class="pc sheet"><div class="pn">${isNew ? '➕ Новый сектор' : '✏️ Сектор'}</div>`
    + '<label class="fld">Название<input id="sf-t" maxlength="' + TITLE_MAX + '" autocomplete="off" placeholder="Пусто / N видео"'
    + ` value="${esc(prize ? prize.title || '' : '')}"></label>`
    + '<div class="two"><div class="fld"><span class="fl" id="sf-kl">Приз</span><div class="sel" id="sf-k"></div></div>'
    + '<label class="fld" id="sf-vl">Видео<input id="sf-v" type="number" inputmode="numeric" min="1" max="100"'
    + ` value="${prize && prize.videos ? prize.videos : 1}"></label>`
    + '<label class="fld" id="sf-nl">Попыток<input id="sf-n" type="number" inputmode="numeric" min="1" max="100"'
    + ` value="${prize && prize.tries ? prize.tries : 1}"></label></div>`
    + '<div class="two">'
    + '<label class="fld">Вес<input id="sf-w" type="number" inputmode="numeric" min="1" max="10000"'
    + ` value="${prize ? prize.weight : 10}"></label></div>`
    + '<div class="chance" id="sf-c"></div><div class="err" id="sf-e" role="alert"></div>'
    + `<div class="acts"><button class="btn btn-primary" id="ss">Сохранить</button>${del}`
    + '<button class="btn btn-tertiary" id="sx">Закрыть</button></div></div>');
  layer().appendChild(ov);
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });

  const showChance = () => {
    const w = Math.max(1, num($('#sf-w', ov), 1));
    $('#sf-c', ov).textContent = `Шанс ≈ ${(w / (others + w) * 100).toFixed(1)}% (вес ${w} из ${others + w})`;
  };
  showChance();
  $('#sf-w', ov).oninput = showChance;
  const showKind = k => {
    $('#sf-vl', ov).style.display = k === 'videos' ? '' : 'none';
    $('#sf-nl', ov).style.display = k === 'try' ? '' : 'none';
  };
  kind = mountSelect($('#sf-k', ov), {
    label: 'sf-kl',
    options: [{ value: 'videos', label: 'Видео' }, { value: 'try', label: '🎟 Попытка' }, { value: 'empty', label: 'Пусто' }],
    value: prize ? kindOf(prize) : 'videos',
    onChange: showKind,
  });
  showKind(kind.value);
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

const kindOf = p => (p.tries ? 'try' : p.videos ? 'videos' : 'empty');

// What changed: a new sector sends everything, an old one only what differs. A prize gives videos
// or tries, never both: the kind decides which of the two numbers is sent.
function body(ov, prize, kind) {
  const next = {
    title: $('#sf-t', ov).value.trim(),
    videos: kind === 'videos' ? num($('#sf-v', ov), NaN) : 0,
    tries: kind === 'try' ? num($('#sf-n', ov), NaN) : 0,
    weight: num($('#sf-w', ov), NaN),
  };
  if (!prize) return { videos: next.videos, tries: next.tries, weight: next.weight, ...(next.title ? { title: next.title } : {}) };
  const diff = {};
  if (next.videos !== prize.videos) diff.videos = next.videos;
  if (next.tries !== prize.tries) diff.tries = next.tries;
  if (next.weight !== prize.weight) diff.weight = next.weight;
  if (next.title !== (prize.title || '')) diff.title = next.title || null;
  return diff;
}
