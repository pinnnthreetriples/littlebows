# Премиум-видео, гифки на экранах, двухуровневое меню: спецификация

Статус: черновик для согласования, 2026-12-04. Код не написан. Ветка спецификации: `claude/premium-video-sold-out-3ce890`, база `d482e67` (main).
Все ссылки `путь:строка` проверены по коду на этой базе. Пометка «вывод» — рассуждение, которое по коду не проверялось.

Дополнение 2026-12-20: Discord-бот и оплата Heleket удалены (ветка `fix/remove-discord`); всё, что здесь сказано про Discord и Heleket, — история.

## 1. Что получает клиент

```
Главное меню · «🎬 Купить видео»
        │
        ▼
  Экран «Выбор»  (картинка или гифка сверху)
  [ Обычное видео ]  [ 💎 Премиум видео ]  [ ⬅️ Назад ]
        │                         │
        ▼                         ▼
 «Обычное видео»           «Премиум видео»
 гифка сверху + текст      один выпуск в продаже → сразу его карточка
 [1 видео][5 видео]        несколько → список выпусков → карточка
 [Своё количество]
 [⬅️ Назад]
```

Карточка премиум-видео (экран с медиа-тизером выпуска) бывает в четырёх состояниях:

| Состояние | Текст | Кнопки |
|---|---|---|
| В продаже | название, описание, «Осталось 3 из 10», цена | «💎 Купить», «⬅️ Назад» |
| Все оставшиеся копии сейчас оплачивают | то же + строка «Копии сейчас оплачиваются, загляните позже» | «🔔 Сообщить, когда появится», «⬅️ Назад» |
| Распродано | «Распродано» (медиа со спойлером) | «🔔 Сообщить, когда появится», «⬅️ Назад» |
| Уже у вас | «✅ Уже у вас» | «📂 Мой архив», «⬅️ Назад» |

Распродано по-настоящему: счётчик уменьшается только с оплаченными копиями. Владелец может вручную включить статус «Распродано» (маркетинговый приём), это отдельный переключатель в карточке выпуска.

На любом экране бота можно поставить фото, гифку или видео сверху над текстом.

## 2. Решения

### 2.1. Решено владельцем

1. Один пост в премиум-канале = одно премиум-видео с собственным тиражом и ценой.
2. Только Telegram. Discord не получает премиум; его экраны продолжают работать как сейчас.
3. На экране одно медиа, одно на все языки (без отдельных гифок по языкам).
4. Премиум-канал настраивается рядом с каналами основным и новичков («Видео › Каналы»).
5. Всё настраивается из админки без участия разработчика: медиа, тексты, цена, тираж, статус, расписание.
6. Меню «Купить видео» становится двухуровневым: «Обычное видео» и «Премиум видео». Выбор виден всегда; когда премиума в продаже нет, экран «Премиум раскуплен, ожидайте пополнения эксклюзива» (текст редактируемый).
7. Автоматических возвратов нет: «Копии закончились, обратитесь в поддержку».
8. Видео для новичков берутся из канала новичков независимо от покупок премиума.

### 2.2. Решения по умолчанию, ждут подтверждения (раздел 13)

В тексте помечены «(по умолчанию)». Если владелец решит иначе, меняется только указанное место.

## 3. План PR

Порядок обязателен: у каждой миграции одна голова `down_revision`. Следующий PR берётся от `main` после слияния предыдущего, иначе Alembic получит две головы и `upgrade head` упадёт. Нынешняя голова: `t9ownerdiscord` (`alembic/versions/t9ownerdiscord_owner_discord_admin.py:10`).

| PR | Содержание | Миграция | Данные удаляются или переписываются | Флаг | Риск |
|---|---|---|---|---|---|
| A | Медиа-слот на экранах: фото, гифка, видео, спойлер, текст над медиа | `u1screenmedia`: добавляет колонки | нет | нет (по умолчанию фото) | низкий |
| B | Двухуровневое меню | `u2videomenu`: переименование ключа экрана, правка действий кнопок | **да, переименование и перенос правок владельца** | нет | средний |
| C | Роль «премиум», третий канал, защита всех пулов видео от утечки | `u3videoroles`: колонка роли, перенос `starter_only` | нет | нет | средний |
| D | Выпуски: модели, резервирование копий, оплата, выдача, возвраты, статистика | `u4premium`: три таблицы | нет | `premium_sales` | высокий (деньги, гонки) |
| E | Экраны клиента, карточка в админке, настройки, переводы | нет | нет | `premium_sales` | низкий |
| F | Ожидание («Сообщить, когда появится»), рассылка ждущим, догрузка копий | нет (таблица создана в `u4premium`) | нет | `premium_sales` | низкий |
| G | Позже: окна продаж, раннее окно для постоянных, статистика по выпускам | да | нет | | |

Зависимости: B не зависит от A (но с A меню получает гифку). D зависит от B и C. E зависит от D. F зависит от D и E.
Выбор «Обычное/Премиум» появляется у клиентов уже после PR B. Премиум становится покупаемым, только когда владелец публикует первый выпуск (после E); до тех пор клиент видит `premium_empty`. Перед первой публикацией проверить покупку своими звёздами на скрытом выпуске с тиражом 1.

AGENTS.md: миграция, которая переписывает данные, идёт отдельным PR с пометкой. Это PR B.

## 4. PR A: медиа-слот

### 4.1. Что есть сейчас

- Экран хранит одно фото: `Screen.photo_file_id` и `ScreenVersion.photo_file_id` (`src/shop_bot/db/models/content.py:15,34`), в `Rendered.photo` (`services/render.py:35`).
- Отправка только `send_photo`, правка только `InputMediaPhoto` (`services/messages.py:50-60,71-97`, `handlers/ui.py:18-38`).
- Редактор принимает только фото и отвечает «Пришлите картинку как фото, не файлом» (`handlers/admin/screen_edit.py:79-90`).
- Версии и откат хранят только `photo_file_id` (`repos/screens.py:25-34`).
- Discord показывает фото через кэш `photos.py` и создаёт ссылку из `photo_file_id` (`discord_ui/layout.py:79-80`, `payload.py:49-77`).
- aiogram 3.31.0 (`uv.lock:20`). Проверено по установленному пакету: `send_animation`, `send_video`, `send_photo` имеют `has_spoiler` и `show_caption_above_media`; `InputMediaPhoto/Animation/Video` тоже; у `Message` есть `animation`, `video`, `document`, и при `animation` заполнен и `document`, поэтому `animation` проверяется раньше `document`.

### 4.2. Схема

`photo_file_id` остаётся и становится «идентификатором файла медиа». Переименование не делаем: откат кода не откатывает миграции (раздел 11), старый код упал бы на каждом экране.

На `screens` и `screen_versions` добавить (рядом со стилем `alembic/versions/t1triessource_bonus_tries.py`, `render_as_batch=True` в `alembic/env.py:15`):

| Колонка | Тип | По умолчанию |
|---|---|---|
| `media_kind` | `String(12)`, not null | `'photo'` |
| `media_spoiler` | `Boolean`, not null | `0` |
| `media_caption_above` | `Boolean`, not null | `0` |

Заполнять данные не нужно: SQLite подставит значения по умолчанию. Каждый шаг миграции защитить проверкой существования колонки: DDL в SQLite не откатывается транзакцией, и падение посередине иначе даёт «duplicate column» при повторном запуске.
Откат миграции: сначала `UPDATE … SET photo_file_id=NULL WHERE media_kind != 'photo'`, затем удаление колонок (иначе старый код вызовет `send_photo` с file_id видео). `tests/unit/test_migrations.py:15` сверяет модели и миграции.

### 4.3. API

