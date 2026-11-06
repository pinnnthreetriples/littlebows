// Mines 5x5: the player opens 3 tiles; the server says how many of them are gems.
import { burst, flash, RM } from '../fx.js';
import { SFX, haptic } from '../sfx.js';
import { ICON } from '../art.js';
import { RAR, center, setHtml } from '../ui.js';
import { T } from '../i18n.js';

const g = window.gsap;

function flip(t, gem, mine) {
  const b = t.querySelector('.b');
  b.className = 'b' + (gem ? '' : ' bomb');
  setHtml(b, gem ? ICON.gem : ICON.bomb);
  g.to(t.querySelector('.in'), { rotationY: 180, duration: mine ? .6 : .4, ease: mine ? 'back.out(1.7)' : 'power2.out' });
  if (mine) g.fromTo(t, { scale: 1.16 }, { scale: 1, duration: .6, ease: 'elastic.out(1,.4)', delay: .25 });
  else g.to(t, { opacity: .4, scale: .9, delay: .3, duration: .3 });
}

export function mount(stage, ctx) {
  setHtml(stage, `<div class="lad">${RAR.map((r, i) =>
    `<div style="--c:${r.c}" class="${i === 0 ? 'on' : ''} ${i === 2 ? 'ep' : ''}">${r.n}</div>`).join('')}</div>`
    + `<div class="mg">${[...Array(25)].map((_, i) =>
      `<button class="tile" data-i="${i}" aria-label="${T('Клетка {n}', { n: i + 1 })}"><div class="in"><div class="f">${ICON.q}</div><div class="b"></div></div></button>`).join('')}</div>`);
  const mg = stage.querySelector('.mg'), lad = stage.querySelector('.lad');
  if (!RM) g.from(mg.children, { scale: 0, opacity: 0, stagger: { each: .025, from: 'center', grid: [5, 5] }, duration: .5, ease: 'back.out(2)' });
  let seq = null, picks = 0, gems = 0, done = null;

  mg.onclick = e => {
    const t = e.target.closest('.tile');
    if (!t || !seq || t.dataset.o || picks >= 3) return;
    t.dataset.o = 1;
    const gem = seq[picks++];
    flip(t, gem, true);
    const [px, py] = center(t);
    if (gem) {
      gems++;
      SFX.gem(gems);
      haptic.impact('medium');
      const L = lad.children[gems];
      L.classList.add('on');
      g.fromTo(L, { scale: 1.3 }, { scale: 1, duration: .6, ease: 'back.out(3)' });
      setTimeout(() => burst(px, py, ['#7df9ff', '#ffffff', '#b65cff'], 34, 5), 200);
    } else {
      setTimeout(() => {
        SFX.boom();
        haptic.impact('heavy');
        g.fromTo(mg, { x: -9, y: 4 }, { x: 0, y: 0, duration: .7, ease: 'elastic.out(1,.2)' });
        flash(.22, .35);
        burst(px, py, ['#ff5a1f', '#ffb21f', '#ff2d55', '#555'], 60, 8);
      }, 220);
    }
    ctx.hint(picks < 3 ? T('Осталось открыть: {n}', { n: 3 - picks }) : T('Раскрываем поле…'));
    if (picks === 3) {
      seq = null;
      setTimeout(() => {
        const rest = [...mg.children].filter(x => !x.dataset.o);
        const bombs = new Set(rest.map((_, i) => i).sort(() => Math.random() - .5).slice(0, 5));
        rest.forEach((x, i) => setTimeout(() => flip(x, !bombs.has(i), false), i * 28));
        setTimeout(done, rest.length * 28 + 600);
      }, 650);
    }
  };

  return {
    onTier() {},
    run(res) {
      return new Promise(resolve => {
        done = resolve;
        const n = Math.max(0, Math.min(3, res.params.gems | 0));
        const order = [0, 1, 2].sort(() => Math.random() - .5), s = [0, 0, 0];
        for (let j = 0; j < n; j++) s[order[j]] = 1;
        seq = s;
        picks = 0;
        gems = 0;
        ctx.hint(T('Осталось открыть: {n}', { n: 3 }));
        ctx.cta.disabled = false;
        ctx.cta.className = 'btn btn-secondary';
        ctx.cta.textContent = T('Выбирайте клетки на поле');
        if (!RM) g.fromTo(mg.querySelectorAll('.f'), { filter: 'brightness(1.6)' }, { filter: 'brightness(1)', stagger: { each: .02, from: 'random' }, duration: .5 });
      });
    },
    destroy() { done = null; seq = null; g.killTweensOf(mg.querySelectorAll('*')); },
  };
}
