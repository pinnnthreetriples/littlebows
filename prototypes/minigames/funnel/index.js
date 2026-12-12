import { $, backdrop, ribbon, put } from "./kit.js";
const app = $("#app");
backdrop(app);
app.appendChild(ribbon("ВОРОНКА НОВИЧКА", "", 0.7));
const L = [
  [
    "Обычное колесо",
    "Колесо и окна «+1 / +3 попытки», «пусто» уже есть в основном прототипе (кнопки внизу той страницы) — их не переделывать. " +
      "Новое здесь только «звёздная попытка» и «сундук». Колесо по ссылкам ниже — временная заглушка, сектора надо перенести в основное.",
    [
      ["готовое колесо и окна", "../index.html"],
      ["новое: звёздная попытка", "wheel.html?res=startry"],
      ["новое: сундук (остановилось)", "wheel.html?land=chest&still=1"],
      ["заглушка: прокрутка до сундука", "wheel.html?to=chest&go=1"],
    ],
  ],
  [
    "Сундук выпадает и открывается",
    "Нажми «Открыть» — крышка откидывается, видео вылетают.",
    [
      ["сундук выпал", "chest.html?st=drop"],
      ["обычный, 3 видео", "chest.html?st=drop&kind=normal"],
    ],
  ],
  [
    "Открытый сундук",
    "Кнопки работают: «Получить видео», «Продать», «?».",
    [
      ["приветственный: оба под замком", "chest.html"],
      ["одно получено", "chest.html?v=gl"],
      ["получено + продано", "chest.html?v=gs&tr=1"],
      ["обычный: 3 под замком", "chest.html?kind=normal"],
      ["обычный: все состояния", "chest.html?kind=normal&v=gsl&tr=1"],
    ],
  ],
  ["Окно «Зачем мне попытки?»", "Таблица шансов — место под цифры.", [["окно", "chest.html?v=gl&sheet=why"]]],
  [
    "Звёздное колесо",
    "Та же временная заглушка колеса. 15 звёзд среди секторов нет — приветственный выигрыш показан отдельным окном.",
    [
      ["колесо", "wheel.html?w=star"],
      ["+2", "wheel.html?w=star&res=s2"],
      ["+20", "wheel.html?w=star&res=s20"],
      ["+50", "wheel.html?w=star&res=s50"],
      ["+100", "wheel.html?w=star&res=s100"],
      ["пусто", "wheel.html?w=star&res=empty"],
      ["приветственный, 72 часа", "wheel.html?w=star&res=welcome"],
    ],
  ],
  [
    "Баланс звёзд",
    "Вверху каждого экрана. Пополнение: звёзды летят в капсулу, потом появляется таймер.",
    [
      ["баланс", "home.html"],
      ["пополнение", "home.html?top=1"],
      ["с таймером сгорания", "home.html?burn=1"],
    ],
  ],
  [
    "Блок «почти хватает»",
    "Открывается также по нажатию на баланс.",
    [
      ["видео первым", "home.html?burn=1&sheet=almost&ord=video"],
      ["попытка первой", "home.html?burn=1&sheet=almost&ord=try"],
    ],
  ],
  [
    "Платные попытки",
    "Полоса под колесом: гарантия и счётчик до сундука.",
    [
      ["обычное колесо", "wheel.html?paid=1"],
      ["звёздное колесо", "wheel.html?w=star&paid=1"],
    ],
  ],
  [
    "Шкала супер-приза",
    "",
    [
      ["оплачено 20 из 200", "home.html"],
      ["розыгрыш идёт", "home.html?super=live"],
    ],
  ],
  ["Зачёт в полный доступ", "Нижняя карточка: оплачено 240, осталось 660.", [["карточка", "home.html"]]],
  [
    "Ежедневный спин",
    "Внутри карточки крутится основное колесо.",
    [
      ["доступен", "home.html"],
      ["завтра, с таймером", "home.html?daily=wait"],
    ],
  ],
];
L.forEach(([t, note, links], i) => {
  const s = document.createElement("section");
  s.className = "sec pnl shadow";
  const head = `<h2><span class="no" style="--d:${-i * 0.2}s">${i + 1}</span><span class="t"></span></h2>`,
    list = links.map(([n, h]) => `<a class="lk cap" href="${h}"><span>${n}</span></a>`).join("");
  s.innerHTML = `${head}${note ? `<p class="nt">${note}</p>` : ""}<div class="ls">${list}</div>`;
  app.appendChild(s);
  put($(".t", s), t.toUpperCase(), "gold", 12.5, { fit: Math.min(innerWidth, 430) - 110 });
});
const s = document.createElement("section");
s.className = "sec pnl shadow";
s.innerHTML =
  '<p class="nt">Детали по слоям: <a class="lk cap" style="display:inline-flex" href="parts.html"><span>все предметы</span></a> · ' +
  "к любой ссылке можно добавить &still=1 для проверки без анимации появления.</p>";
app.appendChild(s);