- `services/render.py`: `Media(file_id, kind, spoiler=False, caption_above=False)` (frozen dataclass) и `Rendered.media: Media | None`. Поле `Rendered.photo` остаётся настоящим полем, не свойством: им пользуются `services/repeat/content.py:111-115`, `services/screens.py:67`, `handlers/admin/screen_edit.py:39` (`rendered.photo = None`) и тесты (`test_layout.py:36,38`, `test_messenger_photo.py`). `photo` означает «file_id фото» и заполняется только для `kind == "photo"`; `__post_init__` приводит одно к другому (`photo` без `media` превращается в `Media(photo, "photo")`). Discord читает `photo` и продолжает работать без правок.
- `services/screens.py` `compose`: параметр `media: Media | None` вместо `photo`/`own_photo` (`own_photo` никем не вызывается, `:39`). Выпуск премиума подставляет в карточку свой тизер через `media=`.
- `services/messages.py`:
  - `send_media(bot, chat, screen)` выбирает `send_photo`, `send_animation` или `send_video`; медиа вторым позиционным аргументом во всех трёх, `has_spoiler` и `show_caption_above_media` передаются как `True` или `None`.
  - `input_media(screen)` строит `InputMediaPhoto/Animation/Video`; используют `edit_by_id` и `handlers/ui.py::_edit`.
  - В `_fallback` (`messages.py:31-34`) последним шагом: при `TelegramBadRequest` на экране с медиа отправить текстовый экран (`replace(screen, media=None, text=text or EMPTY_TEXT)`), с предупреждением в лог. Тогда покупка не ломается из-за протухшего file_id (например, после смены токена бота). Цикл повторов есть только у `send()`. `edit_by_id` и `_edit` вызывают API напрямую (`messages.py:71-97`), но превращают `BadRequest` в `False` (`messages.py:95-96`, `ui.py:41-45`), и вызывающий откатывается на `send()`. Так защищены все потоки.
- `handlers/ui.py::_edit`: вместо `message.photo` использовать `has_media(message) = photo or animation or video`. Правка на месте разрешена для пар фото/гифка/видео (по документации `editMessageMedia`; вывод: переход «текст ↔ медиа» на месте не использовать). Правило «если у старого сообщения и нового экрана разное наличие медиа, отправить заново» остаётся (`ui.py:20-38`, `:59`).
- Доставленные видео не затрагиваются: у них пустая клавиатура (`services/video_media.py:34`).

### 4.4. Редактор (Telegram)

Новый модуль `handlers/admin/screen_media.py` (в `screen_edit.py` 213 строк, лимит 300 — без выноса не поместится) и сервис `services/media_upload.py::to_media(bot, chat_id, data, filename, mime) -> Media` (сервисы не импортируют handlers, `test_slop.py`).

Принимается, в таком порядке: `message.animation`, `message.video`, `message.photo[-1]`, затем `message.document` с MIME гифки или видео либо расширением `.gif .mp4 .webm .mov`.
- `.gif` документом становится анимацией, `.mp4` документом — видео (по умолчанию). Гифка из клиента Telegram приходит как анимация.
- Лимит 10 МБ (по `file_size` до скачивания). Сообщения: «Файл больше 10 МБ.», «Нужно фото, GIF или видео (до 10 МБ).», «Telegram не принял файл: …».
- Документ скачивается (`bot.download`, как в `video_starter_inputs.py:100`) и отправляется в чат администратора через `send_animation`/`send_video` с `disable_notification=True`, берётся `sent.animation or sent.video`, сообщение удаляется (шаблон `discord_ui/admin/photo.py:68-80`).

Панель «Медиа» (вместо `_ask_photo`, `screen_edit.py:183-189`):
- строка состояния: «Медиа: GIF, 3,2 МБ. Подпись: 412 из 1024»;
- «🗑 Убрать медиа» (если есть), «🙈 Спойлер: вкл/выкл», «⬆️ Текст над медиа / ⬇️ под медиа», «Отмена»;
- тумблеры — новые действия `EditCb` `mspoiler`, `mabove`; в `SCREEN_ACTIONS` их не добавлять (его импортирует Discord, `editor.py:210`);
- действия `photo` и `nophoto` не переименовывать (старые инлайн-клавиатуры в чатах содержат `e:photo:<id>`); `nophoto` сбрасывает вид, спойлер и положение текста в значения по умолчанию;
- при замене медиа спойлер и положение текста сохраняются (по умолчанию);
- «Открыть как клиент», «Сохранить», «Отмена», откат версий работают как сейчас; `_pending_from` и `_apply` переносят вид и флаги.
- Кнопка «🖼 Фото» в админ-строке экрана (`services/screens.py:19`) и в хабе (`screen_edit.py:130`) становится «🖼 Медиа»; в хабе строка «Медиа: фото/GIF/видео/нет» (`:122`).

Исправить заодно ошибку предпросмотра: `_preview` добавляет около 40 знаков после того, как `compose` уже обрезал до 1024 (`screen_edit.py:44-48`). Префикс передавать в `compose` как `head=`.
При включении медиа проверять подпись во всех языках `screen.texts` и предупреждать, если какой-то перевод длиннее 1024 (сейчас он молча обрежется «…»).
Живого счётчика при наборе у бота быть не может: длина показывается в подсказке и в панели, жёсткая проверка `text_problem` («Сократите на N») остаётся.

### 4.5. Резервные копии, Discord, прочее

- `services/backup.py:44-46` собирает только `Screen.photo_file_id`, `:70` называет файлы `.jpg`; `restore.py:25-28,36-38` перезаливает через `send_photo`. Изменить: собирать `(file_id, kind)`, имена по расширению, в манифест добавить `kinds` (отсутствие = фото), в `restore` выбирать метод и поле ответа по виду. `PHOTO_COLUMNS` (`restore.py:25-28`) и сбор id в `backup.py` расширяются на `premium_offers.media_file_id` в PR D. Версии экранов в бэкап не попадают (существующий пробел); протухший id теперь деградирует в текст.
- Бэкап уходит администраторам одним документом (`handlers/admin/backup.py:24-28`), у ботов лимит около 50 МБ (вывод): добавить предупреждение, если суммарный размер медиа велик.
- Discord: `layout.py:79-80` и `payload.py` продолжают читать `rendered.photo` (для гифки и видео оно пустое), экран выходит текстом. `discord_ui/admin/photo.py:94` дополнительно проставляет `kind="photo"`; ожидающий `pending`, созданный до деплоя и без вида, трактовать как фото. Discord-админ по-прежнему грузит только изображения.
- Рассылки (`broadcast_send.py:29`, `services/repeat/content.py:29-36`) вне объёма: гифка в них по-прежнему не принимается, ничего не ломается.
- Мини-приложение экраны не читает (grep `webapp/` пуст).
- Уведомления (`services/notices`) идут через `compose()` и `edit_by_id`, получают медиа автоматически.

### 4.6. Тесты и размер

Затронутые тесты: `tests/handlers/test_admin_edit.py` (299 из 300 строк — правка одной строки `:122`, новое в новые файлы), `tests/handlers/harness.py` (+`send_animation`, `send_video`, `_message_for` для анимации и видео), `tests/unit/discord_ui/test_layout.py`, `test_messenger_photo.py`, `test_photos.py`, `admin/test_photo.py`, `tests/unit/test_backup.py`, `test_migrations.py`.
Новые: миграция вверх и вниз; `send_media` для трёх видов с флагами; матрица правок (фото↔гифка↔видео, текст↔медиа даёт повторную отправку); деградация в текст при `BadRequest`; редактор для фото, анимации, видео, gif и mp4 документом, лимит 10 МБ, подпись выше 1024; тумблеры, сохранение, отмена, откат между видами; бэкап и восстановление гифки и видео; Discord игнорирует гифку и видео.
Размер: около +260 строк кода, +300 строк тестов. `messages.py` вырастет до 140 строк, `restore.py` и `backup.py` небольшие правки.

## 5. PR B: двухуровневое меню

