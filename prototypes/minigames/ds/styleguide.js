// The styleguide: one live page that shows every token, every standard movement and every component with its states.
// Nothing here is drawn by hand — each section asks the design system for what it has, so the page cannot go stale.
import { D, E, color } from "./tokens.js";
import { gsap, DPR } from "./env.js";
import { motion, EFFECTS, curve } from "./motion.js";
import * as fly from "./particles.js";
import { GRADE, TURBO } from "./shows.js";
import { rig, ribbon, lamp, small, qmark, bar, put } from "../funnel/kit.js";

const sg = document.getElementById("sg"),
  nav = document.getElementById("nav");
const el = (tag, cls = "", html = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
function section(id, title, lead) {
  const s = el("section", "", `<h2>${title}</h2><p class="lead">${lead}</p>`);
  s.id = id;
  sg.appendChild(s);
  nav.appendChild(Object.assign(el("a", "", title), { href: `#${id}` }));
  return s;
}

// ---- 1. colours: read straight from tokens.css ---------------------------------------------------------------
const tokens = [];
for (const sheet of document.styleSheets) {
  if (!sheet.href || !sheet.href.endsWith("/tokens.css")) continue;
  for (const rule of sheet.cssRules)
    if (rule.selectorText === ":root") for (const name of rule.style) tokens.push([name, rule.style.getPropertyValue(name).trim()]);
}
{
  const s = section("colours", "Цвета", "Вся палитра игр. Цвет меняется в одном файле — и меняется везде. Первый номер в семье самый светлый.");
  const FAMILY = {
    gold: "Золото: награды, рамки, лампы",
    yellow: "Бледные блики",
    orange: "Жар: огонь, турбо",
    red: "Ленты, рубины",
    pink: "Розовые секторы",
    violet: "Основа: панели, кнопки",
    ink: "Самые тёмные: обводки, тени",
    blue: "Синие секторы, видео",
    green: "Успех, главная кнопка",
    white: "Белый и чёрный",
    black: "",
  };
  const palette = tokens.filter(([n, v]) => /^\d+ \d+ \d+$/.test(v));
  const families = [...new Set(palette.map(([n]) => n.slice(2).split("-")[0]))];
  for (const f of families) {
    if (f === "black") continue;
    const box = el("div", "sg-fam", `<h3>${FAMILY[f] || f}</h3>`),
      grid = el("div", "sg-grid");
    for (const [n] of palette.filter(([n]) => n.slice(2).split("-")[0] === f || (f === "white" && n === "--black"))) {
      const c = el("div", "sg-card", `<div class="sg-sw"></div><small>${n.slice(2)}</small>`);
      c.style.setProperty("--c", `var(${n})`);
      grid.appendChild(c);
    }
    box.appendChild(grid);
    s.appendChild(box);
  }
  const roles = tokens.filter(([n, v]) => v.startsWith("var(--") && !n.startsWith("--t-"));
  const grid = el("div", "sg-grid");
  for (const [n, v] of roles) {
    const c = el("div", "sg-card", `<div class="sg-sw"></div><b>${n.slice(2)}</b><small>= ${v.slice(6, -1)}</small>`);
    c.style.setProperty("--c", `var(${n})`);
    grid.appendChild(c);
  }
  s.append(el("h3", "", "Роли: для чего цвет"), grid);
}

// ---- 2. time ------------------------------------------------------------------------------------------------
{
  const s = section(
    "time",
    "Время",
    "Любое действие длится один из 16 шагов. Фоновые движения (дыхание, покачивание) — отдельная шкала из 12 шагов. Нажми на строку — шарик пройдёт путь за это время.",
  );
  const GROUP = {
    short: "мгновенно: ответ на палец",
    medium: "быстро: кнопки, строки",
    long: "плавно: карточки, окна",
    xlong: "весомо: приземления, шоу",
    loop: "фон: дыхание, лампы",
  };
  let last = "";
  for (const [name, sec] of Object.entries(D)) {
    const g = name.replace(/\d+$/, "");
    if (g !== last) s.appendChild(el("h3", "", GROUP[g]));
    last = g;
    const row = el(
      "div",
      "sg-row",
      `<code>${name}</code><span>${sec < 1.1 ? `${Math.round(sec * 1000)} мс` : `${sec} с`}</span><div class="sg-track"><i class="sg-dot"></i></div>`,
    );
    const dot = row.querySelector(".sg-dot"),
      track = row.querySelector(".sg-track");
    row.onclick = () => gsap.fromTo(dot, { x: 0 }, { x: track.clientWidth - 18, duration: sec, ease: E.inOut });
    s.appendChild(row);
  }
}

// ---- 3. curves ----------------------------------------------------------------------------------------------
{
  const s = section(
    "curves",
    "Кривые",
    "Как именно движется вещь. Появляется — с замедлением, уходит — с ускорением, «пружины» перелетают и возвращаются. Нажми — посмотри.",
  );
  const USE = {
    out: "появление",
    outStrong: "появление, резче",
    in: "уход",
    inStrong: "уход, резче; удар",
    inOut: "перелёт из точки в точку",
    wave: "дыхание, покачивание",
    linear: "ровно: вращение",
    pop: "выскочить с лёгким перелётом",
    popStrong: "выскочить сильнее",
    popMax: "отскок кнопки под пальцем",
    windup: "замах перед уходом",
    spring: "пружина",
    springStrong: "пружина, сильнее",
    springMax: "пружина, самая сильная",
    bounce: "упал и подпрыгнул",
  };
  const grid = el("div", "sg-grid");
  grid.style.setProperty("--cell", "290px");
  for (const name of Object.keys(E)) {
    const card = el(
      "div",
      "sg-card sg-curve",
      `<canvas width="192" height="128"></canvas><div><b>${name}</b><small>${USE[name] || ""}</small><div class="sg-track"><i class="sg-dot"></i></div></div>`,
    );
    const x = card.querySelector("canvas").getContext("2d"),
      f = curve(name);
    x.strokeStyle = color("violet-10");
    x.strokeRect(16, 24, 160, 80);
    x.strokeStyle = color("reward");
    x.lineWidth = 4;
    x.beginPath();
    for (let i = 0; i <= 80; i++) x.lineTo(16 + i * 2, 104 - f(i / 80) * 80);
    x.stroke();
    const dot = card.querySelector(".sg-dot"),
      track = card.querySelector(".sg-track");
    card.onclick = () => gsap.fromTo(dot, { x: 0 }, { x: track.clientWidth - 18, duration: D.xlong4, ease: E[name] });
    grid.appendChild(card);
  }
  s.appendChild(grid);
}

// ---- 4. effects ---------------------------------------------------------------------------------------------
{
  const s = section(
    "effects",
    "Эффекты",
    "Стандартные движения по именам. Экран не описывает, как вещь появляется, — он называет эффект. Поменяли эффект здесь — он поменялся во всех играх. Нажми на карточку.",
  );
  const INFO = {
    fadeIn: ["появиться на месте", "star"],
    fadeOut: ["исчезнуть (быстрее, чем появиться)", "star"],
    riseIn: ["строки и кнопки поднимаются по очереди", "rows"],
    dropOut: ["уйти вниз", "star"],
    popIn: ["выскочить из ничего: призы, значки", "star"],
    slamIn: ["слово или число влетает в экран", "star"],
    bump: ["вещь получила удар и звенит", "star"],
    squash: ["тяжёлое приземлилось и сплющилось", "star"],
    ringOut: ["кольцо света убегает от точки", "ring"],
    flashOut: ["вспышка", "flash"],
  };
  const grid = el("div", "sg-grid");
  grid.style.setProperty("--cell", "170px");
  const BODY = {
    star: `<img src="../art/fx_star.png" alt="">`,
    rows: `<div class="sg-rows"><i></i><i></i><i></i></div>`,
    ring: `<i class="sg-ring"></i>`,
    flash: `<i class="sg-flash"></i>`,
  };
  for (const name of EFFECTS) {
    const [what, kind] = INFO[name] || ["", "star"];
    const card = el("div", "sg-card sg-fx", `<div class="sg-stage">${BODY[kind]}</div><b>${name}</b><small>${what}</small>`);
    const target = kind === "rows" ? card.querySelectorAll(".sg-rows i") : card.querySelector(".sg-stage").firstElementChild;
    card.onclick = () => {
      gsap.killTweensOf(target);
      gsap.set(target, { clearProps: "all" });
      const tl = gsap.timeline();
      tl[name](target);
      tl.set(target, { clearProps: "all" }, "+=0.7");
    };
    grid.appendChild(card);
  }
  s.appendChild(grid);
  void motion;
}

// ---- 5. particles -------------------------------------------------------------------------------------------
{
  const s = section("particles", "Частицы", "Один движок на все игры: монеты, звёзды, блики, конфетти. Каждый залп — готовый рецепт с именем.");
  const W = 390,
    H = 300,
    sky = el("div", "sg-sky", `<canvas></canvas>`),
    cv = sky.querySelector("canvas"),
    x = cv.getContext("2d"),
    btns = el("div", "sg-btns");
  cv.width = W * DPR;
  cv.height = H * DPR;
  const art = {},
    ps = fly.makeParticles({ bottom: H + 40 });
  for (const n of ["fx_coin", "fx_star", "fx_glint", "c0", "c1", "c2", "c3", "c4", "c5"])
    art[n] = Object.assign(new Image(), { src: `../art/${n}.png` });
  let prev = 0,
    running = false;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    x.setTransform(DPR, 0, 0, DPR, 0, 0);
    x.clearRect(0, 0, W, H);
    ps.step(dt, now / 1000);
    ps.draw(x, { dpr: DPR });
    running = ps.size > 0;
    if (running) requestAnimationFrame(frame);
  };
  const RECIPES = {
    "sparks — искры": () => fly.sparks(ps, art, W / 2, 150, 14, 1.2),
    "coinBurst — выброс монет": () => fly.coinBurst(ps, art, W / 2, 220, 40),
    "fountain — фонтан": () => fly.fountain(ps, art, W / 2, 260, 30, 0.8),
    "cannon — пушки": () => [-1, 1].forEach((side) => fly.cannon(ps, art, { side, n: 18, width: W, height: H })),
    "confetti — конфетти": () => fly.confetti(ps, art, { n: 30, width: W, y: 60 }),
    "firework — салют": () => fly.firework(ps, art, 90 + Math.random() * 210, 90),
    "dust — пыль": () => fly.dust(ps, art, W / 2, 250),
  };
  for (const [label, run] of Object.entries(RECIPES)) {
    const b = el("button", "", label);
    b.onclick = () => {
      run();
      if (!running) {
        running = true;
        prev = performance.now();
        requestAnimationFrame(frame);
      }
    };
    btns.appendChild(b);
  }
  s.append(btns, sky);
}

