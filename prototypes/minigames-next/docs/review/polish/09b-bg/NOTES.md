# NOTES: фон главной, третья постановка (замечание 9b): холодный ночной фон

Владелец отклонил «сокровищницу» («мне этот не нравится, полностью переделать»). Причина (разбор дизайнера): фон того же цвета
и яркости, что интерфейс, красное с золотом под золотым колесом, детали спорят с колесом, плашки сливаются с задником.
Этот этап: только эскизы и макеты. Код игры и `art/` не менялись.

## Файлы
`sketch-a.jpg`, `sketch-b.jpg`, `sketch-c.jpg` (852x1846, 58-101 КБ), `mock-a/b/c.jpg` (390x844 @2x), `sheet-abc.jpg` (1598 px),
сырые картинки в `trash/polish-09b/raw/` (a-1, b-1, c-1; по одной попытке, все прошли отбор). Инструменты: `tools/polish/bg-mock09b.mjs`
(макет: эскиз вместо дальнего слоя фона, остальные слои фона выключены, демо `?demo&q=high&keys=3&disc=20`, бегущая строка,
плашка -20 %, дверь, плитки; подмена только в странице через route, `src/` и `art/` не тронуты; вторым снимком даёт «фон без интерфейса»),
`bg-measure09b.mjs` (числа), `bg-sheet09b.mjs` (лист).

## Запросы (ChatGPT, один новый чат, образ без образца-картинки)
Общая часть для всех трёх: «Create ONE vertical mobile game background image, portrait 9:19.5 (tall phone screen). Glossy hand-painted
style of a polished casual mobile game (smooth rounded shapes, soft glossy highlights, clean gradients). STRICT RULES: dark and cold
palette only: deep blue-violet and indigo night, plum-violet. NO gold, NO red, NO orange, NO yellow anywhere. Calm quiet centre: the
middle of the upper two thirds of the frame is an almost flat dark soft area with only a gentle faint halo glow, nothing detailed there;
all detail only at the left and right edges, at the top and at the bottom. Three depth planes by brightness: far plane darkest and blurry,
middle plane with small muted lights, near plane with big soft out-of-focus shapes in the corners. No small high-contrast objects. A place
on Earth at night (NOT space, no stars, no nebula, no lightning, no magic room). Small muted lights only, pink-lilac and turquoise, never
yellow. No people, no text, no letters, no logos, no UI.» Затем сюжет:
- а: «SCENE: night amusement park of lights: sky from indigo at the top to plum-violet at the horizon; far away blurry silhouettes of circus
  tents and a Ferris wheel with tiny pink and turquoise light dots; in the top corners out-of-focus garlands of light bulbs; at the bottom a
  dark glossy plaza floor with soft reflections.»
- б: «SCENE: night waterfront promenade: distant city lights across the dark water, blurry, pink-lilac and turquoise, and their soft
  reflections in the water; dark indigo sky; near corners have soft out-of-focus lamp posts and railing shapes; dark glossy quay at the bottom.»
- в: «SCENE: night garden with small paper lanterns: dark indigo-violet bushes and trees at the edges and top corners, out-of-focus hanging
  lanterns glowing soft pink-lilac and turquoise, a dark glossy path at the bottom with soft reflections of the lanterns.»

## Числа (390x844; яркость luma 0-255; фон = то, что реально видно под интерфейсом, снято с выключенным интерфейсом)
| эскиз | за колесом | за бегущей строкой | за плашкой скидки | за плитками | золотые рамки интерфейса | тёплых пикселей в эскизе |
|---|---|---|---|---|---|---|
| а парк огней | 36.9 | 23.5 | 58.8 | 62.9 | 180.2 | 0 % |
| б набережная | 37.3 | 32.6 | 35.6 | 48.0 | 180.2 | 0 % |
| в сад | 32.4 | 28.7 | 48.7 | 57.2 | 180.1 | 0 % |

Отношение «золото интерфейса / фон» (во сколько раз рамки ярче):
| | колесо | строка | плашка | плитки |
|---|---|---|---|---|
| а | 4.9 | 7.7 | 3.1 | 2.9 |
| б | 4.8 | 5.5 | 5.1 | 3.8 |
| в | 5.6 | 6.3 | 3.7 | 3.1 |

Методика: «золото» = пиксели макета с оттенком 35-55 градусов, насыщенность > 0.5, яркость > 0.6 (~47 тыс. пикселей); «тёплый» пиксель эскиза =
оттенок <= 70 или >= 340 градусов, насыщенность > 0.25, яркость > 0.2. Тёплых нет ни в одном эскизе. Для сравнения: прошлая «сокровищница»
была того же тона и яркости, что золото.