### 5.1. Как сейчас

`sys:videos` и `screen:videos` ведут в одно место: имя представления `@view("videos")`, иначе обычный `compose(key)` (`handlers/context.py:69-75`, `services/render.py:62-65`, `handlers/user/navigation.py:41-46`). Поэтому любая кнопка с `sys:videos` откроет то, чем станет представление `videos`.
- Кнопка главного меню `sys:videos`: `services/seed_data.py:127` (кнопка reply-клавиатуры, `handlers/user/menu.py:54-62`).
- `videos_view` (`handlers/user/videos.py:29-44`), запасной экран `videos_soon` (`:34`, `seed_data.py:53-57`), `video_count` и его «Назад» (`seed_data.py:16-20`, `BACK_VIDEOS` `:5`).
- `Kind.back = "videos"` (`services/videos.py:128`), использует `handlers/user/pay.py:49-53` и Discord `discord_ui/views/pay.py:89`.
- Остаются на `sys:videos` и теперь откроют выбор: уведомления (`services/notices/rules.py:33`), пресет рассылок (`services/link_buttons.py:41-45`), старые кнопки в БД.

### 5.2. Ключи и поведение

| Ключ | Что |
|---|---|
| `videos` | экран выбора (новый, `compose()` по DB-экрану) |
| `videos_regular` | нынешний экран (правки владельца переезжают сюда) |
| `videos_premium` | точка входа в премиум: показывает список выпусков, карточку выпуска или экран `premium_empty`, если выпусков в продаже нет (в PR B всегда `premium_empty`) |

Выбор «Обычное / Премиум» виден клиентам всегда (решение владельца). Когда выпусков в продаже нет, премиум открывает экран `premium_empty` с текстом вроде «Премиум-видео раскуплены. Ожидайте пополнения эксклюзива» и кнопкой «🔔 Сообщить, когда появится» (общая подписка без привязки к выпуску: её уведомляют, когда владелец публикует новый выпуск, PR F). Текст редактируется в «🎨 Тексты и кнопки».
«Назад» с обычного экрана и с `videos_soon` ведёт на выбор (`sys:videos`), «Назад» выбора ведёт домой. В тестах «Купить видео» нажимают около 17 файлов в `tests/handlers`: после выбора добавляется шаг «Обычное видео», их придётся поправить в PR B.
Отдельный флаг для меню не нужен. Остаётся аварийный выключатель продаж `premium_sales` (по умолчанию `1`, `repos/settings.py:6` DEFAULTS, `get_bool`): при `0` новые резервы не создаются, клиент видит `premium_empty`, уже оплаченные и зарезервированные копии выдаются. Переключатель — кнопка «💎 Продажи премиума: вкл/выкл» в панели «🎬 Видео» (`handlers/admin/videos.py card_panel`), только главный админ (прецедент `handlers/admin/settings.py:206`; AGENTS.md запрещает править БД по ssh). В `handlers/admin/settings.py` не добавлять (282 из 300 строк).
Кнопка «Премиум видео» видна всегда, `hide` для неё не нужен.

Изменения в коде: `Kind.back = "videos_regular"`; `BACK_VIDEOS` в seed → `sys:videos_regular`; `videos_view` разделяется на выбор и `videos_regular_view`; `_admin_rows` читает экран `videos_regular` (`videos.py:48`); `SYS_LABELS` (`services/actions.py:19-20,28`) получает `videos_regular`, `videos_premium`; редактор открывает `open_view(ctx, screen.key)` (`screen_edit.py:28-32`), поэтому у каждого нового ключа должно быть своё `@view`.

Discord: выбора нет. Зарегистрировать `@dview("videos", "videos_regular")` на существующей функции (`discord_ui/views/catalog.py:49`), собирающей `videos_regular` или `videos_soon`, «Назад» домой тем же `rebind`. `videos_premium` в Discord не регистрировать: кнопка скрыта.

### 5.3. Миграция `u2videomenu`

В репозитории ни одна миграция не переименовывает ключ экрана; образец идемпотентности: `t8discordwheel_wheel_button.py:51-78` (нет `main` — выйти, нет якоря — не трогать, вставлять только если нет). Правки текста только `WHERE text = :old`, как в `c3d8f1a5e692_new_main_menu.py:71`; переадресация действий без затирания подписи: `b6e2c9a4d718_promo_codes.py:138-143`.

Шаги (все `UPDATE` по `id`, константы замороженные внутри файла):
1. Если нет `main` — выйти (чистая БД: создаст `seed`).
2. Если есть `videos` и нет `videos_regular`: `UPDATE screens SET key='videos_regular' WHERE id=:old`. Сохраняются id, текст, entities, `texts` (переводы), `photo_file_id`, версии (`screen_versions` по `screen_id`, `content.py:28-37`) и кнопки. Заголовок менять только если `title='Купить видео'` (чтобы в списке редактора не было двух одинаковых).
3. «Назад» у `videos_regular`: действие `screen:main` → `sys:videos` (если владелец не менял); «Назад» у `video_count`: `sys:videos` → `sys:videos_regular`. Кнопки других экранов с `sys:videos` не трогаются: они попадут на выбор.
4. Вставить новый `videos` (выбор): «Обычное видео» (`sys:videos_regular`), «Премиум видео» (`sys:videos_premium`, success), «Назад» (`back("⬅️ Назад","screen:main")`: стиль danger, значок `5249324237650414347`, `services/seed_buttons.py:1-10`). `texts='{}'`.
5. Откат: удалить выбор и `videos_premium` (кнопки, версии, экран), переименовать `videos_regular` обратно, вернуть два действия.

Старт приложения: сначала `upgrade()`, затем `seed()` (`main.py:115-119`); `_seed_screens` создаёт только отсутствующие ключи и ничего не перезаписывает (`seed.py:19-38`), повторный старт ничего не меняет. `videos_premium` создаёт только `seed`. Свежие и тестовые БД идут через `create_all` и `seed` без миграций (`tests/conftest.py:60-72`): паритет держать тестом по образцу `test_tariffs_migration.py:57-60` (константы миграции равны `seed_data.SCREENS[...]`).
`tests/unit/test_videos_migration.py:44-51` сравнивает замороженные константы `a7c4e9b2d813` с текущим seed; тест `:74-98` ещё прогоняет полный `upgrade` и откат к `BEFORE`, поэтому откат `u2videomenu` обязан его пережить. `videos` и `video_count` исключить из сравнения с комментарием про новую ревизию.

Переводы: все 11 файлов `src/shop_bot/locales/*.json` (`ar de en es fr it nl pl pt tr uk`) обязаны содержать одинаковые ключи (`tests/unit/test_locales.py:23-35,53-62`): каждый seed-экран с текстом, каждая кнопка не-slot и каждый литерал `t("…")`. Заложить около 3 экранов и 4 кнопок ×11 файлов.

## 6. PR C: роль «премиум», третий канал, защита от утечек

### 6.1. Роль

Решение (по умолчанию): колонка `video_links.channel_role String(8)` со значениями `regular|starter|premium`, не булев `premium` рядом с `starter_only`. Причины: итоговый порядок (`premium > starter > regular`) даёт `max`, состояние «starter и premium одновременно» невозможно, слияние дублей простое. Назвать именно `channel_role`, чтобы не пересекаться с игровыми `tier`/`role` (`handlers/admin/game_prizes.py:26`, `services/games/play.py:120`) и чтобы архитектурный тест не ловил ложные совпадения.
`starter_only` остаётся как зеркало для безопасного отката: `starter_only = channel_role != 'regular'`, пишет только модуль ролей. Тогда при откате кода премиум-строка в старом коде выглядит «особой», а не обычной. (По умолчанию; можно не делать.)

