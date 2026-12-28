// Every window and screen of the game, and what its opening may cost. The check is tests/bot/open-budget.spec.ts (CI runs it with
// the bot build's other checks); tests/unit/openings.test.ts fails when a window or a screen is in neither list below.
//
// A NEW WINDOW OR SCREEN GOES INTO `OPENINGS`, with a driver in open-budget.spec.ts, before its PR (docs/CODE-RULES.md «A new window
// or screen»). Its budget is zero: nothing is drawn into a canvas (a baked picture, a text, a letter) and nothing is sent to the
// graphics card in the frames in which it opens. What it needs is made ahead (src/core/ahead.ts).
export interface Budget {
  /** canvases made while it opens: a baked picture (smooth, sharpPic), a canvas text or a new letter on a page is one */
  canvases: number;
  /** megapixels sent to the graphics card while it opens (a new picture, or a letter page drawn on again) */
  uploadMp: number;
  /** by hand only (`OPEN_CPU=4 npm run perf:open`: a real graphics card, the processor four times slower; a CI runner's times say
   *  nothing): frames whose own work is over 16.7 ms while it opens */
  slowFrames: number;
  /** draw calls of a frame with it standing, over the screen it stands on (a window adds its own, never the screen's again) */
  draws: number;
}
export interface Opening {
  id: string;
  /** in the owner's words */
  what: string;
  /** the source files it covers (from src/) */
  src: string[];
  budget: Budget;
  /** a DOM screen over the whole stage: the picture under it must rest, not be drawn on (core/loop.ts setRenderPaused) */
  covers?: true;
  /** why the budget is not zero yet: a ceiling measured on the day named, which may only go down */
  ceiling?: string;
}

