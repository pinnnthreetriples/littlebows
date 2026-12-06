// The owner's editing of «Пробники» (✏️, admins only; served from a signed address like editor.js):
// «＋ Добавить пробник», ↑ ↓ ✏️ on every tile, the edit card. A video or a cover is not uploaded
// here: the bot asks for it in the chat (POST /api/admin/samples/wait). Every change answers with
// the whole list, and the page redraws from it. Texts are Russian: it is the owner's.
import * as api from './api.js';
import { ApiError } from './errors.js';
import { setCovered } from './fx.js';
import { SFX, haptic } from './sfx.js';
import { toast } from './modals.js';
import { $, esc, setHtml } from './ui.js';

const g = window.gsap;
const tg = window.Telegram && window.Telegram.WebApp;
const TITLE_MAX = 64, TEXT_MAX = 300; // as db/models/samples.py
const ASK = {
  new: ['Перешлите видео боту', 'Бот ждёт видео 15 минут и сделает из него черновик пробника. Подпись к видео станет названием.'],
  video: ['Перешлите видео боту', 'Бот ждёт видео 15 минут: оно заменит видео этого пробника.'],
  cover: ['Пришлите картинку боту', 'Бот ждёт картинку 15 минут: она станет обложкой этого пробника.'],
};

const failed = e => (e instanceof ApiError && e.message ? e.message : 'Нет связи, попробуйте ещё раз');

export const addButton = () => '<button class="smp-add" id="smp-add">＋ Добавить пробник</button>';

export const extra = (s, i, n) => (s.visible === false ? '<span class="smp-hd">Скрыт</span>' : '')
  + `<div class="smp-tl"><button class="smp-tb" data-mv="up" aria-label="Выше"${i ? '' : ' disabled'}>↑</button>`
  + `<button class="smp-tb" data-mv="down" aria-label="Ниже"${i < n - 1 ? '' : ' disabled'}>↓</button>`
  + `<button class="smp-tb" data-ed aria-label="Править «${esc(s.title)}»">✏️</button></div>`;

export function bind(el, shown, redraw) {
  $('#smp-add', el).onclick = () => ask('new', 0);
  el.querySelectorAll('.smp.off .smp-t').forEach(b => { b.setAttribute('aria-label', b.getAttribute('aria-label') + ', скрыт'); });
  el.querySelectorAll('.smp-tb').forEach(b => {
    b.onclick = async () => {
      const s = shown.find(x => x.id === +b.closest('.smp').dataset.id);
      if (b.hasAttribute('data-ed')) { open(s, redraw); return; }
      b.disabled = true;
      try { redraw(await api.admin.moveSample(s.id, b.dataset.mv)); } catch (e) { toast(failed(e)); b.disabled = false; }
    };
  });
}

// A bottom card on the dim overlay; close(then) removes it.
function card(label, markup) {
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', label);
  setHtml(ov, `<div class="pc sheet">${markup}</div>`);
  document.getElementById('layer').appendChild(ov);
  setCovered(true);
  g.from(ov, { opacity: 0, duration: .2 });
  g.from($('.pc', ov), { y: 24, opacity: 0, duration: .3, ease: 'power2.out' });
  let closing = false;
  const close = then => {
    if (closing) return;
    closing = true;
    g.to(ov, { opacity: 0, duration: .2, onComplete: () => { ov.remove(); setCovered(false); if (then) then(); } });
  };
  return { ov, close };
}

// The bot waits for the file; the card says where to send it and can close the Mini App.
async function ask(kind, id) {
  try { await api.admin.sampleWait(kind, id); } catch (e) { haptic.notify('error'); toast(failed(e)); return; }
  const [title, text] = ASK[kind];
  const { ov, close } = card(title, `<div class="pn">${title}</div><p class="sub">${text}</p>`
    + '<div class="acts"><button class="btn btn-primary" id="sa-go">Открыть чат с ботом</button>'
    + '<button class="btn btn-tertiary" id="sa-x">Закрыть</button></div>');
  haptic.notify('success');
  $('#sa-go', ov).onclick = () => close(() => { try { tg.close(); } catch (e) { /* not in Telegram */ } });
  $('#sa-x', ov).onclick = () => close();
}

export function open(s, redraw) {
  let shown = s.visible !== false;
  const { ov, close } = card('Пробник', '<div class="pn">✏️ Пробник</div>'
    + '<div class="acts"><button class="btn btn-secondary" id="se-v">Заменить видео</button>'
    + '<button class="btn btn-secondary" id="se-c">Обложка</button></div>'
    + `<label class="fld">Название<input id="se-t" maxlength="${TITLE_MAX}" autocomplete="off" value="${esc(s.title)}"></label>`
    + `<label class="fld">Описание<textarea id="se-d" maxlength="${TEXT_MAX}" rows="4">${esc(s.description || '')}</textarea></label>`
    + `<button class="rm" id="se-s" role="switch" aria-checked="${shown}"><span>Показывать игрокам</span><i class="sw${shown ? ' on' : ''}"></i></button>`
    + '<div class="err" id="se-e" role="alert"></div>'
    + '<div class="acts"><button class="btn btn-primary" id="se-ok">Сохранить</button>'
    + '<button class="btn btn-tertiary dng" id="se-del">🗑 Удалить пробник</button>'
    + '<button class="btn btn-tertiary" id="se-x">Закрыть</button></div>');
  const sw = $('#se-s', ov);
  sw.onclick = () => {
    shown = !shown;
    sw.setAttribute('aria-checked', String(shown));
    $('.sw', sw).classList.toggle('on', shown);
  };
  const run = async job => {
    const all = ov.querySelectorAll('.btn');
    all.forEach(x => { x.disabled = true; });
    try {
      const body = await job();
      SFX.coin();
      haptic.notify('success');
      close(() => redraw(body));
    } catch (e) {
      haptic.notify('error');
      $('#se-e', ov).textContent = failed(e);
      all.forEach(x => { x.disabled = false; });
    }
  };
  $('#se-v', ov).onclick = () => close(() => ask('video', s.id));
  $('#se-c', ov).onclick = () => close(() => ask('cover', s.id));
  $('#se-x', ov).onclick = () => close();
  $('#se-ok', ov).onclick = () => run(() => api.admin.editSample(s.id, {
    title: $('#se-t', ov).value.trim(), description: $('#se-d', ov).value.trim(), visible: shown,
  }));
  const del = $('#se-del', ov);
  del.onclick = () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Точно удалить? Нажмите ещё раз'; return; }
    run(() => api.admin.deleteSample(s.id));
  };
}