Миграция `u3videoroles`: `add_column channel_role` с `server_default='regular'`; `UPDATE video_links SET channel_role='starter' WHERE starter_only=1`. Добавление колонки с константой в SQLite ничего не перестраивает, `UPDATE` одной короткой командой. Ничего не удаляется. Откат кода не откатывает миграцию, зеркало делает его безопасным.

### 6.2. Центральный модуль `repos/video_roles.py`

`regular()`, `starter()`, `premium()`, `ordinary(platform)` (заменяет `deliverable()` из `repos/video_discord.py:13-21`: у Telegram-премиума нет источника Discord, и `deliverable` пропустил бы его), `stronger(a, b)`, `promote(session, link, role)`, `assign(session, main, starter, premium)`.
Правила `assign`: каналы по порядку main, starter, premium; премиум никогда не понижается; видео, стоящее в живом слоте или плане новичка (`VideoStarterSlot`, неисполненный `VideoStarterItem`), не повышается, возвращается как конфликт (админу предупреждение, роль не меняется, выпуск не создаётся).

Архитектурный тест `tests/architecture/test_video_roles.py` в стиле `test_slop.py` (AST по `PY_FILES`): имена `channel_role` и `starter_only` допустимы только в `repos/video_roles.py` и `db/models/videos.py`. Второй тест: файл в `repos/` или `services/`, импортирующий `VideoLink`, обязан импортировать `video_roles` либо находиться в проверенном списке роле-нейтральных файлов (список в отчёте исследования: `video_aliases`, `video_source_index`, `video_removal`, `video_history`, `video_delivery*`, `video_sequence`, `video_media`, `video_peek`, `order_card`).

### 6.3. Карта утечек (где чужой пул читает видео)

Обычный пул → `regular()`:
`repos/videos.py:47` (`count`: все счётчики, каталог клиента `handlers/user/videos.py:32`, Discord `catalog.py:52`, напоминание `services/games/reminder.py:87`, `services/video_starter.py:24,58,65,72`); `:142` и `:163` (`pick`); `repos/video_channels.py:47` (`_telegram_archive`, а значит `archive_split` и «убрать видео других каналов» `retire_others`), `:138,147` (`_ordinary_count`, `_save`); `repos/video_discord.py:13-21`.
Пул новичков → `starter()`: `repos/video_starter.py:76` (`inventory`), `:59-61` `sequence()` и `:141-150` `_planned` сейчас вообще без фильтра роли: сделать фильтр (отказ закрыто: если видео позже стало премиумом, оно уйдёт из плана, и покупатель увидит «нет в наличии», а не получит премиум).
Писатели роли: `repos/video_channels.py:83-91` (`_roles`), `repos/video_starter.py:19-39` (`classify_sources`; сейчас главный канал, сработавший на премиум-файл, понизит его до обычного, поэтому премиум исключать из каждого понижающего выражения), `repos/video_capture.py:65-66` и `repos/video_source_bindings.py:105` (слияние дублей булевым ИЛИ → заменить на `stronger()`).
Прочее: `repos/videos.py:113` `remove_links` («➖ Удалить») отказывает для премиум-ссылок и отправляет в раздел «Премиум» (по умолчанию); `:55` `uncached_posts` считает и премиум (допустимо); `repos/videos.py:178` `sold()` остаётся для `Order.source=="video"`.
Нет доступа к пулу (проверено grep): `repos/repeat*`, `services/repeat/*`, промокоды и рефералы, `services/notices`, API мини-приложения (идёт только через `services/games`).
Discord: `repos/video_discord.py:24-45` создаёт `VideoLink` с ролью по умолчанию `regular`, значение по умолчанию не менять; `retire` (`:48-61`) трогает только строки с `VideoDiscordSource`; в `discord_ui/admin/videos.py:46-49` строка вставляется после `lines[:4]` из `handlers/admin/videos.py:card_panel`, поэтому перед индексом 4 ничего не добавлять, третью строку («📺 Каналы…») расширить.

### 6.4. Каналы

Новая настройка `video_premium_channel` (отсутствующая строка читается как `""`, `repos/settings.py:44-46`).
Сейчас код рассчитан ровно на два канала: `VideoChannelsRepo.configure/_save/swap/accepts/_locked_sources/_roles/retire_others/archive_split/_ordinary_count` и `handlers/admin/video_sources.py`. Обобщение на три роли, с сохранением тонкой логики:
1. Сторожок устаревания: `saved != expected_other[0]` → отказ (настройки могут измениться за время `await get_chat`). Теперь `expected_others` по двум остальным ролям, `set_channel` делает до двух `get_chat`.
2. Сравнение с отрезанием `-100` у обеих сторон.
3. Отказ, если другой канал ещё не разрешён из `@name` в число (различие не доказать); проверка срабатывает только при непустом новом канале, «0» её пропускает.
4. При успехе сохранённый `@name` другой роли переписывается числом, `bind(resolved,{saved})` привязывает старые публичные ссылки внутри `begin_nested` (`repos/video_channels.py:97-132`, `handlers/admin/video_channels.py:38-64`).
`configure` сейчас 36 строк, лимит функции 50: вынести источники, `route` и проверку различия в новый `repos/video_channel_sources.py`; около 25 вызовов `configure` в тестах: оставить совместимую подпись с ключевым параметром по умолчанию.

`accepts()` (`video_channels.py:38-41`, единственный вызывающий `handlers/channel.py:29`) заменяется на `route(chat_id, username) -> Role | None`; порядок проверки premium, starter, main (отказ закрыто). Кандидата `@username` пропускать, если username `None` (иначе `"@none"`).
`swap` (`:159-178`) остаётся для main и starter, премиум не трогает.

Смена или отключение премиум-канала: не вызывает `_reset_offer` (`:93-95`, это подборка новичков), никого не снимает с продажи, не трогает `VideoIssue`, `VideoDelivery`, проданные выпуски. Перестаёт подхватывать новые посты. Видео остаются премиумом, неопубликованные выпуски остаются (файл хранится по `file_id`). Экран «Премиум» показывает «из прежних каналов: N».
Подключение канала, в котором уже есть обычные видео: подтверждение «N видео этого канала сейчас в обычном архиве, они станут премиум и уйдут из обычной продажи; уже выданные покупателям сохранятся» (по образцу `ArchiveSourceRequired`); без подтверждения роли не меняются.
Нельзя назначить основным или каналом новичков канал, в котором есть премиум-видео (иначе `_roles(main)` их понизит).
Дубликат одного файла в двух ролях: побеждает сильнейшая (`premium > starter > regular`); если файл в живом плане новичка — повышение блокируется, админ получает предупреждение.

Захват (`handlers/channel.py` → `videos.capture` → `video_capture.py`): `classify_sources` расширяется на третью роль; добавить `capture_post()` с результатом `CaptureResult(link_id, created, role, skipped)`, `capture()` остаётся обёрткой над bool (около 8 тестов проверяют его возврат). Подпись поста для описания выпуска: текст и entities (`message.caption`, `message.caption_entities`, сохраняются через `dump_entities`, как у экранов и тарифов), поля `caption: str = ""` и `caption_entities` последними в `ChannelVideo` (`services/channel_posts.py:17`), чтобы позиционные конструкторы не ломались; в тестах `SimpleNamespace` без `caption` — через `getattr`. Пересылка поста администратором в «Добавить ссылки» тоже идёт через `capture` (`handlers/admin/video_archive.py:145`) и должна пройти тот же помощник.
Админ-уведомление (`channel.py:57-63`) для премиума не говорит «добавлено в архив» и не печатает обычный счётчик: «💎 Новое премиум-видео из «{title}» (пост №N). Черновик выпуска создан: задайте цену и тираж в «Видео › Премиум»» (в PR C без слова про черновик, пока модели нет; черновик создаётся в PR D). Если файл повышен из обычного архива — добавить строку-предупреждение.
Событий удаления постов в Telegram нет (`channel_post`, `edited_channel_post`): выдача идёт по сохранённому `file_id`, делать ничего не нужно. Замена медиа в том же посте отклоняется как сейчас (`video_capture.py:35-44`). Альбом: по выпуску на каждое видео (по умолчанию).

