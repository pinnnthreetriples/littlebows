# Запросы для ChatGPT: фон главной из 3 слоёв

ChatGPT в ego-браузере не был залогинен (страница входа), поэтому слои НЕ сгенерированы, код игры не менялся.
Владельцу: войти в ChatGPT в ego-браузере, затем повторить поручение. Тексты запросов готовы.
Каждый запрос — в ОДНОМ новом чате, по порядку; к каждому приложить `art/bg2.jpg` как образец стиля.
Размер: портрет 1024x1536 (вертикальный).

## Общее описание стиля (повторять в начале каждого запроса)
Glossy casual mobile-game 3D illustration, carnival / lucky-show theme. Palette: deep violet-magenta at the top,
warm pink to orange-gold glow near the horizon, purple glossy panels, polished gold with red gems. One consistent
light source: a warm golden glow behind the centre, slightly above the middle of the frame. Soft, calm, low contrast,
smooth gradients, no tiny details in the centre. No text, letters, digits, logos or watermarks. No people, no
characters, no brands. No wheel, no UI frames, no buttons. Portrait 1024x1536.

## Слой 1. Дальний план (непрозрачный)
[Общее описание стиля] Create the far background layer: a sunset sky gradient, deep violet-magenta at the top turning
into warm pink and orange near the bottom horizon. Soft volumetric clouds, very faint light rays radiating from a hidden
source behind the centre (slightly above the middle), light haze. Very low contrast, nothing sharp or detailed in the
centre, calm and soft. Fully opaque, full-bleed.

## Слой 2. Средний план (прозрачный PNG)
[Общее описание стиля] Create the mid-ground stage layer as a transparent PNG (if transparency is not possible, use a
flat pure green #00FF00 background). On the left and right edges: folds of a velvet stage curtain with gold tassels and
the edge of a gold arch with string lights. At the bottom: a stage podium floor with a soft glossy highlight, darker
tone. The CENTRE must be completely empty and transparent (a wheel will be placed there: about 92% of the width, from
17% to 62% of the height). The top 14% of the image is calm and plain. The bottom 30% is calm and darker. Keep the
edge elements soft, not busy.

## Слой 3. Ближний план (на чисто чёрном)
[Общее описание стиля] Create the foreground glow layer on a PURE BLACK background (#000000): soft bokeh lights, a few
rare golden sparks, 2-3 blurred gold coins or stars near the edges only. The centre is empty black. No transparency
needed, no other background colour, no text.

## Как встроить после генерации
- `art/bg_far.jpg` (q~88), `art/bg_mid.png` (зелёный ключ вырезать скриптом на sharp), `art/bg_near.jpg`.
- Строки `bg_far/bg_mid/bg_near: big(...)` в `src/design/art.ts` вместо `bg2`; `Backdrop` — слои с параллаксом,
  методы `setCamera(k)`, `setScroll(y)`; числа в `src/design/parts/backdrop.ts`; прогон `tests/e2e/budget.spec.ts`
  (лимиты не поднимать: запас по памяти почти нулевой, дальний слой хранить маленьким).