// ---- 6. shows -----------------------------------------------------------------------------------------------
{
  const s = section(
    "shows",
    "Сила шоу",
    "Чем реже приз, тем длиннее и богаче шоу. Все числа — в одной таблице: поменяли строку — изменилось шоу этой редкости.",
  );
  const NAME = ["обычный", "редкий", "эпический", "легендарный"];
  const KEYS = {
    charge: "заряд перед вылетом, с",
    flash: "вспышка",
    rings: "кольца",
    coins: "монеты",
    conf: "конфетти",
    rain: "дождь монет",
    count: "счёт числа, с",
    shake: "тряска, px",
    salvo: "залпы на бис",
  };
  const t = el("table", "", `<tr><th></th>${NAME.map((n) => `<th>${n}</th>`).join("")}</tr>`);
  for (const [k, label] of Object.entries(KEYS)) {
    const max = Math.max(...GRADE.map((g) => g[k]));
    t.insertAdjacentHTML(
      "beforeend",
      `<tr><td>${label}</td>${GRADE.map((g) => `<td>${g[k]}<i style="width:${(g[k] / max) * 100}%"></i></td>`).join("")}</tr>`,
    );
  }
  s.append(
    t,
    el("h3", "", "Турбо на колесе"),
    el(
      "p",
      "lead",
      `Нужно тапов: <code>${TURBO.taps}</code> · ` +
        `супер-скорость длится <code>${TURBO.seconds} с</code> · шкала меняет состояние на <code>${TURBO.stages.map((v) => `${Math.round(v * 100)}%`).join(" и ")}</code>`,
    ),
  );
}

