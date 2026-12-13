// What the window says for each prize: title, value, lines and buttons, in the same words as the app's win modal today.
// Texts are plain DOM here (the app will pass them through T()).

/** Is this button of a win window the «spin once more» one (КРУТИТЬ ЕЩЁ, ЕЩЁ ЗА n, ДАЛЬШЕ)? Only that button may start the next spin. */
export const again = (label) => label === "КРУТИТЬ ЕЩЁ" || label === "ДАЛЬШЕ" || /^ЕЩЁ ЗА /.test(label ?? "");

const RARITY = ["Обычный", "Редкий", "Эпический", "Легендарный"];
const TONE = ["common", "rare", "epic", "legend"];
export function content(res) {
  if (res.kind === "video")
    return {
      tone: TONE[res.rarity],
      title: RARITY[res.rarity],
      value: `+${res.n} ВИДЕО`,
      count: res.n,
      num: (v) => `+${v}`,
      tpl: (v) => `+${v} ВИДЕО`,
      name: res.name,
      line: `<span class="pr"><em>Цена в магазине</em><span id="wprice"></span></span>`,
      sent: "Видео ждут в сундуке",
      acts: [["b1", "ОТКРЫТЬ"]],
    };
  if (res.kind === "ticket")
    return {
      tone: TONE[res.rarity],
      title: RARITY[res.rarity],
      value: `+${res.n}`,
      count: res.n,
      num: (v) => `+${v}`,
      tpl: (v) => `+${v} ${v === 1 ? "ПОПЫТКА" : v < 5 ? "ПОПЫТКИ" : "ПОПЫТОК"}`,
      name: res.name,
      line: `Всего попыток: <b>${res.tries}</b>`,
      sent: "Попытки уже на балансе",
      cross: true,
      acts: [["b1", "КРУТИТЬ ЕЩЁ"]],
    };
  if (res.kind === "discount")
    return {
      tone: "legend",
      title: "Скидка",
      value: `−${res.n}%`,
      count: res.n,
      tpl: (v) => `−${v}%`,
      name: "",
      line:
        '<span class="tm"><span class="sw"><img class="fl" src="art/sw_flame.webp" alt=""><img class="bt" src="art/sw_btn.webp" alt="">' +
        '<img class="cs" src="art/sw_case.webp" alt=""><img class="hd" src="art/sw_hand.webp" alt=""></span>Сгорит через <b id="wtm">23:59:59</b></span>',
      sent: "",
      qty: [1, 3, 5, 10],
      pick: 3,
      unit: 3.99 * (1 - res.n / 100),
      cross: true,
      acts: [["b1", ""]],
    };
  if (res.kind === "startry")
    return {
      tone: "epic",
      title: "Редкий приз",
      value: "ЗВЁЗДНАЯ ПОПЫТКА",
      count: 1,
      tpl: () => "ЗВЁЗДНАЯ ПОПЫТКА",
      name: "",
      line: "Призы до <b>100 звёзд</b>",
      sent: "",
      acts: [["b1", "К ЗВЁЗДАМ"]],
    };
  if (res.kind === "chest")
    return {
      tone: "legend",
      title: "Сундук!",
      value: `ВНУТРИ ${res.n} ВИДЕО`,
      count: 1,
      tpl: () => `ВНУТРИ ${res.n} ВИДЕО`,
      name: "",
      line: "Весь выигрыш — в одном сундуке. Открой и выбери, что забрать",
      sent: "",
      acts: [["b1", "ОТКРЫТЬ"]],
    };
  if (res.kind === "stars")
    return {
      tone: TONE[res.rarity],
      title: res.rarity === 3 ? "Джекпот!" : "Звёзды!",
      value: `+${res.n}`,
      count: res.n,
      num: (v) => `+${v}`,
      tpl: (v) =>
        `+${v} ${v % 10 === 1 && v % 100 !== 11 ? "ЗВЕЗДА" : v % 10 >= 2 && v % 10 <= 4 && (v % 100 < 12 || v % 100 > 14) ? "ЗВЕЗДЫ" : "ЗВЁЗД"}`,
      name: "",
      line: `Всего звёзд: <b>${res.have}</b>`,
      sent: "Звёзды уже на балансе",
      cross: true,
      acts: [["b1", "КРУТИТЬ ЕЩЁ"]],
    };
  return {
    tone: "empty",
    title: "Не повезло",
    value: "",
    count: 0,
    name: "",
    line: "Повезёт в следующий раз!",
    sent: "",
    cross: true,
    acts: [["b1", "КРУТИТЬ ЕЩЁ"]],
  };
}