## Глазами (лист `sheet-abc.jpg`)
Во всех трёх: колесо «горит» намного сильнее, чем на красном фоне (золото и самоцветы на тёмно-фиолетовом, цветные доли колеса видны как
самый яркий предмет). Бегущая строка, плашка скидки, плитки КОСТИ/САПЁР и дверь читаются; на космос не похоже ни одно (земное место, ничего
звёздного). Оценки:
- а, парк огней. Лучший. Самый чистый центр и самая тёмная зона под бегущей строкой (23.5). Колесо обозрения и шатры с огоньками дальним
  планом лежат на уровне двери и плашки и подсвечивают их, не споря: огни мелкие и размытые. Тема совпадает с колесом удачи (ярмарка).
  Минус: под плашкой и плитками фон светлее (59-63, плиточный пол с бликами), но плашка при этом в 3 раза ярче, читается; вверху гирлянда
  только у самых углов, за кнопкой профиля и валютами фон спокойный.
- б, набережная. Самый тихий и самый тёмный под плашкой, но самый вялый и размытый: картинка как будто в плёнке, не «глянцевая игровая»,
  выпадает из стиля колеса. Фонари-столбы слева у двери немного мешают двери (тёмный столб рядом с её рамой). Годится как запасной.
- в, сад с фонариками. Самый «игровой» и богатый, цветы и листья в стиле ассетов. Но у него больше всего деталей по краям: фонарь и
  листья за кнопкой профиля и за валютной плашкой вверху, цветы по обе стороны от плиток; немного шумнее остальных, края спорят с рамками.
  Лучше всех держит «глянец», но к тихому фону ближе а.

## Рекомендация
Вариант а (ночной парк огней): самый тёмный и тихий вокруг колеса и бегущей строки (23.5-37 против золота 180), тема ярмарки совпадает с
колесом и огоньками игры, нет тёплых пикселей. Если а покажется бедным, взять в, но ослабить листья/фонари у верхних углов (сделать
темнее/мельче). Не выбирать б из-за плёночного вида.

## Замеченное по ходу (не фон, нужно решить отдельно)
- Полоса внизу экрана под плитками (на 390x844 это y примерно 795-815, над плашкой «СУПЕР ПРИЗ») — тёплый розово-оранжевый градиент, это
  спрайт `more` внутри `homeUI`, а не фон. На холодном фоне он единственный тёплый кусок и выглядит чужим; при переходе на холодный фон
  его надо перекрасить (отдельная правка, в этом этапе не делалась).
- Старые боковые слои, ближние огни и лучи в макете выключены (как и в прошлый раз), в игре их нужно либо перерисовать холодными, либо убрать.

---

# Часть 2: новый фон в игре (ночной сад с фонариками, вариант «в» с доработками)

Фон «сокровищница» убран целиком (картинки в `trash/old-treasury/art/`, эскизы прошлого этапа `09-bg/` в `trash/old-treasury/review/`, остался `09-bg/mock-c.jpg`).
Фон главной показывает только `Backdrop`; тот же класс стоит на экранах профиля, редактора и в лаборатории. Комната (`nb_bg`) своя, её не трогали.

## Слои и запросы (ChatGPT, один новый чат, образец стиля `sketch-c.jpg`; по одной попытке на слой, все прошли)
Общая часть: «Image 1 is a STYLE sample only (night garden with paper lanterns, glossy hand-painted casual mobile game look) ... dark and cold
palette (deep indigo, blue-violet, plum), lanterns and lights only turquoise and pink-lilac. NO gold, NO red, NO orange, NO yellow. A place on Earth
at night (not space, no stars). No people, no text, no logos.» Затем:
- слой 1, дальний (`bg_far.jpg`): «FAR layer, 9:19.5, fully opaque and blurry: dark indigo sky fading to plum-violet near the horizon, far soft
  out-of-focus dark bushes at 65-75 % of the height with tiny muted turquoise and pink-lilac lights, a dark glossy stone path with soft reflections
  from 75 % down. NO foreground leaves, NO big lanterns, NOTHING in the top corners: the top 60 % is an almost flat dark soft indigo gradient».
- слой 2, ближняя листва (`bg_side_l/r.png`): «NEAR FOLIAGE FRAME, 9:19.5, background FLAT PURE GREEN #00FF00; big soft leaves and a few small violet flowers
  along the left and right edges for the full height (strips <= 22 % wide, wider only in the corners and at the bottom) and a thin band of leaves along the top
  edge (<= 8 %); mostly deep indigo and blue-violet, lilac and teal rim light, NO green leaves; centre >= 56 % empty green; NO lanterns, NO lights».