### 6.5. Админка «Видео › Каналы»

Панели Python (через `panel()`, `handlers/admin/common.py:82`), правило DB-экранов к ним не относится (`tests/architecture/test_editable_screens.py:11,65` сканирует только `handlers/user/*.py`).
- `overview()` (`video_sources_view.py:39-59`): блок «3️⃣ Премиум · ограниченные выпуски» и кнопка «💎 Премиум-канал».
- `video_sources.py`: `PROMPTS["premium_change"]`, `SCREENS["premium_channel"]`, `["premium_channel_apply"]` (имя `premium` занято разделом выпусков в PR E); текст запроса как у новичков, но без «подборка выключится»: «Выпуски и купленные видео не меняются». Новые действия вынести в `video_premium.py` и `video_premium_view.py` (`video_sources.py` 214 строк, `video_sources_view.py` 160).
- Экран «Премиум-канал»: канал, «🎞 Видео канала: N · готовы к выдаче: R» (готовность по `has_file`, `services/video_starter_scan.py:12`), «в продаже: S» (после PR D), «🔁 Сменить канал / ➕ Подключить канал», «⬅️ Каналы».
- Прочие счётчики: `handlers/admin/videos.py:27-28` (+«премиум …»), `handlers/admin/menu.py:35-41` (+`premium_line`).

### 6.6. Тесты PR C

`tests/unit/test_video_roles_leak.py`: по одному видео на каждую роль плюс Discord-видео через `capture`; каждое чтение пула возвращает только свою роль (`count`, `pick(user, 99)` с веткой повтора, `capacity`, выдача подарков, игровой пул, `retire_others`, `archive_split`, `inventory`); один и тот же файл в main и premium в обоих порядках (премиум побеждает); после `swap` и смены основного; блокировка повышения при живом плане новичка.
`test_premium_channel_config.py` (различие трёх ролей, `@username`, сторожок, «0» не сбрасывает подборку новичков), `test_premium_capture.py` (повтор и правка, замена медиа, текст уведомления), тест миграции, `tests/handlers/test_video_premium_admin.py`, архитектурный тест. Существующие файлы с проверкой роли: `test_channel_capture.py`, `test_video_channel_roles.py`, `test_video_channel_guards.py`, `test_legacy_video_channel_binding.py`, `test_video_pick.py`, `test_starter_*`, `test_video_starter_migration.py`, `tests/handlers/test_video_sources.py`, `test_video_channel_replace.py`, `discord_ui/test_archive_ingest.py`.
Размер: около +450 строк кода, +300…400 строк тестов; `repos/video_channels.py` 178 → до 230 после выноса.

## 7. PR D: выпуски, покупка, тираж

### 7.1. Данные (`db/models/premium.py`, миграция `u4premium`)

**`premium_offers`**: `id`; `link_id` FK `video_links` `RESTRICT`, UNIQUE (PRAGMA foreign_keys включён, `db/session.py:19`); `name`, `names` JSON; `description`, `entities`, `texts` JSON (по образцу `FullAccessTariff`, `db/models/tariffs.py`, `services/tariff_texts.py`; автоперевод через новые виды `premium_name`, `premium_text` в `services/auto_translate.py:116-121,192`); `media_kind`, `media_file_id` (тизер, формат слота из PR A); `price_stars`, `price_cents`; `stock_total` с CHECK ≥ 0; `status` ∈ `draft|on_sale|hidden|sold_out_manual`; `starts_at`, `ends_at` (nullable, используются в PR G); `position`; `created_at`.
Продано **не хранится счётчиком**: `count(premium_purchases WHERE status='sold')`. Автоматическое «распродано» тоже вычисляется (`доступно ≤ 0`), в статус не пишется (счётчик расходится при возврате, сбое, догрузке).

**`premium_purchases`** (резерв, покупка и возврат в одной таблице; `Order` создаётся только при выдаче, а `VideoIssue` не знает выпуск):
`id`; `offer_id` FK `RESTRICT`; `user_id` FK `users` `CASCADE`; `invoice_id` FK `SET NULL` UNIQUE; `status` ∈ `held|sold|released|refund_due|refunded`; `expires_at` (для резерва); `order_id` FK `SET NULL`; `created_at`.
Одна копия на покупателя: `Index("uq_premium_one_copy", offer_id, user_id, unique=True, sqlite_where=text("status IN ('held','sold')"))`. Индекс `(offer_id, status)`.

**`premium_waiters`** (создаётся в `u4premium` вместе с остальными, PR F добавляет только код): `id`; `offer_id` FK `CASCADE`; `user_id` FK `users` `CASCADE`; `created_at`; `notify_due` bool; `notified_at`; UNIQUE `(offer_id, user_id)`, индекс `(offer_id, notify_due)`.

`Order.source = "premium"` (7 знаков, влезает в `String(8)`, `db/models/shop.py:66`): иначе премиум смешается в `VideoRepo.sold()` (`repos/videos.py:178-184`). `Invoice.kind = "premium"`, `Kind.code = 4` (1 видео, 2 тарифы, 3 попытки: `services/videos.py:123`, `tariffs.py:100`, `games/tries.py:70`; `KINDS` в `services/purchases.py:11`). На покупателя пишется `VideoIssue` (попадает в «Мой архив» и в повторную отправку, `services/archive_video.py`). В `SCOPES` промокодов премиум не добавлять (`services/promo.py:27`): скидок на премиум нет.

Платёжные методы Telegram: Stars и CryptoBot. Heleket работает только в Discord (`payments/provider.py:1-6`), премиум там недоступен.

Слияние дубликатов ссылок (`repos/video_capture.py:63-72` `_retire`, `repos/video_source_bindings.py:95-108` `_merge`) переносит ссылки из фиксированного списка таблиц: в PR D `premium_offers.link_id` добавить в оба списка, иначе выпуск окажется на `retired:…` и выдача сломается. Если у обеих сливаемых ссылок есть выпуски, слияние отклоняется как конфликт (админу предупреждение), как для живого плана новичка.

### 7.2. Резервирование копии (главная гонка)

Текущий поток (все пути проверены): кнопка `sys:video_confirm` → `pay_screen` (`handlers/user/pay.py:31`) → `quote_for` (`services/purchases.py:23-28`, зовёт `Kind.quote` и `Kind.check`) → `open_invoice` (`services/checkout.py:171-220`, коммит до обращения к провайдеру) → Stars: `create_invoice_link` (`services/stars.py:33-45`), `pre_checkout_query` (`handlers/stars.py:34-42`, `checkout_error` `services/stars.py:48-70`, ответ `query.answer(ok=…, error_message=…)`, срок 10 с), `successful_payment` (`handlers/stars.py:45`, `services/stars_paid.py:106`, `services/stars_settle.py:56-88`) → `fulfil.deliver` (`services/fulfil.py:51-74`); CryptoBot без вебхука: опрос `services/jobs.py:51-90` каждые 30 с и кнопка «🔄 Проверить оплату» (`handlers/user/pay.py:102-125`).

Проверка наличия в `pre_checkout` сама по себе не защищает (двое проходят чтение одновременно), проверка обязана быть резервированием. Решение:

