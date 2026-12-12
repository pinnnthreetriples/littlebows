// «Сценарии новичков» of the owner's editor: a card per scenario. A scenario nobody played is edited
// in place: its steps are chips (a dropdown each, ← → to move, × to remove), checked live by the
// rules of services/games/scenario_rules.py; the server checks them again. A played one is only
// copied and switched. Every change answers with all the scenarios ({scenarios}).
import * as api from './api.js';
import { $, esc, setHtml } from './ui.js';
import { toast } from './modals.js';
import { mountSelect } from './select.js';

const LABELS = { try1: '+1', try3: '+3', empty: 'пусто', video: '🎬' };
const OPTIONS = Object.entries(LABELS).map(([value, label]) => ({ value, label }));
const GIVES = { try1: 1, try3: 3 };
const MIN = 2, MAX = 8, TITLE_MAX = 64;

// The step (from 1) before which the newbie has no try left, as scenario_rules.no_tries_at(); 0: none.
const noTriesAt = steps => {
  let left = 1;
  for (let i = 0; i < steps.length; i++) {
    if (left < 1) return i + 1;
    left += (GIVES[steps[i]] || 0) - 1;
  }
  return 0;
};

// The same checks, in the same order and words, as scenario_rules.problem() and checked_title().
export function problem(title, steps) {
  if (steps.length < MIN || steps.length > MAX) return `Шагов должно быть от ${MIN} до ${MAX}.`;
  if (steps.filter(s => s === 'video').length !== 1 || steps[steps.length - 1] !== 'video') return 'Видео — ровно один шаг, последний.';
  const at = noTriesAt(steps);
  if (at) return `На шаге ${at} у игрока не останется попыток.`;
  const name = title.trim();  // counted by characters, as Python's len()
  return name && [...name].length <= TITLE_MAX ? '' : `Название — от 1 до ${TITLE_MAX} символов.`;
}

const line = steps => steps.map(s => LABELS[s] || s).join(' → ');
const stats = s => (s.started
  ? `Начали ${s.started} · Видео ${s.finished} (${Math.round(100 * s.finished / s.started)}%)`
  : 'Ещё никто не начинал');

const chip = (id, step, i, n, bad) => `<div class="stp${step === 'video' ? ' v' : ''}${bad ? ' bad' : ''}" data-i="${i}"><div class="sel" id="stp-${id}-${i}"></div>`
  + `<div class="stp-c"><button data-mv="-1" aria-label="Шаг ${i + 1} левее"${i ? '' : ' disabled'}>←</button>`
  + `<button data-rm aria-label="Убрать шаг ${i + 1}"${n > 1 ? '' : ' disabled'}>×</button>`
  + `<button data-mv="1" aria-label="Шаг ${i + 1} правее"${i < n - 1 ? '' : ' disabled'}>→</button></div></div>`;

const changed = (s, d) => d.title.trim() !== s.title || d.steps.join() !== s.steps.join();

// A scenario nobody played: its name and steps as the draft `d` has them.
const editable = (s, d, asked) => {
  const error = problem(d.title, d.steps), bad = noTriesAt(d.steps) - 1;
  return `<label class="fld">Название<input data-title value="${esc(d.title)}"></label>`
    + `<span class="fl" id="stp-l${s.id}">Шаги по порядку</span>`
    + `<div class="stps" role="group" aria-labelledby="stp-l${s.id}">${d.steps.map((st, i) => chip(s.id, st, i, d.steps.length, i === bad)).join('')}`
    + `<button class="stp-add" data-add aria-label="Добавить шаг"${d.steps.length < MAX ? '' : ' disabled'}>+ шаг</button></div>`
    + `<p class="err" role="status">${esc(error)}</p>`
    + `<button class="btn btn-secondary" data-save${error || !changed(s, d) ? ' disabled' : ''}>Сохранить</button>`
    + '<div class="two"><button class="btn btn-tertiary" data-copy>Копировать</button>'
    + `<button class="btn btn-tertiary dng" data-del>${asked ? 'Точно удалить?' : 'Удалить'}</button></div>`;
};
const locked = s => `<p class="em"><b>${esc(line(s.steps))}</b></p><p class="em">${stats(s)}</p>`
  + '<div class="two"><button class="btn btn-tertiary" data-copy>Копировать</button>'
  + '<p class="hint sc-lock">🔒 есть статистика</p></div>';
