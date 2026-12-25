// The words of «Барабаны» (scenes/reels.ts), in the scene's own piece of the page. Russian only while the game is open in the demo alone:
// the other languages come with its opening to the players.
export const words = {
  // «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!», «ПОЛНЫЙ ЗАВОД!» and «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД» are painted (rl_ww_*, tools/make-words.py)
  // «ЛОВИ ШЕСТЕРЁНКИ!», «ШЕСТЕРЁНКИ УБЕЖАЛИ», «ШАНС НА ПРИЗ» and «ВСЕ 8 ПОЙМАНЫ!» are painted (rl_ct_w*, tools/make-words.py)
  catchSure: "СЛЕДУЮЩАЯ ТОЧНО С ПРИЗОМ",
  big: ["ОТЛИЧНО!", "ВОТ ЭТО ДА!", "СУПЕРПРИЗ!"],
  // «ПОПЫТКА», «ПОПЫТКИ» and «ПОПЫТОК» are painted (rl_w_try*, tools/make-words.py): which of them, `triesForm`
  // «ВИДЕО!», «ТВОЁ ВИДЕО!» and «ТВОЙ КЛЮЧ!» are painted (rl_vw_*, tools/make-words.py)
  keep: "ЗАБРАТЬ",
  sell: "НА КЛЮЧ",
  // as the wheel says it of a video that was kept: «Видео придёт в чат» (trio.toChat)
  toChat: "ПРИДЁТ В ЧАТ",
  sale: "СКИДКА",
  only: "ТОЛЬКО СЕЙЧАС",
  // the capsules under a won coupon: what it is for, how long it waits on the main screen
  coupon: "СКИДКА НА ОДНУ ПОКУПКУ ВИДЕО",
  couponLives: "24 ЧАСА",
  // the main screen's own words for the same (sale.hint, sale.ask)
  hint: "Нажми на сундук — посмотри видео",
  sure: "Скидка сгорит — точно закрыть?",
  boughtSign: "КУПЛЕНО",
  /** the attempts that are left, as they are paid */
  balance: "ОСТАЛОСЬ",
  bought: "Видео уже в чате",
  boughtAll: "Все 3 видео уже в чате",
  takeAll: "ВЗЯТЬ ВСЕ",
  takeBoth: "ВЗЯТЬ ОБА",
  takeOne: "ВЗЯТЬ ЭТОТ",
  takeSome: "ВЗЯТЬ ЭТИ",
  more: "ЕЩЁ ДВА",
  last: "ЕЩЁ ОДИН",
  // «НЕ ХВАТАЕТ 1 ПОПЫТКИ», «НЕ ХВАТАЕТ 3 ПОПЫТОК»: how the word ends, `lacksWord`
  lacks: "НЕ ХВАТАЕТ",
  lacksOf: ["ПОПЫТКИ", "ПОПЫТОК"],
  wait: "Скидка подождёт",
  topup: "КУПИТЬ ПОПЫТКИ",
  back: "ГОТОВО",
  alone: "К БАРАБАНАМ",
  stay: "ОСТАТЬСЯ",
  close: "ЗАКРЫТЬ",
  /** the hint over chests whose videos have no piece to look at */
  hintPrice: "Выбери сундук — увидишь цену",
  // ---- what the machine says for itself (games/reels/states/board.ts): real text, never painted. `btns`: the green one, the violet one ----
  boards: {
    video: { title: "ТЕБЯ ЖДЁТ ВИДЕО", line: "На выбор будет 6 секунд", btns: ["ОТКРЫТЬ"] },
    sale: { title: "ТЕБЯ ЖДЁТ СКИДКА", line: "Три сундука с видео за попытки", btns: ["ОТКРЫТЬ"] },
    gears: { title: "ТЕБЯ ЖДУТ ШЕСТЕРЁНКИ", line: "Поймай их: шанс на приз вырастет", btns: ["ЛОВИТЬ"] },
    coming: { title: "ПРИЗ ЖДЁТ", line: "Картинки грузятся, сейчас покажем", btns: [] },
    many: { title: "5 ВИДЕО СРАЗУ!", line: "Выбери для всех, спешить не нужно", btns: ["ВСЕ В ЧАТ", "НА КЛЮЧИ"] },
    over: { title: "ПРИЗЫ ЗАКОНЧИЛИСЬ", line: "Загляни позже, попытка осталась у тебя", btns: ["НА ГЛАВНУЮ"] },
    saved: { title: "ПРИЗЫ ЗАКОНЧИЛИСЬ", line: "Загляни позже, шестерёнки сохранены", btns: ["НА ГЛАВНУЮ"] },
    window: { title: "ОКНО ВЫВОДА ОТКРЫТО", line: "Вывод звёзд через {n}, условия внутри", btns: ["ПОДРОБНЕЕ"] },
  },
  /** «КАК ИГРАТЬ» (screens/sheets/reelsRules.ts); the lines with a number in them: `rulesText` */
  rules: {
    title: "КАК ИГРАТЬ", next: "ДАЛЬШЕ", go: "ИГРАТЬ", prizes: "ПРИЗЫ",
    alike: "Три или четыре *одинаковые картинки* подряд от первого барабана — *приз*",
    paid: "Самые крупные призы выпадают только с купленных попыток",
  },
  /** short messages over the reels and over the home */
  notes: {
    saleOver: "Скидка закончилась",
    saleChanged: "Часть сундуков уже куплена, выбери из оставшихся",
    soldElsewhere: "Видео уже отдано за ключ",
    burnedElsewhere: "Время вышло, видео сгорело",
    slow: "Связь слабая, попытка не пропадёт",
    found: "Нашли твой прошлый спин",
    other: "Приз уже в твоих числах",
    stars: "«Барабаны»: +{n} ★",
    tries: "«Барабаны»: +{n}",
    coupon: "«Барабаны»: скидка {n} % ждёт на главном экране",
  },
} as const;
/** which of the three forms the number asks for: 1 and 21 «попытка», 2 to 4 «попытки», the others and 11 to 14 «попыток» */
const form = (n: number): 0 | 1 | 2 => { // not-look: the rule of the last two digits
  const one = n % 10, teen = n % 100 > 10 && n % 100 < 20; // not-look: as above
  return teen || !one || one > 4 ? 2 : one === 1 ? 0 : 1; // not-look: as above
};
/** the board of a discount that waits: so many of its chests are still shut */
export const chestsLine = (left: number): string => words.boards.sale.line.replace("Три сундука", ["Один сундук", "Два сундука", "Три сундука"][left - 1] ?? "Три сундука");
/** «21 день», «3 попытки» */
export const daysWord = (n: number): string => `${n} ${["день", "дня", "дней"][form(n)]}`;
export const triesWord = (n: number): string => `${n} ${["попытка", "попытки", "попыток"][form(n)]}`;
export const rulesText = {
  gears: (percent: number, all: number): string => `Лови *шестерёнки*: каждая прибавляет *${percent} %* к шансу следующего спина, а все ${all} — *точно приз*`,
  video: (s: number): string => `Выпало видео — есть *${s} секунд*: забрать его или обменять на ключ`,
};
export const prizesWord = words.rules.prizes;
interface Given { kind: string; amount: number; length: number; rows: number }
const GIVES: Readonly<Record<string, (n: number) => string>> = {
  stars: (n) => `${n.toLocaleString("ru-RU")} ★`, tries: (n) => triesWord(n).replace(" ", " "), videos: (n) => (n > 1 ? `${n} видео` : "видео"), discount: (n) => `видео со скидкой ${n} %`, coupon: (n) => `скидка ${n} % на покупку видео`,
};
/** «3 в ряд: 5 ★, 4 в ряд: 25 ★» */
export const prizeLine = (all: readonly Given[]): string => all.map((p) => `${p.rows > 1 ? "две линии" : `${p.length} в ряд`}: ${GIVES[p.kind]?.(p.amount) ?? "приз"}`).join(", ");
/** «не хватает» asks for the genitive: 1, 21, 101 of them are «попытки», all the others (2, 5, 11) «попыток» */
export const lacksWord = (n: number): string => words.lacksOf[n % 10 === 1 && n % 100 !== 11 ? 0 : 1]; // not-look: the rule of the last two digits
/** «+1 попытка», «+3 попытки», «+5 попыток»: which of the three words stands with a won number: 0 with 1, 21; 1 with 2 to 4, 22; 2 with 5 to 20, 11, 25 */
export function triesForm(n: number): 0 | 1 | 2 {
  const one = n % 10, two = n % 100; // not-look: the rule of the last two digits
  if (one === 1 && two !== 11) return 0; // not-look: as above
  return one > 1 && one < 5 && (two < 12 || two > 14) ? 1 : 2; // not-look: as above
}