// ---- 7. components ------------------------------------------------------------------------------------------
{
  const s = section("components", "Компоненты", "Готовые детали, из которых собираются экраны. Все живые: с анимацией и нажатием.");
  const row = (title, cls = "") => {
    const r = el("div", `sg-comp ${cls}`);
    s.append(el("h3", "", title), r);
    return r;
  };
  const cell = (node, label) => {
    const c = el("div", "cell");
    c.append(node, el("small", "", label));
    return c;
  };
  const lamps = row("Кнопка-лампа: главное действие (зелёная) и второе действие (фиолетовая)");
  for (const [text, opts, label] of [
    ["КРУТИТЬ", {}, "обычная"],
    ["КРУТИТЬ", { idle: true }, "зовёт нажать"],
    ["ПРОДАТЬ", { violet: true }, "второе действие"],
  ]) {
    const b = el("button", "sg-lamp");
    lamps.appendChild(cell(b, label));
    lamp(b, text, opts);
  }
  const smalls = row("Малые кнопки, вопрос, шкала");
  smalls.append(cell(small("ПОЛУЧИТЬ ВИДЕО"), "желе"), cell(small("ПРОДАТЬ", { kind: "cap" }), "капсула"), cell(qmark(), "вопрос"));
  const b1 = bar({ p: 0.3, tn: "gold", ticks: 4 });
  b1.style.width = "260px";
  smalls.append(cell(b1, "шкала прогресса"));
  const ribbons = row("Лента: цвет по редкости", "sg-ribbons");
  for (const [tone, label] of [
    ["", "обычный"],
    ["rare", "редкий"],
    ["epic", "эпический"],
    ["empty", "пусто"],
  ])
    ribbons.appendChild(cell(ribbon(label.toUpperCase(), tone, 0.5), tone || "common"));
  const rigs = row("Призы: каждый собран из частей, и каждая часть движется", "sg-rigs");
  for (const k of ["tk", "tk3", "stk", "emp", "chest", "s2", "s10", "s50", "s100", "vid", "lock"]) rigs.appendChild(cell(rig(k, 96), k));
  rigs.appendChild(cell(rig("chest", 96, "open"), "chest open"));
  const texts = el("div", "sg-text");
  s.append(el("h3", "", "Стили текста: буквы рисуются нашим движком, а не шрифтом системы"), texts);
  for (const [style, text, size] of [
    ["gold", "+100 ЗВЁЗД", 30],
    ["title", "ДЖЕКПОТ!", 26],
    ["btnGreen", "КРУТИТЬ", 24],
    ["btnViolet", "ПРОДАТЬ", 24],
    ["name", "Обычное видео", 16],
    ["price", "$5.99", 18],
    ["hint", "ТАПАЙ — РАЗГОНЯЙ!", 14],
  ]) {
    const span = el("span");
    put(span, text, style, size);
    texts.appendChild(cell(span, style));
  }
}

// ---- 8. layers ----------------------------------------------------------------------------------------------
{
  const s = section("layers", "Слои", "Что поверх чего. Всё, что должно лежать над своим экраном, берёт один из этих слоёв.");
  const LAYER = {
    dim: "затемнение",
    sheet: "шторка",
    screen: "сцена поверх экрана",
    "screen-ui": "кнопки этой сцены",
    overlay: "эффекты и окна поверх",
    flight: "летящие предметы",
    popup: "всплывающее",
    toast: "подсказка-тост",
    flash: "вспышка",
  };
  const grid = el("div", "sg-grid");
  for (const [n, v] of tokens.filter(([n]) => n.startsWith("--z-")))
    grid.appendChild(el("div", "sg-card", `<b>${v}</b><small>${n.slice(4)} — ${LAYER[n.slice(4)] || ""}</small>`));
  s.appendChild(grid);
}