const ZERO = { canvases: 0, uploadMp: 0, slowFrames: 0 };
export const OPENINGS = [
  { id: "sapper-rules-entry", what: "«Сапёр»: «КАК ИГРАТЬ» при входе", src: ["screens/sheets/sapperRules.ts", "scenes/sapper.ts"], budget: { ...ZERO, slowFrames: 1, draws: 12 },
    ceiling: "2026-12-21: the first frame of its first rise is 19–25 ms at a processor 4 times slower (the sheet's own frame is built in it). To cut, then zero." },
  { id: "sapper-rules-help", what: "«Сапёр»: «КАК ИГРАТЬ» по кнопке «?»", src: ["screens/sheets/sapperRules.ts"], budget: { ...ZERO, draws: 12 } },
  { id: "sapper-almost", what: "«Сапёр»: «не хватает звёзд»", src: ["screens/sheets/almost.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "reels-entry", what: "«Барабаны»: вход с главного экрана (в демо)", src: ["scenes/reels.ts"], budget: { ...ZERO, draws: 6 } },
  { id: "reels-catch", what: "«Барабаны»: мини-игра «Лови шестерёнки» (в демо)", src: ["scenes/reels.ts"], budget: { ...ZERO, draws: 6 } },
  { id: "reels-big", what: "«Барабаны»: показ крупного выигрыша (в демо)", src: ["scenes/reels.ts"], budget: { ...ZERO, draws: 6 } },
  { id: "reels-coupon", what: "«Барабаны»: выпавший купон −20 % (в демо)", src: ["scenes/reels.ts"], budget: { ...ZERO, draws: 6 } },
  { id: "reels-video", what: "«Барабаны»: красная страница выигранного видео поверх барабанов (в демо)", src: ["scenes/reels.ts", "games/reels/saleOver.ts"], budget: { ...ZERO, draws: 18 },
    ceiling: "2026-12-26: the page of the discount: 17 draw calls, no canvases, nothing sent." },
  { id: "reels-sale", what: "«Барабаны»: занавес и красная страница скидки поверх барабанов (в демо)", src: ["scenes/reels.ts", "games/reels/saleOver.ts"], budget: { ...ZERO, draws: 18 },
    ceiling: "2026-12-26: the red page of all the games covers the screen, three chests each with its light under it and over it, the sign and the lamps: 17 draw calls, no canvases, nothing sent." },
  { id: "reels-bought", what: "«Барабаны»: видео со скидкой куплены (в демо)", src: ["scenes/reels.ts", "games/reels/saleOver.ts"], budget: { ...ZERO, draws: 18 },
    ceiling: "2026-12-26: the red page of all the games covers the screen, three chests each with its light under it and over it, the sign and the lamps: 17 draw calls, no canvases, nothing sent." },
  { id: "reels-board", what: "«Барабаны»: табличка поверх барабанов, 5 видео сразу (в демо)", src: ["scenes/reels.ts"], budget: { ...ZERO, draws: 8 } },
  { id: "reels-rules-entry", what: "«Барабаны»: «КАК ИГРАТЬ» при первом входе (в демо)", src: ["screens/sheets/reelsRules.ts", "scenes/reels.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "reels-rules-help", what: "«Барабаны»: «КАК ИГРАТЬ» по кнопке «?» (в демо)", src: ["screens/sheets/reelsRules.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "reels-rules-page", what: "«Барабаны»: «КАК ИГРАТЬ», вторая страница, призы (в демо)", src: ["screens/sheets/reelsRules.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "room-window", what: "Секретная комната: «ОКНО ОТКРЫТО · 21 ДЕНЬ»", src: ["scenes/roomWindow.ts"], budget: { ...ZERO, draws: 40 } },
  { id: "room-rules-entry", what: "Секретная комната: «?» при первом входе", src: ["screens/sheets/roomRules.ts", "screens/sheets/rulesLines.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "room-rules-help", what: "Секретная комната: «?» по кнопке", src: ["screens/sheets/roomRules.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "room-rules-page", what: "Секретная комната: «?», вторая страница — вывод звёзд", src: ["screens/sheets/roomRules.ts"], budget: { ...ZERO, draws: 20 } },
  { id: "prize-super", what: "Дом: окно «СУПЕР-ПРИЗ»", src: ["screens/sheets/prize.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "prize-full", what: "Дом: окно «ПОЛНЫЙ ДОСТУП»", src: ["screens/sheets/prize.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "shop", what: "Дом: магазин «ПОПЫТКИ» по билету", src: ["screens/sheets/shop.ts", "screens/sheets/spare.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "shop-pay", what: "Магазин «ПОПЫТКИ»: «ОПЛАТА» по набору", src: ["screens/sheets/payChoice.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "shop-sure", what: "«ОПЛАТА»: «СО СЧЁТА», подтверждение покупки", src: ["screens/sheets/paySure.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "withdraw", what: "Дом: «ВЫВОД ЗВЁЗД» по звёздам", src: ["screens/sheets/withdraw.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "withdraw-later", what: "Дом: «ВЫВОД ЗВЁЗД», когда звёзды и окно изменились", src: ["screens/sheets/withdraw.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "sapper-shop", what: "«Сапёр»: магазин «ПОПЫТКИ» по билету", src: ["screens/sheets/shop.ts", "scenes/sapper.ts"], budget: { ...ZERO, draws: 24 } },
  { id: "streak-gift", what: "Колесо: окно «ДНИ ПОДРЯД» после прокрутки", src: ["screens/sheets/streak.ts", "screens/sheets/streakWeek.ts", "screens/sheets/streakFlight.ts"], budget: { ...ZERO, draws: 40 } },
  { id: "economy-set", what: "Редактор: «НАБОР ЦЕЛИКОМ»", src: ["screens/editor/set.ts", "screens/editor/changes.ts"], budget: { ...ZERO, draws: 4 } },
  { id: "reels-save", what: "Редактор: «БЫЛО → СТАНЕТ» барабанов", src: ["screens/editor/reels.ts", "screens/editor/changes.ts"], budget: { ...ZERO, draws: 4 } },
  { id: "peek-studio", what: "Редактор: «ПРЕВЬЮ», видеоредактор", src: ["screens/editor/peekStudio.ts"], budget: { ...ZERO, draws: 0 }, covers: true },
] as const satisfies readonly Opening[];
export type OpeningId = (typeof OPENINGS)[number]["id"];

/** Windows and screens that were in the game before the check (2026-12-21) and have no driver yet. The list only shrinks: a file is
 *  taken out when its opening gets a driver. tests/unit/openings.test.ts holds the same list frozen, so nothing new hides here. */
export const UNCHECKED: readonly string[] = [
  "scenes/home.ts", "scenes/room.ts", "screens/profile.ts", "screens/staking.ts", "screens/editor.ts",
  "screens/sheets/freeVideo.ts", "screens/sheets/key.ts", "screens/sheets/lure.ts", "screens/sheets/offer.ts",
  "screens/sheets/stake.ts", "screens/sheets/stakeIntro.ts", "screens/sheets/telegramOnly.ts", "screens/sheets/topup.ts",
  "screens/sheets/topupOwn.ts",
];
