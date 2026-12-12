// The dropdown of the Mini App: the one way to pick a value from a short list. The browser's own
// select element opens the system's grey menu, so it is never used (tests/architecture/test_miniapp_design.py).
// Styles: `.sel` in css/components.css; rules: webapp/DESIGN.md.
import { esc, setHtml } from './ui.js';

let seq = 0;

// host: an empty element with class `sel`. opts: options [{ value, label }], value (one of them),
// label (the id of the element that names the field), onChange(value). Returns { value } to read
// or set the choice.
export function mountSelect(host, { options, value, label, onChange }) {
  const id = 'sel' + (++seq);
  let current = options.some(o => o.value === value) ? value : options[0].value;
  let active = -1;

  setHtml(host, `<button type="button" class="sel-btn" role="combobox" aria-haspopup="listbox" aria-expanded="false"`
    + ` aria-controls="${id}"${label ? ` aria-labelledby="${label}"` : ''}><span class="sel-v"></span><i class="sel-cv"></i></button>`
    + `<ul class="sel-list" id="${id}" role="listbox" hidden>`
    + options.map((o, i) => `<li class="sel-o" id="${id}-${i}" role="option" data-i="${i}">${esc(o.label)}</li>`).join('')
    + '</ul>');
  const btn = host.querySelector('.sel-btn'), list = host.querySelector('.sel-list');
  const items = [...list.children];
  const isOpen = () => !list.hidden;

  const paint = () => {
    const at = options.findIndex(o => o.value === current);
    btn.querySelector('.sel-v').textContent = options[at].label;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
  };
  const mark = i => {
    active = i;
    items.forEach((li, k) => li.classList.toggle('act', k === i));
    if (i >= 0) {
      btn.setAttribute('aria-activedescendant', items[i].id);
      items[i].scrollIntoView({ block: 'nearest' });
    } else btn.removeAttribute('aria-activedescendant');
  };
  const away = e => {
    if (!host.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
    if (!host.contains(e.target)) close();
  };
  const open = () => {
    list.hidden = false;
    host.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    mark(options.findIndex(o => o.value === current));
    document.addEventListener('pointerdown', away, true);
  };
  function close() {
    list.hidden = true;
    host.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    mark(-1);
    document.removeEventListener('pointerdown', away, true);
  }
  const pick = i => {
    close();
    if (options[i].value === current) return;
    current = options[i].value;
    paint();
    if (onChange) onChange(current);
  };

  btn.onclick = () => (isOpen() ? close() : open());
  items.forEach((li, i) => {
    li.onpointerdown = e => e.preventDefault(); // the button keeps the focus
    li.onclick = () => pick(i);
    li.onpointermove = () => { if (active !== i) mark(i); };
  });
  btn.onkeydown = e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      if (!isOpen()) open();
      else mark((active + step + items.length) % items.length);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      if (!isOpen()) open();
      mark(e.key === 'Home' ? 0 : items.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen()) open();
      else pick(active < 0 ? 0 : active);
    } else if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab' && isOpen()) close();
  };
  paint();

  return {
    get value() { return current; },
    set value(v) { if (options.some(o => o.value === v)) { current = v; paint(); } },
  };
}
