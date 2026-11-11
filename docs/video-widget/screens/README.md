# Скриншоты карточки покупки видео (PR 1)

Это настоящий шаблон `src/shop_bot/services/widgets/templates/video_widget.html`, собранный
`render.page("ru")`, с подставным `window.TelegramWidget`, который отдаёт заданное состояние.
Ширина 360 px, тёмная тема, русский язык. Сняты в Chrome, не в Telegram: шрифты и мелочи
отрисовки в клиенте могут отличаться (см. раздел 7.3 `docs/VIDEO_WIDGET_FINDINGS.md`).

| Файл | Экран ТЗ (раздел 5) | Состояние `s` |
| --- | --- | --- |
| `01-sel.png` | 1 | `sel` |
| `03-discount.png` | вид «Итого» со скидкой (для 3 нужна плашка, она в PR 2) | `sel`, `d` |
| `09-inv.png` | 9 | `inv` |
| `12-free.png` | 12 | `sel`, `fr` |
| `13-prep.png` | 13 | `prep` |
| `14-chg.png` | 14 | `chg` |
| `16-rate.png` | 16 | `sel`, `note` (локально, по ответу `RATE_LIMITED`) |
| `17-none.png` | 17 | `none` |
| `18-low-stock.png` | 18 | `sel`, `st` |
| `19-lim.png` | 19 | `lim` |
| `20-nopay.png` | 20 | `nopay` |
| `27-err.png` | 27 | `err` |
| `28-old.png` | 28 | `old` |

Состояния, которые приходят в PR 2 (2–8, 10, 11, 15, 21–26), здесь не показаны.

Как повторить: собрать страницу `render.page("ru")`, перед её `<script>` вставить
`<script>window.TelegramWidget={chatData:'<json состояния>',request:function(){return Promise.resolve({result:'<json>'})},onEvent:function(){},openTelegramLink:function(){}}</script>`
и открыть в браузере шириной 360 px. Нажатия проверены тем же способом: чип отправляет абсолютное
`v1:s:<rev>:<n>`, «Купить» отправляет `v1:c:<rev>:<n>:<сумма>:<nonce>`, «Оплатить» вызывает
`openTelegramLink` без запроса, промокод `<img src=x onerror=alert(1)>` выводится текстом.
