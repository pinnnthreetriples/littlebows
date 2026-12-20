# PostHog: как смотреть, что делают игроки

Как включить отправку, сказано в `docs/OBSERVABILITY.md`, раздел 6. Без `POSTHOG_KEY` в PostHog ничего не уходит. Эта
страница о том, что проверить в настройках и какие пять графиков собрать.

## 1. Проверьте настройки (5 минут)

В eu.posthog.com откройте проект `littlebows` → **Settings → Project**:

| Настройка | Должно быть | Зачем |
|---|---|---|
| Регион | **EU** (адрес `eu.posthog.com`) | данные хранятся в Европе |
| IP data capture configuration → **Discard client IP data** | включено | IP не хранится |
| **Autocapture**, **Heatmaps**, **Session replay**, **Surveys** | выключено | это для скрипта PostHog на сайте; у нас его нет, пусть ничего не включится случайно |

Проверьте, что в данных нет лишнего: **Activity → Explore** (список событий) → откройте любое событие:
- `distinct_id` выглядит как 32 буквы и цифры, а не Telegram ID;
- в свойствах нет `$ip`, имени или username;
- есть только `$lib: posthog-python`, `source`, `lang` и свойства из таблицы ниже.

## 2. Какие события приходят

| Событие | Откуда | Главные свойства |
|---|---|---|
| `page_open` | игра начала грузиться | `platform`, `quality`, `tg_version` |
| `assets_ready` | картинки загружены | `ms` |
| `game_ready` | главный экран показан | `load_ms`, `quality`, `platform` |
| `scene_view` | открылся экран | `scene`, `from` |
| `game_start` / `game_finish` / `game_abort` | колесо, сапёр, комната | `game`, `paid`, `ms`, `prize` |
| `short_open` | открылось «не хватает» | `what` (stars/keys), `need` |
| `webgl_context_lost` | пропала графика | `scene`, `restored` |
| `perf_summary` | 1 сессия из 10, первое вращение | `fps_p95` (lt20…55_up), `quality` |
| `dead_tap` | 1 сессия из 10, тап в «пустое» место | `scene`, `x`, `y` (% экрана) |
| `invoice_created` / `invoice_paid` | сервер: счёт создан или оплачен | `kind`, `method`, `stars`, `cents`, `discount_pct` |

Все события одного игрока идут под одним анонимным ID, и игровые, и серверные. Поэтому воронка «не хватает → оплата»
работает.

## 3. Пять графиков

Создайте дашборд: **Dashboards → New dashboard → «Игра»**. Каждый график: **Product analytics → New insight**, затем
**Save & add to dashboard**.

1. **Загрузка** (Funnel):
   - шаги `page_open` → `assets_ready` → `game_ready`;
   - **Conversion window**: 1 hour;
   - **Breakdown** по `platform`, потом по `quality`.

   Показывает, сколько игроков ушли, не дождавшись главного экрана, и на каких телефонах это бывает чаще.
   **Time to convert** покажет, сколько секунд они ждут.
2. **Начали играть** (Funnel):
   - шаги `game_ready` → `game_start`;
   - window 1 day.

   Доля открывших игру, кто хоть раз крутанул колесо.
3. **«Не хватает» → оплата** (Funnel):
   - шаги `short_open` → `invoice_created` → `invoice_paid`;
   - window 1 day.

   Сколько игроков, увидев «не хватает», создали счёт и оплатили его.
4. **Удержание** (Retention):
   - стартовое событие `game_ready` (**First time**), возвратное событие `game_ready`;
   - по дням: D1 — это колонка «Day 1»;
   - вторая копия того же графика по неделям: W1.
5. **Пути по экранам** (Paths):
   - **Event types → SQL expression**: `if(event = 'scene_view', properties.scene, null)`;
   - старт с `home`.

   Куда игроки идут с главного экрана и где обрываются.

Для разбора по одному вопросу:
- **Trends** на `perf_summary` с разбивкой по `fps_p95` показывает, на скольких сессиях игра заметно тормозит;
- **Trends** на `dead_tap` с фильтром `scene = home` показывает, куда игроки тапают зря. Координаты лучше смотреть таблицей (**SQL**):
  ```sql
  select properties.x, properties.y, count() from events
  where event = 'dead_tap' and properties.scene = 'home' and timestamp > now() - interval 7 day
  group by 1, 2 order by 3 desc limit 50
  ```

## 4. Чего здесь нет

У событий нет профилей людей, поэтому «Persons», когорты и Lifecycle пустые. Это нарочно: так нельзя связать события с человеком без секрета
`ANALYTICS_SALT`, который лежит только на сервере. Воронки, удержание, пути, тренды и SQL работают без профилей.

Не попадают и игроки сайта `/w/` (без Telegram): игра шлёт события только изнутри Telegram.
