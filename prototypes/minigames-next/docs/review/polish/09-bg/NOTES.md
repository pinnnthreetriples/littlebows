# NOTES: новый фон главной (замечание 9, вторая постановка)

## Что сделано
Фон теперь сцена, а не градиент: «сокровищница» — зал под куполом с закатным небом, лучи света сверху, мраморный
пол с отражениями, по краям колонны с рубинами и занавесами, сундуки с золотом, огни и летящие монеты.
Три эскиза-направления (ChatGPT, образец стиля — ночная комната `nb_bg`, палитра заменена на тёплую): `sketch-a-theatre.jpg`
(зал казино-театра), `sketch-b-fair.jpg` (вечерний парк аттракционов), `sketch-c-treasury.jpg` (сокровищница). По одной
попытке на эскиз, все три удались. Макеты с интерфейсом: `mock-a/b/c.jpg` (эскиз подставлен вместо дальнего слоя,
остальное выключено; в макете «cover» режет края).

## Почему выбрана сокровищница (c)
- Монеты, рубины и сундуки это мир призов игры: фон про то же, что на колесе, а не просто «красиво».
- Отличается от синей ночной комнаты (там арка и сцена), но тот же глянцевый стиль и золото.
- Боковые колонны на всю высоту, пол в нижней трети и спокойное тёмно-винное поле за колесом: колесо, билет «КРУТИТЬ»,
  дверь, плашка скидки и плитки читаются лучше, чем на старом `bg2` (`old-vs-new-390x844.jpg`: старый / новый / сцена игры).
- (а) уже, чем с, но близок к комнате (занавес, арка, ковёр); (б) красив сверху, но почти без боковой жизни и со швом ковра.

## Слои (в том же чате ChatGPT, «та же сцена отдельным слоем»)
Запросы: общий блок — «Continue the SAME scene as the previous treasury-hall picture … This picture is ONE separate layer»; затем
- дальний: «FAR layer only: dome and sunset sky, golden rays, misty arched galleries, polished marble floor from 62 %; NO foreground columns, curtains, chests, coins; centre calm; opaque»;
- боковой: «SIDE layer only … on flat pure green #00FF00: left tall marble column wrapped in gold ribbon with rubies, curtain swag with tassel at the very top, open chest with coins at the bottom; right a counterpart; each full height, no wider than 17 %»;
- ближний: «NEAR glow layer only, on PURE BLACK: golden dust and sparks, bokeh in gold and pink, blurred coins and gems at the edges; centre 55 % empty black».
Эскизные запросы (по одному на направление): «full background scene … warm evening palette … top 14 % calm; centre 15–62 % calm soft field about 92 % width; bottom 32 % calmer, darker; rich detail at edges, top corners, far behind centre; no text/people/wheel/UI» + сцена: (а) luxurious theatre-casino hall …, (б) evening amusement park at sunset …, (в) fabulous treasury hall … .
По одной попытке на каждый слой. Сырые файлы: `trash/polish-09/raw/` (c-far-1, c-side-1, c-near-1, sk-*).
Обработка: `node tools/polish/bg-key.mjs` — дальний слой чуть темнее (яркость 0.9), боковой: ключ по зелёному + чистка каймы +
две полосы 270 px, ближний: две полосы 340 px; потом `node tools/build-assets.mjs`.

## В игре
- Картинки: `bg_far.jpg` (640), `bg_side_l/r.png` (900), `bg_near_l/r.jpg` (450); старые `bg_far/bg_mid/bg_near` в `trash/old-bg-09/`.
- `Backdrop`: дальний слой cover с фокусом на колесе; боковые полосы по высоте экрана с запасом снизу, видна часть колонны
  (`inset` 12 % ширины; на широком экране полоса растёт не больше чем в 1.5 раза); ближние полосы режимом `add`, дрейф и мерцание;
  `setCamera(k)`, `setScroll(y)`, `resize(w, h, cx, cy)` как раньше; на `lite` ближний слой скрыт.
- Лучи `Backdrop.rays` по умолчанию выключены через `renderable = false` (`backdropLook.raysOn`): сцена главной каждый кадр пишет
  `rays.alpha` и `rays.visible`, но `renderable` не трогает, поэтому в `src/scenes/**` менять ничего не нужно. Чтобы вернуть лучи,
  поставить `raysOn: true` в `design/parts/backdrop.ts`.
- Откуда вызвать параллакс (сцены не правились): `scenes/home.ts`: `this.bd.setCamera(k)` (0..1 вместе с зумом колеса) и
  `this.bd.setScroll(scrollY)` при прокрутке страницы.

## Память (budget.spec, свой билд)
high/ultra 64.1 МиБ (предел 86), low 31.4 (36), lite 27.0 (32). До новой версии было 59.2 / 30.2 / 25.9.

## Что дописать в docs/ASSETS.md
Фон главной: `bg_far` (JPG), `bg_side_l/r` (PNG с вырезанным зелёным ключом, полосы по краям на всю высоту), `bg_near_l/r`
(JPG на чёрном, режим add); готовить `node tools/polish/bg-key.mjs` из сырых рендеров; боковые полосы держать узкими.

## Проверки
`tsc`: упал только на чужих файлах (`games/wheel/spin.ts`, `round.ts`); `vitest` упал на design-guard из-за чужого
`games/wheel/burst.ts` (числа 0.8/30/0.9); мои файлы чисты. e2e `budget`, `matrix`, `memory` прошли; `shots` (home-game-turbo-win)
упал на `Cannot read properties of undefined (reading 'duration')` в чужих правках спина (в это время они ещё менялись).