- **Stars:** резерв в `pre_checkout`, TTL 10 минут. При создании счёта ничего не держим (иначе открытые счета скупают весь тираж).
- **CryptoBot:** резерв в `open_invoice` до обращения к провайдеру (оплату в срок не отклонить), срок резерва = `expires_at` счёта. Для премиума укороченное время жизни счёта: настройка `premium_hold_minutes`, по умолчанию 15 (вместо `invoice_minutes`=60, `repos/settings.py:17`, `checkout.py:165-168`); нужен хук времени жизни по виду в `open_invoice`.
- **Оператор:** один `INSERT … SELECT` в `premium_purchases` со статусом `held` под условием `WHERE offer.status='on_sale' AND stock_total > count(sold + живые held)`; `rowcount==1` — зарезервировано. Атомарно под единственным писателем SQLite (в том числе между процессами). Запускать сразу после `uow.rollback()`, как `services/stars_settle.py:61` и `services/fulfil.py:54`. Блокировку взять тем же приёмом, что `update(User)…values(id=User.id)` в `repos/videos.py:136` и `repos/video_starter.py:46`, только на строке выпуска. Повторный резерв того же покупателя: `INSERT … ON CONFLICT(offer_id, user_id) WHERE status IN ('held','sold') DO UPDATE SET … WHERE status='held' AND expires_at <= :now` (перезаписывается только свой просроченный резерв, его строка в остаток не входит). В остаток считаются `sold` и `held` с `expires_at > :now`. Просроченные резервы переводит в `released` шаг `jobs.tick`, иначе они остаются `held` и держат частичный уникальный индекс. При резерве или оплате остальные премиум-счета этого покупателя закрываются (по образцу `_close_promo_rivals`, `services/checkout.py`), иначе `invoice_id` перескакивает между счетами и проигравший получает `refund_due`.
- `ContextMiddleware` коммитит после возврата обработчика, поэтому `on_pre_checkout` обязан сделать `await uow.commit()` до `query.answer(ok=True)`.
- **Выдача:** `Kind.deliver` переводит `held→sold` для этого счёта, создаёт `Order(source="premium", content=<URL поста>)`, `VideoIssue`, `deliveries.enqueue`. `repos/video_delivery_queue.py:29-54` строит выдачу из `order.content`, поэтому в `content` нужен URL поста. Если резерва нет (истёк, либо поздняя крипто-оплата) — одна попытка повторного резерва.

Дополнения к резервированию:
- Резерв Stars начинается в `pre_checkout`, а не при создании ссылки (ссылка живёт `invoice_minutes`, 60 минут): «Осталось N» не уменьшается, пока покупатель не дошёл до оплаты.
- Крипто: при отказе провайдера (`checkout.py:214-217`) резерв освобождается в той же ветке; ветка `_twin` (`:187-193`) возвращает прежний счёт и новый резерв не создаёт; `_release_oldest` (`:101-107`) не должен освобождать резерв счёта, который ещё «принимается, если оплачен».
- `pre_checkout` укладывается в 5 секунд (`CHECKOUT_SECONDS=5`, `services/stars.py:26`, столько же, сколько busy timeout aiosqlite по умолчанию): резерв и `commit` выполнять внутри `asyncio.timeout`, `IntegrityError` отвечать понятным сообщением, а не общим `CHECK_FAILED`.
- Защита от удержания копии без оплаты (крипто-резерв не требует денег): не больше одного живого резерва на покупателя и выпуск (индекс), пауза после N просроченных резервов подряд (настройка `premium_hold_strikes`, по умолчанию 3 за сутки), оповещение админов о повторных истечениях. Условие «нужна прошлая оплата» выключено по умолчанию (вопрос 16).
- Скрытие выпуска, ручное «Распродано» и выключатель `premium_sales` существующие резервы не отменяют: оплаченные копии выдаются, новые резервы не создаются.
- Отмена заказа без возврата платежа (`deliveries.cancel` удаляет `VideoIssue`) возвращает копию в остаток только через статус покупки `released` или `refunded`: отмена заказа обязана вызывать общий метод освобождения покупки.

Исходы гонки:
- Двое платят звёздами за последнюю копию: первый резервирует, второй получает `ok=False` «Последнюю копию только что купили или оплачивают…» и не списывается.
- Крипто против звёзд: тот же оператор сериализует, проигравший получает `Notice`, счёт не открывается.
- Оплачено, копии нет (редкий случай: резерв истёк, а тираж уже разобран, либо двойной счёт одного покупателя). Автоматических возвратов нет (решение владельца). `deliver` не бросает `Notice` (иначе бесконечные повторы каждые 30 с, `fulfil.py:104-154`), а пишет `status='refund_due'` и показывает DB-экран `premium_oversold`: «Копии закончились. Обратитесь в поддержку». Админам один раз приходит сообщение (покупатель, сумма, способ оплаты), напоминание раз в сутки, пока админ не отметит запись обработанной (кнопка в карточке выпуска). Деньги возвращает админ вручную. Для Stars такой случай почти исключён: `pre_checkout` не пропускает оплату без резерва. `refund_star_payment` в коде не используется.
- Возврат недоставленной копии по пути `stars_refund.py:62`: покупка → `refunded`, копия вернулась в остаток; доставленная остаётся проданной.

Одна копия на покупателя: `Kind.check` бросает `Notice` для владельца (экран «✅ Уже у вас»), дополнительно уникальный индекс; дубль оплаты → `refund_due`. Владельцем считается и тот, у кого есть `VideoIssue` на `offer.link_id` (файл получен из обычного архива до повышения роли), иначе он заплатит за то, что уже имеет. Для Discord (`is_discord(user_id)`) `Kind.check` бросает `Notice`.
Цена выпуска, изменённая при открытом счёте: держать старую цену, она зафиксирована в счёте (`services/stars.py:65`; как у приостановленных тарифов `services/tariffs.py:57-60`) (по умолчанию).
`open_invoice` ровно 50 строк (`services/checkout.py:171-220`, лимит 50, `tests/architecture/test_slop.py:15`): вынести вспомогательную функцию до добавления хука резерва.
Выдача: очередь `video_deliveries` и «Готовим ваше видео…» с `protect_content=True` (`services/video_media.py:34,46-48`) без изменений; перед `on_sale` обязателен `file_id` (иначе откат на `copy_message`, который требует доступ бота к каналу и даёт `uncertain` при сетевой ошибке, `docs/VIDEO_DELIVERY.md:182`). Заблокировавший бота покупатель: запись остаётся `pending` с задержкой до часа, админы получают сигнал через 10 минут (`repos/video_delivery.py problems`), копия остаётся за ним. Догрузка во время оплаты меняет только `stock_total`; уменьшить ниже `sold + held` нельзя.

### 7.3. Статистика

Выручка группируется по `Invoice.kind` (`repos/stats.py:60`): добавить `("premium", "💎 Премиум")` в `GOODS` (`handlers/admin/stats.py:17`), в `SIGNS`, `KINDS`, `TABS` (`stats_money.py:33-35`); `pay_line` дописывает `×{pay.item}` для всех видов кроме `full_access` — исключить `premium`. Иначе причина заказа «❔ неизвестна»: добавить в `SOURCE_ICONS` (`admin_lists.py:36`), `REASONS` (`order_card.py:53-58`), `SOURCES` (`stats_videos.py:35-36`). Новый `premium_sold()`, `VideoRepo.sold()` не менять.
Подборка новичков (`repos/video_starter.py:107,113`) считает «уже получал» любой `VideoIssue` покупателя. Чтобы премиум не выводил из подборки (решение по умолчанию, вопрос 2), в подзапросе `allocated` исключать `VideoIssue` по ссылкам с `channel_role='premium'` (join по роли): одного условия по `Order.source` недостаточно.

### 7.4. Тесты и размер

