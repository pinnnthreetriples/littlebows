# Для DESIGN-SYSTEM / HANDOFF (свести координатору)

- Дверь главной (`HomeDoor`, `doorFoot`) теперь в `src/scenes/homeDoor.ts`; `scenes/room.ts` пере-экспортирует `HomeDoor` для `games/chest/firstKey.ts` (его импорт можно поправить на `../../scenes/homeDoor`, тогда строку `export { HomeDoor }` в room.ts убрать).
- Ленты-заголовки «КОЛЕСО УДАЧИ» (главная) и «СЕКРЕТНАЯ КОМНАТА» (комната) убраны. Обод колеса главной во всю ширину колонки (390 -> 358 px; `comp.homeK`, эталон `refW × refH` = 386 × 496, острие указателя = верх эталона, `comp.pointerUp`).
- Плашка скидки — класс `OfferPlate` (`src/scenes/offerPlate.ts`): бирка, две строки с одной левой оси (золотой заголовок «СКИДКА −N%» и ОДНА строка подписи `label` 13/12 px без обводки), капсула таймера шириной по ячейкам цифр, стрелка; всё на оси `comp.offerMidY`. Ключ `home.offerSub` теперь короткий («на покупку видео»); точное условие — в шторке «ЛИЧНАЯ СКИДКА».
- Ключи `home.wheel` и `room.title` оставлены: их ещё используют `src/lab/main.ts`, `games/chest/firstKey.ts`, `screens/sheets/lure.ts`.
