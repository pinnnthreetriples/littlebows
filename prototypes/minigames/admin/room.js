// The tab «КОМНАТА»: the star wheel of the secret room. The owner edits the sectors (stars and weight), the price of a spin and the
// star packs, sees the chance of every sector and the average win of a key, and saves everything at once (PUT /api/admin/room).
// Nothing here has a look of its own: rows, fields, chips, the meter and the buttons are components of the design system.
import { D, E } from "../ds/tokens.js";
import { gsap, $, put, small, lamp, toast, TOAST_RISE, intro } from "../funnel/kit.js";
import { numberField, iconBtn, meter, chip } from "../ds/fields.js";
import { ask } from "./confirm.js";
import { api, wording } from "./api.js";
import { pct, one } from "./fmt.js";

const el = (tag, cls, html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });

/** Builds the tab from the server's answer ({ sectors, spin_price, packs, limits }). Returns { el, show, dirty }. */
export function buildRoom(state) {
  const L = state.limits;
  const root = el(
    "section",
    "ed-sec ed-room",
    `<div class="ed-hd"></div><p class="sub ed-count"></p><div class="ed-list"></div><div class="ed-add"></div>
<section class="pnl shadow ed-card"><div class="ed-hd"></div><div class="ed-price"></div></section>
<section class="pnl shadow ed-card"><div class="ed-hd"></div><div class="chips"></div><div class="ed-addrow"></div></section>
<section class="pnl solid shadow ed-dock"><p class="sub ed-avg"></p><p class="say err" role="alert" hidden></p><button class="cta ed-save"></button></section>`,
  );
  const list = $(".ed-list", root),
    note = $(".say", root),
    save = $(".ed-save", root),
    dock = $(".ed-dock", root);
  const [h0, h1, h2] = root.querySelectorAll(".ed-hd");
  put(h0, "СЕКТОРЫ КОМНАТЫ", "gold", 16);
  put(h1, "ВРАЩЕНИЕ", "gold", 16);
  put(h2, "ПАКЕТЫ ЗВЁЗД", "gold", 16);
  let saved = "",
    saving = false,
    ready = false,
    packs = [...state.packs];
  const rows = [],
    cut = ask({ title: "УБРАТЬ СЕКТОР?", no: "ОТМЕНА", yes: "УБРАТЬ" });

  // ---- the sectors ----------------------------------------------------------------------------------------------------
  function makeRow(s) {
    const row = el(
      "article",
      "lrow cmp pnl",
      `<span class="lrow-lead lrow-n"></span><div class="lrow-head ed-chance"><span class="ed-pct"></span></div><div class="lrow-end"></div>
<div class="lrow-body ed-fields"></div>`,
    );
    const r = { el: row, m: meter(0), n: $(".lrow-n", row) },
      onInput = () => update();
    r.stars = numberField({
      label: "ЗВЁЗД",
      hint: s.stars === 0 ? "пусто" : "",
      min: 0,
      max: L.stars_max,
      value: s.stars,
      aria: "Звёзд в секторе",
      onInput,
    });
    r.weight = numberField({ label: "ВЕС", min: 0, max: L.weight_max, value: s.weight, aria: "Вес сектора", onInput });
    r.rm = iconBtn("rm", { label: "Убрать сектор" });
    r.rm.addEventListener("click", () => {
      const n = r.stars.get();
      if (n)
        cut.show(`В секторе ${n} звёзд. Убрать его?`, () => remove(r)); // an empty sector goes without asking
      else remove(r);
    });
    $(".ed-chance", row).prepend(r.m);
    $(".lrow-end", row).append(r.rm);
    $(".ed-fields", row).append(r.stars.el, r.weight.el);
    return r;
  }
  function remove(r) {
    if (rows.length <= L.sectors_min) return;
    rows.splice(rows.indexOf(r), 1);
    gsap.to(r.el, { opacity: 0, scale: 0.95, duration: D.medium1, ease: E.in, onComplete: () => r.el.remove() });
    update();
  }
  const add = small("+ СЕКТОР", { kind: "jel gold", size: 15 });
  $(".ed-add", root).append(add);
  add.addEventListener("click", () => {
    if (rows.length >= L.sectors_max) return;
    const r = makeRow({ stars: 10, weight: 10 });
    rows.push(r);
    list.append(r.el);
    intro(gsap.from(r.el, { y: 24, opacity: 0, scale: 0.94, duration: D.long1, ease: E.pop }));
    update();
    r.el.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  for (const s of state.sectors) {
    const r = makeRow(s);
    rows.push(r);
    list.append(r.el);
  }

  // ---- the price of a spin ----------------------------------------------------------------------------------------------
  const price = numberField({
    label: "ЦЕНА, ЗВЁЗД",
    hint: "за одно вращение",
    min: 1,
    max: L.price_max,
    value: state.spin_price,
    aria: "Цена вращения",
    onInput: () => update(),
  });
  $(".ed-price", root).append(price.el);

  // ---- the packs --------------------------------------------------------------------------------------------------------
  const chips = $(".chips", root),
    box = $(".ed-addrow", root),
    plus = iconBtn("inc", { gold: true, label: "Добавить пакет" }),
    pack = numberField({ label: "НОВЫЙ ПАКЕТ", hint: "звёзд", min: 1, max: L.pack_max, placeholder: "100", aria: "Новый пакет звёзд" });
  box.append(pack.el, plus);
  function drawChips(fresh) {
    chips.replaceChildren(...packs.map((n) => chip(n, () => dropPack(n))));
    for (const c of chips.children) $(".ib", c).disabled = packs.length <= 1;
    if (fresh)
      intro(
        gsap.from(
          [...chips.children].find((c) => c.firstChild.textContent === String(fresh)),
          { scale: 0.4, duration: D.long2, ease: E.popStrong },
        ),
      );
    update();
  }
  function dropPack(n) {
    packs = packs.filter((v) => v !== n);
    drawChips();
  }
  function addPack() {
    const n = pack.get();
    if (n === null) return pack.fail(pack.input.value === "" ? "Введите число" : `От 1 до ${L.pack_max}`);
    if (packs.includes(n)) return pack.fail("Такой пакет уже есть");
    if (packs.length >= L.packs_max) return pack.fail(`Не больше ${L.packs_max} пакетов`);
    packs = [...packs, n].sort((a, b) => a - b);
    pack.set(null);
    drawChips(n);
  }
  plus.addEventListener("click", addPack);
  pack.input.addEventListener("keydown", (e) => e.key === "Enter" && addPack());

  // ---- what is shown and what can be pressed, recomputed on every change ------------------------------------------------
  const snapshot = () => ({ sectors: rows.map((r) => ({ stars: r.stars.get(), weight: r.weight.get() })), spin_price: price.get(), packs });
  function update() {
    const s = snapshot(),
      total = s.sectors.reduce((a, x) => a + (x.weight ?? 0), 0);
    let avg = 0;
    rows.forEach((r, i) => {
      const w = s.sectors[i].weight ?? 0,
        share = total ? w / total : 0;
      avg += (s.sectors[i].stars ?? 0) * share;
      r.n.textContent = String(i + 1);
      r.m.set(share);
      put($(".ed-pct", r.el), pct(share), "gold", 15, { fit: 74 });
      r.stars.setHint(s.sectors[i].stars === 0 ? "пусто" : "");
      r.rm.disabled = rows.length <= L.sectors_min;
    });
    $(".ed-count", root).innerHTML = `Секторов: <b>${rows.length}</b> из ${L.sectors_max}`;
    add.classList.toggle("off", rows.length >= L.sectors_max);
    add.disabled = rows.length >= L.sectors_max;
    $(".ed-avg", root).innerHTML = `В среднем за ключ: <b>${one(avg)}</b> звёзд`;
    const valid = s.sectors.every((x) => x.stars !== null && x.weight !== null) && total > 0 && s.spin_price !== null;
    save.classList.toggle("off", !(valid && dirty() && !saving));
    return s;
  }
  const dirty = () => JSON.stringify(snapshot()) !== saved;

  // ---- saving: everything at once; the server's text stands in the red line as it came ----------------------------------
  const label = (t) => put($(":scope > span", save), t, "btnGreen", 20, { fit: save.offsetWidth * 0.64 });
  save.addEventListener("click", async () => {
    if (saving || save.classList.contains("off")) return;
    const body = snapshot();
    saving = true;
    note.hidden = true;
    save.classList.add("off", "wait");
    label("СОХРАНЯЮ");
    try {
      const r = await api("PUT", "/api/admin/room", body);
      applyServer(r);
      // the toast stands 8 px above the dock wherever the dock is now (floating at the bottom, or in the flow at the end of the page)
      document.body.style.setProperty("--toast-lift", `${innerHeight - dock.getBoundingClientRect().top + 8 - 24 - TOAST_RISE}px`);
      toast("Сохранено");
    } catch (e) {
      note.textContent = wording(e);
      note.hidden = false;
    } finally {
      saving = false;
      save.classList.remove("wait");
      label("СОХРАНИТЬ");
      update();
    }
  });
  /** takes the server's answer as the saved state (it may have normalised something): the rows follow it */
  function applyServer(r) {
    rows.forEach((x, i) => {
      if (!r.sectors[i]) return;
      x.stars.set(r.sectors[i].stars);
      x.weight.set(r.sectors[i].weight);
    });
    price.set(r.spin_price);
    packs = [...r.packs];
    drawChips();
    saved = JSON.stringify(snapshot());
  }

  drawChips();
  saved = JSON.stringify(snapshot());
  update();
  return {
    el: root,
    dirty,
    /** the tab came into view: its lamp button measures itself only now (a hidden tab has no width) */
    show() {
      if (ready) return;
      ready = true;
      lamp(save, "СОХРАНИТЬ", { size: 20 });
    },
  };
}