Файловая БД-фикстура `filedb` (`tests/conftest.py`, WAL) и приём `tests/unit/test_starter_races.py:16-34` (`asyncio.wait_for(asyncio.gather(...), 10)` с отдельными сессиями): запас 1 и два покупателя — ровно один резерв; запас 10 и 25 покупателей — `sold+held == 10`; два `checkout_verdict` — ровно один `None`; двойной `deliver` на один счёт — один заказ; истечение резерва с подменой часов. Харнесс `tests/handlers/harness.py` уже умеет `PreCheckoutQuery` и `RefundedPayment`. Также: миграция вверх и вниз, запись `refund_due` и оповещение админов, счётчики статистики, тесты локалей.
Новые файлы (оценка): `db/models/premium.py` ~90, `repos/premium.py` ~120, `repos/premium_stock.py` ~150, `services/premium.py` ~200, `premium_oversold.py` ~60, миграция ~150. Правки: `services/payables.py` (два необязательных хука `Kind`), `checkout.py`, `stars.py`, `handlers/stars.py`, `jobs.py`, `repos/settings.py`, `repos/videos.py`, файлы статистики.

## 8. PR E: экраны клиента и админка

### 8.1. Экраны (все через `compose()`, правила AGENTS.md)

Тексты фиксированных слов — в seed-экране; динамика — `t()`-сообщения и `tail`/`head` (`{title} {left} {total} {price}`), поскольку у текста экрана нет подстановок. `arg=offer.id` передаётся в каждую `sys:`-кнопку. «Назад» — `back()` (`services/seed_buttons.py`). Тест `test_editable_screens.py` запрещает литеральный текст тела и литеральные кнопки «⬅️»/«❌» в `handlers/user`, `ALLOWED = set()` (список только уменьшается).

| Ключ | Назначение |
|---|---|
| `premium_list` | слот `premium_offers` (название · цена · осталось N); показывается при двух и более выпусках; при одном `sys:videos_premium` открывает его карточку сразу (по умолчанию) |
| `premium_card` | head = название и описание с entities, tail = «Осталось {left} из {total}» и цена; «💎 Купить» (`sys:premium_buy` → `pay_screen`, описание идёт через `Payable.details`, как у тарифов `services/tariffs.py:44-53`), «🔔 Сообщить, когда появится», «🔕 Не сообщать», «⬅️ Назад»; своё медиа выпуска через `compose(media=…)` |
| `premium_sold_out` | «Распродано»; «Купить» скрыта, остаётся «🔔 Сообщить…» |
| `premium_waiting` | подтверждение подписки |
| `premium_owned` | «✅ Уже у вас» + «📂 Мой архив» (`sys:archive`) |
| `premium_empty` | «Премиум-видео раскуплены. Ожидайте пополнения эксклюзива» и «🔔 Сообщить, когда появится» (нет выпусков в продаже или продажи выключены) |
| `premium_bought` | экран после оплаты через `goods_screen(uow, bot, order, "premium_bought", head, admin)` (`services/goods.py:35`): `DeliveryPending` и пометка в чате переиспользуются |
| `premium_oversold` | «копии закончились, оплата возвращается» |
| `premium_restock` | уведомление ждущим, кнопка «💎 Открыть» |

(Действия `premium_*` попадают и в список действий Discord-редактора, `discord_ui/admin/editor.py:172`: там их скрыть.) Новые `SYS_LABELS`: `video_regular` (если ещё нет), `premium_card`, `premium_buy`, `premium_wait`, `premium_unwait`; `premium_offers` в `SLOT_LABELS` (`services/actions.py`).
Нужно в 11 файлах локалей одинаковые наборы: около 10 экранов, 12 кнопок, 6 сообщений ×11. Названия и описания выпусков переводятся отдельно (`texts` самого выпуска). Seed-файл разделить: `seed_data.py` сейчас 192 строки из 300.

### 8.2. Админка «🎬 Видео › 💎 Премиум»

Кнопка в `card_panel` (`handlers/admin/videos.py:34-37`; в Discord-админке скрыта, `discord_ui/admin/videos.py:46-49` берёт панель оттуда), `@section("premium")`, панели `panel()` и `adm()` (`handlers/admin/common.py`), структура «список → карточка → ввод» как в `handlers/admin/tariffs.py` (238 строк, образец). Тексты админки не переводятся.
Карточка выпуска: ✏️ Название, ✏️ Описание, 🖼 Медиа (тот же ввод, что в PR A), 🎬 Видео (выбор ссылки из премиум-канала), ⭐ Цена в звёздах, 💲 Цена в долларах, 📦 Тираж, ➕ Догрузить N (атомарно `stock_total = stock_total + N`), Статус (авто по остатку / «Распродано» вручную / скрыто / опубликовать), 📅 Окно продаж (PR G), 👥 Ждущие (N), 🔔 Рассылка ждущим, 🧾 Покупатели, 🗑 Удалить (только без покупок). «Опубликовать» требует `file_id`, обе цены и тираж > 0 (идея `tariffs.is_ready`).
Ввод чисел: `@on_input` и `ask`, `Notice` или `ValueError` дают подсказку и повтор (`handlers/admin/common.py handle_input`); использовать `parse_stars`, `parse_price` (`game_ask.py`), описание — по образцу `tariff_ask.ask_description` и `tariff_inputs.on_text`. Тираж: целое 1…10000 и не меньше `sold + живые резервы`.
Настройки (ключи в `repos/settings.py` DEFAULTS): `premium_default_price_stars`, `premium_default_price_cents`, `premium_default_stock`, `premium_hold_minutes`, `premium_notify_admins`.
Черновик выпуска создаётся автоматически при посте в премиум-канале (сервис `ensure_draft` и ключи настроек по умолчанию реализует PR D, вызов из `handlers/channel.py` тоже; PR E добавляет экран и кнопки): цена и тираж по умолчанию из настроек, описание из подписи поста; идемпотентно по `link_id`; для опубликованных и закрытых выпусков правки поста ничего не меняют; вызывается в той же транзакции, что и захват, под savepoint (сбой хука не теряет захват). Админу: «Новое премиум-видео … Черновик создан».

## 9. PR F: ожидание и рассылка

Подписка бывает двух видов: на конкретный выпуск и общая («когда появится новый выпуск», `offer_id` пуст; для пустых значений уникальность по `user_id` задаёт отдельный частичный индекс). Общую подписку уведомляют, когда владелец публикует новый выпуск.

Готового механизма «рассылка по списку с возобновлением» нет: `services/broadcast.send_all` работает в процессе и не возобновляется (`services/broadcast.py:70-90`). Образец — напоминание игр: шаг `jobs.tick`, не больше 120 сообщений за такт, пауза 0,05 с, отметка в БД и коммит на каждого, `Unreachable` → `users.mark_blocked`, `RetryLater` → пауза до 30 с и остановка такта (`services/games/reminder.py:21,76-80,97-140`); отправка через `messenger.send_screen` (`services/messenger.py:57-72`) с `using(lang or BASE)`.
Новый шаг `services/premium_notify.send_waiters`: кнопка «🔔 Рассылка ждущим (N)» одним `UPDATE` ставит `notify_due=1` ждущим без `notified_at`, не владеющим копией; шаг отправляет экран `premium_restock` и пишет `notified_at`. Перезапуск продолжает с места. Уведомлённый, но не купивший, снова нажимает «Сообщить» — запись снова взведена. В Discord кнопка не показывается, защитно пропускать `is_discord`.
Админу: сообщение на каждую премиум-продажу и при распродаже (по умолчанию, `premium_notify_admins`).

## 10. PR G (позже)

Окна продаж (`starts_at`/`ends_at`), раннее окно для постоянных покупателей (первый час дропа только тем, кто купил от N видео), статистика по выпускам, обратный отсчёт. Дизайн не фиксируется до PR D–F.

## 11. Требования CI и деплоя

Миграции: каждый шаг защищать проверкой существования колонки или таблицы (DDL в SQLite не откатывается транзакцией, падение посередине дало бы «duplicate column» при повторе). Идентификаторы `u1…u4` и `down_revision` назначаются при слиянии: в очереди есть другая работа с миграциями (виджет видео, воронка статистики), голову сверять перед каждым PR; PR-ы с правками `stats.py`, `stats_money.py`, `stats_videos.py` сверять с ней же. Частичный уникальный индекс `uq_premium_one_copy` объявить и в модели (`sqlite_where`), и в миграции и проверить, что `tests/unit/test_migrations.py:15` не показывает разницы; иначе заменить его проверкой в запросе.

