# Monthly Auto-Growing «Купили за месяц» Counter Design

## Intent & Why

On the «🎬 Купить видео» (`videos_regular`) screen, `{bought}` («Купили за месяц») and `{stock}` («В наличии») are currently static numbers typed manually by the owner. The owner wants `{bought}` to behave as a realistic monthly counter that starts from a configurable starting value on the 1st of every month and grows organically by a configurable random daily range (e.g. `6–10` per day) throughout each day, resetting back to the starting value at the start of every new month. `{stock}` («В наличии») stays manual as before.

## Goals / Non-Goals

**Goals:**
- Owner configures editable **старт месяца** (any non-negative integer, or `-` to hide the line) and **рост в день** (range `low-high`, fixed integer `n`, or `-` to disable auto-growth).
- Deterministic, smooth `+1` growth throughout the day in the shop's timezone (`config.tz`, default `Europe/Moscow`), strictly non-decreasing within a month and resetting to `start` at `00:00:00` on the 1st of each month.
- Zero DB migrations and zero breaking changes for existing production settings (`video_bought_month` continues to work as the starting value; empty `video_bought_daily` preserves static behavior).
- Fast (`< 0.2 ms`) even for huge daily values (up to `999_999_999`), zero background workers, zero DB writes during screen reads.

**Non-Goals:**
- Reading real order/invoice counts from the DB.
- Automating «В наличии» (`video_in_stock`).
- Adding new database tables or background loops.

## Approaches Considered

1. **Approach A — Deterministic calculation from the 1st of the month (chosen):**
   Pure function `bought_for(start, daily, now)` computes accumulated growth from day 1 up to `now` using a `blake2b`-seeded `random.Random` per `(year, month, day)`. Zero background tasks, zero DB writes on read, restart-safe, and immediately reflects edited parameters on the admin preview.
2. **Approach B — Persisted lazy accumulation in `settings`:**
   Stores running accumulated base + daily schedule JSON and mutates `settings` on read when the day/month advances. Avoids retroactive jump when editing range mid-month, at the cost of DB writes in read paths and state/cache complexity.
3. **Approach C — Background worker ticking DB (rejected):**
   Adds a background loop, unnecessary SQLite writes, and drift across restarts/deploys.

**Decision:** Approach A — simplest, fastest, restart-proof, pure and fully unit-testable.

## Design

- **Settings keys:**
  - `video_bought_month` (existing): starting value (`""` hides the line; `"0"`..`"999999999"`).
  - `video_bought_daily` (new): daily increment (`""` disables auto-growth; `"8"` or `"6-10"`).
  - `video_in_stock` (existing, unchanged): manual stock count.
- **Math (`services/video_counts.py`):**
  - `parse_daily(raw)` -> `tuple[int, int] | None` (validates `0 <= low <= high <= 999_999_999`; accepts `-`, `–`, `—` separators and optional spaces).
  - For each day `d` of `(year, month)`: `rng = Random(blake2b(f"video_bought:{year}-{month:02d}-{d:02d}", 8B))`, `quota = rng.randint(low, high)`.
  - Past days `1 .. today - 1`: sum `quota`.
  - Today (`seconds = hour * 3600 + minute * 60 + second`):
    - `quota == 0` or `seconds == 0` -> `0`.
    - `quota <= 200` -> `quota` deterministic seconds in `[1, 86399]`; count `t <= seconds`.
    - `quota > 200` -> `(quota * seconds) // 86400` (`O(1)`).
  - `values(uow, tz=DEFAULT_TZ, now=None)` and `regular_body(uow, tz=DEFAULT_TZ, now=None)` pass shop timezone `ctx.config.tz` from Telegram handlers.
- **Admin UI (`handlers/admin/videos.py`, `handlers/admin/video_counts.py`):**
  - Button `🛒 Купили за месяц: <current or не задано>` opens sub-panel showing current displayed value, start value, and daily growth, with buttons `🏁 Старт месяца`, `📈 Рост в день`, and `⬅️ Назад`.
  - Button `🗃 В наличии` remains direct input.
