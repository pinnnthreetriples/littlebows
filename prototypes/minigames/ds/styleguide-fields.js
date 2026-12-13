// The styleguide's part for the editor's components: every one with every state (idle, focus, filled, error, disabled, busy, pressed...).
// Called from styleguide.js with its own `row` (a titled line of cells) and `cell` (a thing with a caption).
import { put, lamp } from "../funnel/kit.js";
import { numberField, segmented, tabs, chip, meter, iconBtn } from "./fields.js";

const el = (tag, cls = "", html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
const KINDS = [
  { id: "videos", label: "Видео", icon: "ic_video" },
  { id: "tries", label: "Попытки", icon: "ic_ticket" },
  { id: "discount", label: "Скидка", icon: "ic_discount" },
  { id: "empty", label: "Пусто", icon: "ic_empty" },
];

export function editorParts({ row, cell }) {
  // the number field
  const fields = row(
    "Поле с числом: − и + по 44 px, число 17 px (iPhone не увеличивает страницу), пустое, с числом, в фокусе, с ошибкой, выключено, ждёт сервер",
    "sg-fields",
  );
  const demo = (label, mod, caption) => {
    const f = numberField({
      label,
      hint: caption === "пустое" ? "пусто" : "",
      min: 0,
      max: 100,
      value: caption === "пустое" ? null : 25,
      aria: label,
    });
    mod?.(f);
    fields.appendChild(cell(f.el, caption));
    return f;
  };
  demo("ЗВЁЗД", null, "пустое");
  demo("ЗВЁЗД", null, "с числом");
  const lit = demo("ВЕС", null, "в фокусе");
  demo("ВЕС", (f) => (f.set(250), f.input.dispatchEvent(new Event("input"))), "с ошибкой");
  demo("ВЕС", (f) => f.off(true), "выключено");
  demo("ВЕС", (f) => f.busy(true), "ждёт сервер");
  lit.input.focus({ preventScroll: true });
  // the compact number field: three side by side in a row
  const cmpRow = row("Поле с числом, компактное (compact): лунка 44 px без − и +, подпись внутри; три в ряд на 360 px", "sg-fields");
  const trio = el("div", "sg-trio");
  for (const [l, v] of [
    ["ПОПЫТОК", 1],
    ["ВЕС", 20],
    ["ПЛАТНЫЙ ВЕС", 0],
  ])
    trio.append(numberField({ label: l, min: 0, max: 100, value: v, aria: l, compact: true }).el);
  cmpRow.appendChild(cell(trio, ".fld.cmp ×3"));

  // the segmented choice
  const segs = row("Выбор одного из двух–четырёх: обычный, из двух, выключен, ждёт сервер", "sg-fields");
  const mk = (options, value) => segmented({ options, value, aria: "Выбор" });
  segs.append(cell(mk(KINDS, "tries").el, "четыре, выбран второй"), cell(mk(KINDS.slice(0, 2), "videos").el, "два"));
  const sOff = mk(KINDS, "empty");
  sOff.off(true);
  const sBusy = mk(KINDS, "videos");
  sBusy.busy(true);
  segs.append(cell(sOff.el, "выключен"), cell(sBusy.el, "ждёт сервер"));
  segs.append(cell(segmented({ options: KINDS, value: "tries", aria: "Выбор", compact: true }).el, "компактный (.seg.cmp): 40 px, поле нажатия 44"));

  // tabs
  const tb = row("Вкладки: открытая — золотое желе, закрытая — фиолетовая капсула", "sg-fields");
  tb.appendChild(
    cell(
      tabs({
        items: [
          { id: "a", text: "КОЛЕСО" },
          { id: "b", text: "КОМНАТА" },
        ],
        value: "a",
      }).el,
      "открыта первая (нажми — переключится)",
    ),
  );

  // round icon buttons
  const ib = row("Круглая кнопка: плюс, минус, вверх, вниз, убрать, шестерёнка; нажата, выключена, ждёт; малая: рисунок 36 px в поле нажатия 44 px");
  for (const k of ["inc", "dec", "up", "down", "rm"]) ib.appendChild(cell(iconBtn(k, { label: k }), `.ib.${k}`));
  ib.append(
    cell(iconBtn("gear", { gold: true, label: "Редактор" }), ".ib.gold.gear"),
    cell(iconBtn("inc", { gold: true, label: "Добавить" }), ".ib.gold.inc"),
  );
  const off = iconBtn("rm", { label: "x" });
  off.disabled = true;
  const wait = iconBtn("up", { label: "x" });
  wait.classList.add("busy");
  const press = iconBtn("down", { label: "x" });
  press.style.scale = "0.9";
  ib.append(cell(off, "выключена"), cell(wait, "ждёт"), cell(press, "нажата (scale .9)"), cell(iconBtn("rm", { sm: true, label: "x" }), ".sm"));

  // chips and the meter
  const ch = row("Метка со значением (пакет звёзд) и тонкая шкала шанса");
  const cBusy = chip(250, () => {});
  cBusy.classList.add("busy");
  const cOff = chip(500, () => {});
  cOff.classList.add("off");
  ch.append(
    cell(
      chip(100, () => {}),
      "обычная",
    ),
    cell(cBusy, "ждёт"),
    cell(cOff, "выключена"),
  );
  for (const [p, label] of [
    [0, "пустая (.zero)"],
    [0.35, "35%"],
    [1, "полная (.full)"],
  ]) {
    const m = meter(p);
    m.style.width = "130px";
    ch.appendChild(cell(m, label));
  }

  // the list row with every state, and the line that says something
  const rows = row("Строка списка (панель): обычная, ждёт сервер, отказ сервера, не в игре", "sg-fields");
  for (const [cls, label, say] of [
    ["", "обычная"],
    ["busy", "ждёт сервер"],
    ["err", "отказ: красная строка", "На колесе не больше 12 секторов"],
    ["off", "не в игре"],
  ]) {
    const r = el(
      "article",
      `lrow pnl ${cls}`,
      `<span class="lrow-lead lrow-n">3</span><div class="lrow-head"><div class="sg-chance"></div></div><div class="lrow-end"></div><div class="lrow-body"></div>` +
        (say ? `<p class="lrow-foot say err"></p>` : ""),
    );
    r.querySelector(".sg-chance").append(meter(0.4));
    r.querySelector(".lrow-end").append(iconBtn("rm", { label: "x" }));
    const f = numberField({ label: "ВЕС", min: 0, max: 100, value: 30, aria: "Вес" });
    r.querySelector(".lrow-body").append(f.el);
    if (say) r.querySelector(".say").textContent = say;
    rows.appendChild(cell(r, label));
  }
  const cmp = el(
    "article",
    "lrow cmp pnl",
    `<span class="lrow-lead lrow-n">3</span><div class="lrow-head"><div class="sg-chance"></div></div><div class="lrow-end"></div><div class="lrow-body sg-trio"></div>`,
  );
  cmp.querySelector(".sg-chance").append(meter(0.4));
  cmp.querySelector(".lrow-end").append(iconBtn("up", { sm: true, label: "x" }), iconBtn("rm", { sm: true, label: "x" }));
  cmp
    .querySelector(".lrow-body")
    .append(...["ВЕС", "ПЛАТНЫЙ ВЕС"].map((l) => numberField({ label: l, min: 0, max: 100, value: 10, aria: l, compact: true }).el));
  rows.appendChild(cell(cmp, "компактная (.lrow.cmp): головная строка 40 px, одна строка полей"));
  const lines = row("Строка-сообщение: .say и .say.err (в шторке тот же красный — .sheet .err)");
  lines.append(cell(el("p", "say", "Сохранено на сервере"), ".say"), cell(el("p", "say err", "Слишком щедрое колесо"), ".say.err"));
  const lamps = row("Кнопка-лампа ждёт сервер (.cta.off.wait): подпись дышит");
  const b = el("button", "sg-lamp");
  lamps.appendChild(cell(b, ".cta.off.wait"));
  lamp(b, "СОХРАНЯЮ", { size: 20 });
  b.classList.add("off", "wait");
  put(lamps.appendChild(el("span", "sg-num")), "12,5%", "gold", 15);
}