Предпушевые команды: две из `AGENTS.md` (`uv lock --check`, `ruff format --check`, `ruff check`, `ty check --error-on-warning`, `deptry .`, `pytest -n auto --cov=shop_bot --cov-fail-under=79`; `npx --yes aislop@0.13.1 ci`).
`tests/architecture/test_slop.py`: 300 строк на файл (и на тестовый), 50 на функцию, без `print`, голого `except`, `TODO/FIXME`; обработчики не импортируют sqlalchemy; сервисы и репозитории не импортируют handlers. Ruff: длина 100, mccabe 10, `filterwarnings=error`. Близко к лимиту: `tests/handlers/test_admin_edit.py` 299, `handlers/admin/settings.py` 282, `tests/handlers/test_videos.py` 276, `tests/unit/discord_ui/test_catalog.py` 280, `discord_ui/admin/editor.py` 247, `screen_edit.py` 213, `video_sources.py` 214, `repos/videos.py` 216.
`.claude/hooks/guard.py`: блокирует коммит и пуш в `main`, `gh pr merge --admin`, слияние без зелёных проверок, и записывающие команды по ssh (включая `>` внутри запроса: для read-only `sqlite3` писать `>=`, `<`, `!=`). Имена веток AGENTS.md: `feature/…`, `fix/…`; сейчас ветка `claude/…` (хук имя не проверяет). Job `via-pull-request` (`.github/workflows/ci.yml:44-60`) краснит `main`, если коммит без слитого PR.

Деплой (`scripts/deploy.sh`): только `origin/main` с зелёным CI, резервная копия кода и `data/bot.db`, синхронизация, `uv sync`, перезапуск `littlebows`, 20 секунд ожидания, проверка отсутствия «Main process exited»; при неудаче возвращается **только код** (`scripts/deploy.sh:68-71`), БД из копии не восстанавливается. Старый код при старте вызывает `upgrade(head)` (`main.py:115`) против БД с незнакомой ревизией и, вероятно, упадёт (вывод). Значит откат после деплоя с миграцией не работает: чинить вперёд новым PR и не удалять слитый файл миграции в «revert».
Проверки после каждого деплоя (только чтение): `journalctl -u littlebows --since …` (`Running upgrade`, `Traceback`, `Main process exited`); `cat /opt/littlebows/app/DEPLOYED`; `SELECT version_num FROM alembic_version;`; для PR B — id переименованного экрана равен прежнему, `SELECT id,key,title FROM screens WHERE key LIKE 'video%';`, кнопки (`buttons` join `screens`), число `screen_versions` по id, `SELECT value FROM settings WHERE key='premium_sales';`; вручную пройти кнопку «Купить видео», счёт, «Назад». БД открывать только на чтение.

## 12. Главные риски

1. Утечка премиума в обычную выдачу, подборку новичков или игры: закрывается центральным модулем ролей и архитектурным тестом (PR C), тестом утечки.
2. Перепродажа последней копии: решает резервирование (PR D), нужен тест гонки на файловой БД.
3. Миграции нельзя откатить вместе с кодом: PR B переписывает данные (отдельный PR с пометкой), остальные только добавляют.
4. Перепроданная копия: возврат только вручную. Тест: запись `refund_due` создаётся, админ оповещается, клиент видит `premium_oversold`.
5. Лимит подписи 1024 и переводы: редактор предупреждает, при переполнении Telegram обрежет.
6. Протухший `file_id` после смены токена: деградация в текст (PR A), в карточке выпуска без медиа.
7. Размер файлов рядом с лимитом 300: заранее вынесены `screen_media.py`, `video_premium*.py`, `video_channel_sources.py`, отдельный seed.
8. Переводы: 11 файлов, тест требует полного набора ключей; пропущенный ключ роняет CI.

## 12.1. Эксплуатация

- Сигналы и логи: число и возраст записей `refund_due`, доля резервов, не дошедших до оплаты, зависшие резервы (чистит шаг `jobs.tick`), строка лога на каждый резерв, продажу и возврат.
- Права: цену, тираж, скрытие выпуска и возврат меняет только главный админ (прецеденты `handlers/admin/settings.py:206`, `cloud_settings.py:33`).
- Порядок включения: деплой D и E, проверка логов и миграции, скрытый выпуск с тиражом 1, покупка своими звёздами и через CryptoBot, затем публикация первого настоящего выпуска. Выключатель `premium_sales` в любой момент останавливает новые резервы.
- История: файл, проданный из обычного архива и позже повышенный до премиума, остаётся у прежних покупателей (`VideoIssue`), прежняя выручка остаётся в «Видео».
- Время (PR G): хранить в UTC, вводить и показывать во времени магазина (как `luck_reminder_hour` и часовой пояс статистики).
- Рассылка ждущим: потолок списка на выпуск и отчёт админу «отправлено N из M».

## 13. Вопросы владельцу (с вариантами по умолчанию)

Ответы владельца 2026-12-04: 2 нет, подборка новичков не зависит от премиума; 3, 4 да; 5 без автоматических возвратов; 6 и 9 решены (см. ниже); 7 по умолчанию; 8 выбор виден всегда; 10 да; 11 только Telegram; 1 да, файл становится премиумом.

1. Файл уже есть в обычном архиве (у кого-то уже куплен) и появляется в премиум-канале: сделать его премиумом с предупреждением админу, а при подключении канала с обычными видео спрашивать подтверждение? РЕШЕНО владельцем: да, становится премиумом.
2. Должна ли премиум-покупка считаться «уже получал видео», то есть выводить покупателя из предложения для новичков? По умолчанию нет.
3. Записывать премиум-покупку в «Мой архив»? По умолчанию да, выручка по ней считается отдельно, не в «Видео».
4. Сроки резерва: Stars 10 минут, CryptoBot-счёт для премиума 15 минут (вместо 60)? По умолчанию да.
5. Цена изменена при открытом счёте: действует старая? По умолчанию да.
6. Перепроданная копия: автоматических возвратов нет, клиент видит «обратитесь в поддержку», админам приходит сообщение. РЕШЕНО владельцем.
7. Сообщать владельцу о каждой премиум-продаже и распродаже? По умолчанию да.
8. При одном выпуске в продаже открывать его карточку сразу, а список показывать от двух? По умолчанию да.
9. Выбор «Обычное/Премиум» виден всегда, пока премиума нет, экран «Премиум раскуплен…» с кнопкой «Сообщить, когда появится». РЕШЕНО владельцем.
10. `.mp4` документом — видео, `.gif` — анимация; при замене медиа спойлер и положение текста сохраняются? По умолчанию да.
11. Альбом из нескольких видео с одной подписью: по выпуску на каждое видео? По умолчанию да.
12. Оставить `starter_only` зеркалом роли ради безопасного отката? По умолчанию да.
13. «➖ Удалить» из обычного архива отказывает для премиум-ссылок и ведёт в раздел «Премиум»? По умолчанию да.
14. Канал, в котором ещё есть премиум-видео, нельзя назначить основным или каналом новичков? По умолчанию да.
15. Экран с гифкой или видео в Discord выходит без медиа, только текстом? По умолчанию да.
16. Защита от удержания копии без оплаты: пауза после 3 просроченных резервов за сутки и оповещение админов; требовать прошлой оплаты для крипты не нужно? По умолчанию да.
17. Одна копия на покупателя и без промокодов на премиум: подтвердить? По умолчанию да.
18. Цену, тираж, скрытие и возврат меняет только главный админ? По умолчанию да.
19. Порядок включения: деплой, пробная покупка своими деньгами на скрытом выпуске, затем публикация настоящего выпуска? По умолчанию да.