- слой 3, фонарики (`bg_lan_*.png`): «LANTERN SPRITES on flat green, 3:2, six separate hanging paper lanterns in a 3x2 grid, each with a short cord at the very
  top of its cell; top row 3 turquoise (large, medium, small), bottom row 3 pink-lilac (large, medium, small); glow stays inside the cell».
- свечение за колесом и свечения фонариков: не рисовалось, это белый мягкий круг `bg_glow.png`, который код красит и добавляет (`add`).
Сырые файлы: `trash/polish-09c/raw/` (far-1, side-1, lant-1). Обработка: `node tools/polish/bg-key09c.mjs`: дальний слой темнее на 10 % и ещё
темнее к низу (отражения дорожки не должны перебивать плитки); листва — ключ по зелёному, две полосы по 270 px; фонарики — ключ по зелёному, ореол
сброшен (у розовых ореол серо-бледный, для них свой ключ «розовее красного над зелёным» + закрытие дыры в белом ядре), обрезаны по контуру; потом `node tools/build-assets.mjs`.

## Что в коде
`src/ui/pixi/backdrop.ts` и `src/design/parts/backdrop.ts` переписаны; `src/design/art.ts`: 12 картинок фона вместо 5. Подробно — «Фон главной» в `docs/DESIGN-SYSTEM.md`.
Один тикер `core/loop.ts`, без фильтров. Фонарики качаются на шнуре и мерцают свечением (две волны, перемноженные), три светлячка (`update(t)`), параллакс
листвы и фонариков через `setCamera` / `setScroll`. `q=low` и ниже: без мерцания и светлячков; `lite`: фонарики не качаются; `prefers-reduced-motion`: всё стоит.
Фонарик со шнуром выше 100 px от верха не показывается (шапка чистая; на 320x480 верхние пропадают).
Заодно исправлено: качание дальнего слоя на ширине 844 открывало его правый край (полоска цвета страницы), диапазон прижатия теперь уже на размах качания.

## Другие файлы (точечно)
- `src/scenes/home.ts`: убраны 4 строки, которые писали `bd.rays.alpha/visible` (лучей у фона больше нет).
- `src/scenes/homeMore.ts` (`layoutGround`): розово-оранжевая полоса под плитками была `red6` + свечение `red4`, теперь `violet9` + `violet5` (цвет не в `design/parts/home.ts`).
- Остался без читателя токен `homeLook.life.raysAlpha` в `src/design/parts/home.ts` (чужой файл): убрать строку `raysAlpha: 0.55` (около строки 71).

## Числа (390x844, яркость 0..255; инструмент `tools/polish/bg-measure09b.mjs` на снимке без интерфейса)
| | за колесом | за бегущей строкой | за плашкой скидки | за плитками | золото рамок | золото / фон | тёплых пикселей |
|---|---|---|---|---|---|---|---|
| сокровищница (старая) | не мерили | | | | | | много |
| новый фон | 35.0 | 18.3 | 38.4 | 50.2 | 180.3 | 5.2 / 9.9 / 4.7 / 3.6 | 0 % |
Память (`budget.spec`): high / ultra 62.6 МиБ (предел 86; было 64.1), low 31.7 (36; было 31.4), lite 28.0 (32; было 27.0).

## Что на снимках
`after-390x844.jpg`, `after-402x874.jpg`, `after-320x480.jpg`, `after-844x390.jpg`, сравнение `old-vs-new-390x844.jpg`, оживление `life.jpg` (4 кадра верхней полосы, 1,7 с).
Читаются бегущая строка, плашка, плитки, дверь; под кнопкой профиля и валютами фонарей нет (в самом углу только листья); колесо горит на тёмном; видно сад с
фонариками, а не заливку. Листва на 320x480 и 844x390 к интерфейсу не липнет.
Что осталось: (1) в альбомной 844x390 видна почти только тихая середина дальнего слоя (cover режет сад), по краям листва и один фонарик — фон там спокойнее, чем на
телефоне; (2) вверху слева за кнопкой профиля чуть видны листья самого верха рамки (рамка «над шапкой», как просили); (3) фонарики по бокам колеса частично
закрыты колесом (видны только в боковых углах и над плашкой); (4) листья рамки резкие, а не размытые: «мягкие ближние» из запроса получились только частично;
(5) сборка для бота (`src/shop_bot/webapp/next/`) не пересобиралась.
