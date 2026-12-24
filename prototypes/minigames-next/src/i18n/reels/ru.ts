// The words of «Барабаны» (scenes/reels.ts), in the scene's own piece of the page. Russian only while the game is open in the demo alone:
// the other languages come with its opening to the players.
export const words = {
  // «ТАПАЙ, ЗАВОДИ!», «ЕЩЁ!», «ДАВАЙ!», «ПОЛНЫЙ ЗАВОД!» and «ЗАВОДА ХВАТИТ НА ВЕСЬ РЯД» are painted (rl_ww_*, tools/make-words.py)
  // «ЛОВИ ШЕСТЕРЁНКИ!», «ШЕСТЕРЁНКИ УБЕЖАЛИ», «ШАНС НА ПРИЗ» and «ВСЕ 8 ПОЙМАНЫ!» are painted (rl_ct_w*, tools/make-words.py)
  catchSure: "СЛЕДУЮЩАЯ ТОЧНО С ПРИЗОМ",
  big: ["ОТЛИЧНО!", "ВОТ ЭТО ДА!", "СУПЕРПРИЗ!"],
  // «ВИДЕО!», «ТВОЁ ВИДЕО!» and «ТВОЙ КЛЮЧ!» are painted (rl_vw_*, tools/make-words.py)
  keep: "ЗАБРАТЬ",
  sell: "НА КЛЮЧ",
  // as the wheel says it of a video that was kept: «Видео придёт в чат» (trio.toChat)
  toChat: "ПРИДЁТ В ЧАТ",
  sale: "СКИДКА",
  only: "ТОЛЬКО СЕЙЧАС",
  // the main screen's own words for the same (sale.hint, sale.ask)
  hint: "Нажми на сундук — посмотри видео",
  sure: "Скидка сгорит — точно закрыть?",
  boughtSign: "КУПЛЕНО",
  balance: "БАЛАНС",
  bought: "Видео уже в чате",
  boughtAll: "Все 3 видео уже в чате",
  takeAll: "ВЗЯТЬ ВСЕ 3",
  takeBoth: "ВЗЯТЬ ОБА",
  takeOne: "ВЗЯТЬ ЭТОТ",
  takeSome: "ВЗЯТЬ ЭТИ",
  more: "ЕЩЁ ДВА",
  last: "ЕЩЁ ОДИН",
  lacks: "НЕ ХВАТАЕТ",
  wait: "Скидка подождёт",
  topup: "ПОПОЛНИТЬ",
  back: "ГОТОВО",
  alone: "К БАРАБАНАМ",
  stay: "ОСТАТЬСЯ",
  close: "ЗАКРЫТЬ",
} as const;
