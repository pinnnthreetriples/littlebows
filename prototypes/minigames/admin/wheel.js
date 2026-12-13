// The tab «КОЛЕСО»: the ordinary wheel's one shared prize pool. Every prize is a row that saves itself when a field is settled (a rollback and a
// red line when the server refuses), prizes with the same kind and amount share one sector. Rows, fields, the choice of kind, the meter and
// the buttons are components of the design system; this file only says what is in them and what a change calls.
import { D, E } from "../ds/tokens.js";
import { pic } from "../ds/webp.js";
import { gsap, $, put, small, intro, toast } from "../funnel/kit.js";
import { numberField, segmented, iconBtn, meter } from "../ds/fields.js";
import { ask } from "./confirm.js";
import { api, wording } from "./api.js";
import { pct } from "./fmt.js";

const A = "../art/",
  PRIZES = "/api/admin/prizes";
// the four kinds of a prize: exactly one is on. `def` is the amount a prize gets when it is switched to this kind
const KIND = {
  videos: { label: "Видео", icon: "ic_video", def: 1, max: 100, noun: "ВИДЕО" },
  tries: { label: "Попытки", icon: "ic_ticket", def: 1, max: 100, noun: "ПОПЫТОК" },
  discount: { label: "Скидка", icon: "ic_discount", def: 10, max: 90, noun: "СКИДКА, %" },
  empty: { label: "Пусто", icon: "ic_empty", def: 0, max: 0, noun: "" },
};
const kindOf = (p) => (p.videos ? "videos" : p.tries ? "tries" : p.discount ? "discount" : "empty");
const patchFor = (kind, n) => ({ videos: kind === "videos" ? n : 0, tries: kind === "tries" ? n : 0, discount: kind === "discount" ? n : 0 });
const el = (tag, cls, html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });

