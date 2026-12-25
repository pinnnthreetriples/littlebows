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
  coupon: "СКИДКА НА СЛЕДУЮЩЕЕ ВИДЕО",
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
} as const;
/** «не хватает» asks for the genitive: 1, 21, 101 of them are «попытки», all the others (2, 5, 11) «попыток» */
export const lacksWord = (n: number): string => words.lacksOf[n % 10 === 1 && n % 100 !== 11 ? 0 : 1]; // not-look: the rule of the last two digits
/** «+1 попытка», «+3 попытки», «+5 попыток»: which of the three words stands with a won number: 0 with 1, 21; 1 with 2 to 4, 22; 2 with 5 to 20, 11, 25 */
export function triesForm(n: number): 0 | 1 | 2 {
  const one = n % 10, two = n % 100; // not-look: the rule of the last two digits
  if (one === 1 && two !== 11) return 0; // not-look: as above
  return one > 1 && one < 5 && (two < 12 || two > 14) ? 1 : 2; // not-look: as above
}
