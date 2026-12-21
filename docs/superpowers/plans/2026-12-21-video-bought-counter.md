# Monthly Auto-Growing Video Counter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn «Купили за месяц» (`{bought}`) on `videos_regular` into a deterministic, smoothly auto-growing monthly counter with editable start value and daily random range in admin, while keeping «В наличии» manual and backwards-compatible.

**Architecture:** Pure deterministic monthly calculation in `services/video_counts.py` using `blake2b`-seeded per-day PRNG in the shop's timezone (`config.tz`), backed by existing `video_bought_month` (start) and new `video_bought_daily` (range/number) settings, exposed via a compact sub-panel in `handlers/admin/video_counts.py`.

**Tech Stack:** Python 3.13, aiogram 3, pytest, ruff, ty, deptry, aislop.

**Spec:** `docs/superpowers/specs/2026-12-21-video-bought-counter-design.md`

## Global Constraints

- Follow `tests/architecture/test_slop.py`: every `.py` file ≤ 300 lines, every function ≤ 50 lines, no `print`, no bare `except`, no `TODO`/`FIXME`, handlers never touch SQL directly, services never import handlers.
- Zero DB migrations; keep `video_bought_month` and `video_in_stock` keys compatible with existing production databases.
- Keep `videos_regular` screen editable (DB screen via `compose()`); `{bought}` and `{stock}` placeholders remain unchanged.

## Review Focus

- `start = "0"` with active daily growth on day 1 at `00:00:00`: must display `"0"` (not hide the line).
- Midnight boundary (`23:59:59` -> next day `00:00:00` in same month, and end of month -> 1st of next month `00:00:00`): strictly non-decreasing within month, exact reset to `start` on the 1st.
- Huge daily range (e.g., `100000-500000`) stays `O(1)` and monotonic without hanging.
- Admin enters `daily` (`6-10`) while `start` is unset: buyer line stays hidden, admin panel clearly explains `скрыто (задайте старт месяца)`.
- Invalid inputs (`10-6`, `-5`, `abc`, `1000000000`, `1-2-3`) raise `Notice` and keep existing settings untouched.

---

### Task 1: Pure counter math, range parser, and `services/video_counts.py`

**Files:**
- Modify: `src/shop_bot/services/video_counts.py`
- Test: `tests/unit/test_video_counts.py`

**Interfaces:**
- Produces in `shop_bot.services.video_counts`:
  - `DAILY_KEY = "video_bought_daily"`
  - `MAX_DIGITS = 9`
  - `parse_daily(raw: str) -> tuple[int, int] | None`
  - `canonical_daily(raw: str) -> str` (raises `ValueError` on invalid input; `"-"` -> `""`)
  - `format_daily(raw: str) -> str` (`""` -> `""`, `"6-10"` -> `"6–10"`, `"8"` -> `"8"`)
  - `bought_for(start: int, daily: tuple[int, int] | None, now: datetime) -> int`
  - `values(uow: Uow, tz: ZoneInfo = DEFAULT_TZ, now: datetime | None = None) -> dict[str, str]`
  - `regular_body(uow: Uow, tz: ZoneInfo = DEFAULT_TZ, now: datetime | None = None) -> Body | None`

- [ ] **Step 1:** Add failing unit tests in `tests/unit/test_video_counts.py` covering `parse_daily`, `canonical_daily`, `format_daily`, `bought_for` (day 1 midnight reset, smooth monotonic growth across seconds and midnight, daily range bounds, different months, fixed daily number, `start = 0`, huge daily `O(1)` path, static mode).
- [ ] **Step 2:** Run `uv run pytest tests/unit/test_video_counts.py -v` and confirm failure.
- [ ] **Step 3:** Implement the pure functions and update `values()` / `regular_body()` in `src/shop_bot/services/video_counts.py`.
- [ ] **Step 4:** Run `uv run pytest tests/unit/test_video_counts.py -v` and confirm all pass.

---

### Task 2: Buyer timezone wiring and Admin sub-panel UI

**Files:**
- Modify: `src/shop_bot/handlers/user/videos.py`
- Modify: `src/shop_bot/handlers/admin/videos.py`
- Modify: `src/shop_bot/handlers/admin/video_counts.py`
- Test: `tests/handlers/test_video_counts_admin.py`

**Interfaces:**
- Consumes `DAILY_KEY`, `MAX_DIGITS`, `canonical_daily`, `format_daily`, `values`, `regular_body` from `shop_bot.services.video_counts`.
- Admin callbacks:
  - `adm("video_counts", "bought")` -> opens bought counter sub-panel (`bought_panel(ctx)`).
  - `adm("video_counts", "set", value="bought")` -> asks for start of month; cancel/return -> `bought_panel(ctx)`.
  - `adm("video_counts", "set", value="daily")` -> asks for daily growth; cancel/return -> `bought_panel(ctx)`.
  - `adm("video_counts", "set", value="stock")` -> asks for stock; cancel/return -> `card_panel(ctx)`.

- [ ] **Step 1:** Update/add handler tests in `tests/handlers/test_video_counts_admin.py` for: opening `🛒 Купили за месяц` sub-panel, setting start + daily range (and validation errors like `10-6`), seeing calculated value on admin & buyer screens, setting single daily value, disabling daily growth with `-`, hiding line with `-` on start, setting daily before start (shows hint, stays hidden), cancel navigation, and manual stock unchanged.
- [ ] **Step 2:** Run `uv run pytest tests/handlers/test_video_counts_admin.py -v` and confirm failure.
- [ ] **Step 3:** Pass `tz=ctx.config.tz` in `handlers/user/videos.py` and `handlers/admin/videos.py`; update button callback for `bought` in `handlers/admin/videos.py`; implement `bought_panel` and `daily` handling in `handlers/admin/video_counts.py`.
- [ ] **Step 4:** Run `uv run pytest tests/handlers/test_video_counts_admin.py tests/unit/test_video_counts.py -v` and confirm all pass.

---

### Task 3: Full CI verification & commit

- [ ] **Step 1:** Run full check suite from `AGENTS.md`:
  `uv lock --check`, `uv run ruff format --check src tests .claude/hooks`, `uv run ruff check src tests .claude/hooks`, `uv run ty check --error-on-warning`, `uv run deptry .`, `uv run pytest -n auto --cov=shop_bot --cov-fail-under=79`, `npx --yes aislop@0.13.1 ci`.
- [ ] **Step 2:** Inspect `git status` and `git diff` in `.claude/worktrees/video-real-counter`, commit cleanly to `feature/video-real-counter`.