/** Builds the tab from the server's pool ({ prizes, sectors_max, min_sectors }). Returns { el, show }. */
export function buildWheel(first) {
  const root = el(
      "section",
      "ed-sec ed-wheel",
      `<div class="ed-hd"></div><p class="sub ed-count"></p><div class="ed-list"></div><div class="ed-add"></div><p class="say err" role="alert" hidden></p>`,
    ),
    list = $(".ed-list", root),
    note = $(".say", root),
    rows = new Map(),
    gone = ask({ title: "УБРАТЬ ПРИЗ?", no: "ОТМЕНА", yes: "УБРАТЬ" });
  let pool = first;
  put($(".ed-hd", root), "ПРИЗЫ КОЛЕСА", "gold", 16);

  function makeRow(p) {
    const root = el(
      "article",
      "lrow cmp pnl",
      `<span class="lrow-lead lrow-pic"><img alt=""></span><div class="lrow-head ed-ph"><span class="ed-pct"></span></div>
<div class="lrow-end"></div><div class="lrow-body"><div class="ed-kind"></div><div class="ed-fields ed-flow"></div></div><p class="lrow-foot say err" hidden></p>`,
    );
    const r = { el: root, p, m: meter(0), kind: "", foot: $(".lrow-foot", root), fields: $(".ed-fields", root) };
    const clear = () => {
      r.foot.hidden = true;
      root.classList.remove("err");
      update();
    };
    r.seg = segmented({
      aria: "Что выпадает",
      compact: true,
      value: kindOf(p),
      options: Object.entries(KIND).map(([id, k]) => ({ id, label: k.label, icon: k.icon })),
      onChange: (k) => commit(r, patchFor(k, KIND[k].def)),
    });
    r.weight = numberField({
      label: "ВЕС",
      compact: true,
      min: 1,
      max: 100,
      aria: "Вес приза",
      onInput: clear,
      onCommit: (n) => commit(r, { weight: n }),
    });
    r.paid = numberField({
      label: "ПЛАТНЫЙ ВЕС",
      compact: true,
      min: 0,
      max: 100,
      aria: "Вес приза за купленную попытку",
      onInput: (n) => {
        clear();
        r.paid.setHint(n === 0 ? "нет" : "");
      },
      onCommit: (n) => commit(r, { paid_weight: n }),
    });
    r.up = iconBtn("up", { sm: true, label: "Выше" });
    r.down = iconBtn("down", { sm: true, label: "Ниже" });
    r.rm = iconBtn("rm", { sm: true, label: "Убрать приз" });
    r.up.addEventListener("click", () => move(r, "up"));
    r.down.addEventListener("click", () => move(r, "down"));
    r.rm.addEventListener("click", () => gone.show("Приз пропадёт с колеса.", () => send(r, () => api("DELETE", `${PRIZES}/${r.p.id}`))));
    $(".ed-ph", root).append(r.m);
    $(".lrow-end", root).append(r.up, r.down, r.rm);
    $(".ed-kind", root).append(r.seg.el);
    r.busy = (on) => {
      root.classList.toggle("busy", on);
      for (const b of [r.up, r.down, r.rm]) b.disabled = on;
      r.seg.off(on);
    };
    r.fail = (msg) => {
      r.foot.textContent = msg;
      r.foot.hidden = false;
      root.classList.add("err");
    };
    return r;
  }

  /** puts a row in line with the server's prize: picture, name, kind, amount, weights */
  function paint(r) {
    const p = r.p,
      k = kindOf(p);
    $("img", r.el).src = pic(A, KIND[k].icon);
    r.el.setAttribute("aria-label", p.title || "Приз колеса");
    r.seg.set(k);
    if (r.kind !== k) {
      r.amount?.el.remove();
      r.amount =
        k === "empty"
          ? null
          : numberField({
              label: KIND[k].noun,
              compact: true,
              min: 1,
              max: KIND[k].max,
              aria: KIND[k].label,
              onInput: () => {
                r.foot.hidden = true;
                r.el.classList.remove("err");
                update();
              },
              onCommit: (n) => commit(r, patchFor(r.kind, n)),
            });
      if (r.amount) r.fields.prepend(r.amount.el);
      r.fields.append(r.weight.el, r.paid.el);
      r.kind = k;
    }
    // a field the owner is typing in is not overwritten by an answer about another row
    const sync = (f, v) => f && document.activeElement !== f.input && f.set(v);
    sync(r.amount, p[k]);
    sync(r.weight, p.weight);
    sync(r.paid, p.paid_weight);
    r.paid.setHint(p.paid_weight === 0 ? "нет" : "");
    r.el.classList.toggle("off", !p.active);
  }

  /** the chances follow what is typed in the weight fields, before anything is saved */
  function update() {
    const w = (r) => (r.p.active ? (r.weight.get() ?? r.p.weight) : 0),
      total = [...rows.values()].reduce((a, r) => a + w(r), 0);
    for (const r of rows.values()) {
      const share = total ? w(r) / total : 0;
      r.m.set(share);
      put($(".ed-pct", r.el), pct(share), "gold", 15, { fit: 74 });
    }
    const sectors = new Set(pool.prizes.map((p) => `${p.videos}/${p.tries}/${p.discount}`)).size;
    $(".ed-count", root).innerHTML = `Секторов: <b>${sectors}</b> из ${pool.sectors_max}`;
  }

  /** takes the pool the server answered with: rows are added, removed, reordered and repainted to match it */
  function apply(next) {
    pool = next;
    const ids = new Set(next.prizes.map((p) => p.id)),
      fresh = [];
    for (const [id, r] of rows)
      if (!ids.has(id)) {
        rows.delete(id);
        r.el.dataset.gone = "1"; // still fading out: not a place in the list any more
        gsap.to(r.el, { opacity: 0, scale: 0.95, duration: D.medium1, ease: E.in, onComplete: () => r.el.remove() });
      }
    next.prizes.forEach((p, i) => {
      let r = rows.get(p.id);
      if (!r) {
        r = makeRow(p);
        rows.set(p.id, r);
        fresh.push(r);
      }
      r.p = p;
      paint(r);
      r.up.disabled = i === 0;
      r.down.disabled = i === next.prizes.length - 1;
      const places = [...list.children].filter((c) => !c.dataset.gone);
      if (places[i] !== r.el) list.insertBefore(r.el, places[i] ?? null); // a row is moved only when it has to be: a focused field keeps its focus
    });
    update();
    return fresh;
  }

  // a change of one row: the row waits (its busy state stands for at least BUSY_MIN, so a quick answer is still seen), a word says it is saved,
  // and on a refusal the row goes back to what the server has and says why
  const BUSY_MIN = 300;
  async function send(r, call) {
    const t0 = performance.now();
    r.busy(true);
    r.foot.hidden = true;
    let ok = false;
    try {
      apply((await call()).pool);
      ok = true;
    } catch (e) {
      paint(r);
      update();
      r.fail(wording(e));
    } finally {
      await new Promise((go) => setTimeout(go, Math.max(0, BUSY_MIN - (performance.now() - t0))));
      r.busy(false);
    }
    if (ok) toast("Сохранено");
  }
  const commit = (r, patch) => send(r, () => api("PATCH", `${PRIZES}/${r.p.id}`, patch));
  async function move(r, direction) {
    await send(r, () => api("POST", `${PRIZES}/${r.p.id}/move`, { direction }));
    r.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const add = small("+ ПРИЗ", { kind: "jel gold", size: 15 });
  $(".ed-add", root).append(add);
  add.addEventListener("click", async () => {
    add.classList.add("off");
    note.hidden = true;
    try {
      const [row] = apply((await api("POST", PRIZES, { videos: 1, weight: 10 })).pool);
      if (row) {
        intro(gsap.from(row.el, { y: 24, opacity: 0, scale: 0.94, duration: D.long1, ease: E.pop }));
        row.el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    } catch (e) {
      note.textContent = wording(e);
      note.hidden = false;
    } finally {
      add.classList.remove("off");
    }
  });

  apply(first);
  return { el: root };
}