const card = (s, d, asked) => `<div class="sc" data-s="${s.id}"><div class="eh"><h3>${esc(s.title)}</h3>`
  + `<button class="sw-row" data-en role="switch" aria-checked="${s.enabled}" aria-label="Сценарий включён"><i class="sw${s.enabled ? ' on' : ''}"></i></button></div>`
  + (s.locked ? locked(s) : `<p class="em">${stats(s)}</p>${editable(s, d, asked)}`) + '</div>';

// The steps after a tap on «+ шаг» or a chip's ← × → (the chip at `i`); null: none of those.
function stepsAfter(target, steps, i) {
  const mv = target.closest('[data-mv]');
  if (target.closest('[data-add]')) return steps.at(-1) === 'video' ? [...steps.slice(0, -1), 'try1', 'video'] : [...steps, 'try1'];
  if (target.closest('[data-rm]')) return steps.filter((_, k) => k !== i);
  if (!mv) return null;
  const out = [...steps], j = i + +mv.dataset.mv;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// The section's controller: `save(job)` sends a change and redraws the editor from the answer.
export function scenarios({ save, fail }) {
  const drafts = new Map(); // id -> { title, steps }: unsaved edits survive a redraw of the editor
  let list = [], box = null, asked = 0; // asked: the scenario whose «Удалить» waits for a second tap
  const draftOf = s => drafts.get(s.id) || { title: s.title, steps: [...s.steps] };
  const send = (job, done) => save(job).then(() => { if (done) toast(done); }).catch(fail);

  function paint() {
    if (!box || !box.isConnected) return;
    setHtml(box, '<div class="eh"><h3>Сценарии новичков</h3></div>'
      + list.map(s => card(s, draftOf(s), asked === s.id)).join('')
      + '<button class="btn btn-secondary" data-new>➕ Новый сценарий</button>');
    list.filter(s => !s.locked).forEach(s => {
      const d = draftOf(s), at = $(`[data-s="${s.id}"]`, box);
      d.steps.forEach((step, i) => mountSelect($(`#stp-${s.id}-${i}`, at), {
        options: OPTIONS, value: step, label: `stp-l${s.id}`,
        onChange: v => { d.steps[i] = v; drafts.set(s.id, d); paint(); },
      }));
    });
  }
  // A tap that goes to the server: [job, the toast after it]; null when the tap is not one.
  function request(target, s, d) {
    if (target.closest('[data-en]')) return [() => api.admin.editScenario(s.id, { enabled: !s.enabled })];
    if (target.closest('[data-copy]')) return [() => api.admin.copyScenario(s.id), 'Копия добавлена, она выключена'];
    if (target.closest('[data-save]')) {
      const body = { title: d.title.trim(), steps: d.steps };
      return [() => api.admin.editScenario(s.id, body).then(a => { drafts.delete(s.id); return a; }), 'Сценарий сохранён'];
    }
    if (target.closest('[data-del]') && asked === s.id) return [() => api.admin.deleteScenario(s.id), 'Сценарий удалён'];
    return null;
  }

  return {
    // Draws the section into `el` (an empty element of the editor) from the editor's state.
    render(el, scenarioList) {
      box = el;
      list = scenarioList || [];
      const ids = new Set(list.map(s => s.id));
      [...drafts.keys()].forEach(id => { if (!ids.has(id)) drafts.delete(id); });
      paint();
    },
    input(e) {
      const field = e.target.closest('[data-title]'), at = field && e.target.closest('[data-s]');
      if (!at) return;
      const s = list.find(x => x.id === +at.dataset.s), d = draftOf(s);
      d.title = field.value;
      drafts.set(s.id, d);
      const error = problem(d.title, d.steps);
      $('.err', at).textContent = error;
      $('[data-save]', at).disabled = Boolean(error) || !changed(s, d);
    },
    // A click inside the section; false when it is not this section's.
    click(e) {
      if (!box || !box.contains(e.target)) return false;
      if (e.target.closest('[data-new]')) {
        send(() => api.admin.addScenario({ title: 'Новый сценарий', steps: ['try1', 'video'] }), 'Сценарий добавлен, он выключен');
        return true;
      }
      const at = e.target.closest('[data-s]'), s = at && list.find(x => x.id === +at.dataset.s);
      if (!s) return true;
      const d = draftOf(s), sent = request(e.target, s, d);
      const steps = sent ? null : stepsAfter(e.target, d.steps, +(e.target.closest('[data-i]') || at).dataset.i);
      const tapped = e.target.closest('[data-del]') ? s.id : 0;
      if (sent) send(...sent);
      else if (steps) drafts.set(s.id, { ...d, steps });
      if (asked !== tapped || steps) { asked = tapped; paint(); }
      return true;
    },
  };
}
