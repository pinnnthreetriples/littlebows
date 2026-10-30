from __future__ import annotations

import asyncio
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramRetryAfter
from aiogram.methods import EditMessageText
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.copier import CopierTask
from shop_bot.handlers.ui import put_screen
from shop_bot.handlers.user import copier_screen
from shop_bot.handlers.user.copier_live import UPDATER, StatusUpdater, _State
from shop_bot.handlers.user.copier_screen import LIVE_TAG, active_screen, status_tail
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import CopierQueue
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import Rendered
from tests.handlers import test_copier
from tests.handlers.harness import USER_ID, Chatter, RecordingSession

config, queue, access = test_copier.config, test_copier.queue, test_copier.access


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class LimitedSession(RecordingSession):
    """Telegram answers «too many requests» to the first `limited` edits."""

    def __init__(self, limited: int = 0) -> None:
        super().__init__()
        self.limited = limited

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if isinstance(method, EditMessageText) and self.limited:
            self.calls.append(method)
            self.limited -= 1
            raise TelegramRetryAfter(method=method, message="flood", retry_after=30)
        return await super().make_request(bot, method, timeout)


def edits(session: RecordingSession) -> list[EditMessageText]:
    return [c for c in session.calls if isinstance(c, EditMessageText)]


async def running_task(sessionmaker: async_sessionmaker, **fields: Any) -> CopierTask:
    values: dict[str, Any] = {
        "user_id": USER_ID,
        "source": "@src",
        "target": "@dst",
        "status": "running",
        "total_count": 50,
        "done_posts": 21,
        "copied_count": 21,
        "pace_seconds": 8.0,
    }
    async with sessionmaker() as session:
        task = CopierTask(**{**values, **fields})
        session.add(task)
        await session.commit()
        return task


async def status_screen(sessionmaker: async_sessionmaker, task: CopierTask) -> Rendered:
    async with sessionmaker() as session:
        return await active_screen(Uow(session), task)


async def on_status_screen(bot: Bot, task: CopierTask, sessionmaker: async_sessionmaker) -> None:
    await put_screen(bot, USER_ID, await status_screen(sessionmaker, task))
    assert await SLOTS.tag(USER_ID) == LIVE_TAG


async def test_started_screen_is_live_so_the_progress_follows_without_a_press(
    client: Chatter, queue: CopierQueue, access: Any, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("copier_price_cents", "0")
        await session.commit()
    await test_copier.walk_to_confirmation(client)
    await client.press_data("copier_confirm_start")

    assert "успешно запущено" in client.text()
    assert await SLOTS.tag(USER_ID) == LIVE_TAG


def make_updater(clock: Clock, min_gap: float = 3.0) -> StatusUpdater:
    return StatusUpdater(interval=0.01, min_gap=min_gap, clock=clock)


# --- the screen ------------------------------------------------------------------------------


async def test_running_screen_shows_bar_counts_and_time_left(
    sessionmaker: async_sessionmaker,
) -> None:
    task = await running_task(sessionmaker)  # 29 posts left at 8 s
    screen = await status_screen(sessionmaker, task)
    assert "▰▰▰▰▱▱▱▱▱▱ 42%" in screen.text
    assert "Скопировано 21 из 50" in screen.text
    assert "Осталось ≈ 4 мин" in screen.text
    assert "🚀 Выполняется 🕐" in screen.text
    assert "🕑" in status_tail(task, frame=1)[0]  # the clock hand moves with every frame
    assert screen.live == LIVE_TAG


async def test_screen_without_a_total_keeps_the_old_counter(
    sessionmaker: async_sessionmaker,
) -> None:
    task = await running_task(sessionmaker, total_count=None)
    text = status_tail(task)[0]
    assert "Скопировано постов: 21" in text and "Осталось" not in text


async def test_queued_task_shows_position_and_estimated_wait(
    sessionmaker: async_sessionmaker, queue: CopierQueue, monkeypatch: pytest.MonkeyPatch
) -> None:
    running = await running_task(sessionmaker, done_posts=40, pace_seconds=2.0)  # 20 s left
    waiting = await running_task(sessionmaker, status="pending", total_count=None, done_posts=0)
    queue.current = running.id
    queue.enqueue(waiting.id)
    monkeypatch.setattr(copier_screen, "QUEUE", queue)
    text = status_tail(waiting, [running])[0]
    assert "В очереди, позиция 2" in text
    assert "Ожидание ≈ 20 сек" in text


# --- the updater -----------------------------------------------------------------------------


async def test_edits_the_current_status_screen_in_place_without_new_messages(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    task = await running_task(sessionmaker)
    await on_status_screen(bot, task, sessionmaker)
    screen_id = (await SLOTS.ids(USER_ID))[0]
    session = client.session
    clock = Clock()
    updater, state = make_updater(clock), _State(frame=1)
    sent_before = [c for c in session.calls if type(c).__name__.startswith("Send")]

    assert await updater._tick(bot, USER_ID, sessionmaker, state)

    (edit,) = edits(session)[-1:]
    assert edit.message_id == screen_id and "🕑" in (edit.text or "")
    assert [c for c in session.calls if type(c).__name__.startswith("Send")] == sent_before
    assert await SLOTS.ids(USER_ID) == [screen_id]


async def test_skips_the_edit_when_nothing_changed_and_never_edits_within_the_gap(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    clock = Clock()
    updater, state = make_updater(clock), _State(frame=1)
    base = len(edits(client.session))

    await updater._tick(bot, USER_ID, sessionmaker, state)
    clock.now += 1.0  # under the 3 s gap: the new frame waits
    state.frame = 2
    await updater._tick(bot, USER_ID, sessionmaker, state)
    assert len(edits(client.session)) == base + 1

    clock.now += 5.0  # same text as the last edit (same frame, same counters): nothing to send
    state.frame = 1
    await updater._tick(bot, USER_ID, sessionmaker, state)
    assert len(edits(client.session)) == base + 1

    state.frame = 3  # a new frame after the gap goes out
    await updater._tick(bot, USER_ID, sessionmaker, state)
    assert len(edits(client.session)) == base + 2


async def test_stops_when_the_user_opens_another_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    updater = make_updater(Clock(), min_gap=0)
    await put_screen(bot, USER_ID, Rendered(text="menu"))  # same message, other content
    assert await SLOTS.tag(USER_ID) is None
    before = len(edits(client.session))
    assert not await updater._tick(bot, USER_ID, sessionmaker, _State(frame=1))
    assert len(edits(client.session)) == before


async def test_a_hint_under_the_status_screen_does_not_stop_the_updates(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    from shop_bot.services.live_screen import hint

    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    await hint(bot, USER_ID, "note")
    assert await SLOTS.tag(USER_ID) == LIVE_TAG
    assert await make_updater(Clock())._tick(bot, USER_ID, sessionmaker, _State(frame=1))


async def test_stops_when_the_job_is_over(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    task = await running_task(sessionmaker)
    await on_status_screen(bot, task, sessionmaker)
    async with sessionmaker() as session:
        row = await session.get(CopierTask, task.id)
        assert row is not None
        row.status = "completed"
        await session.commit()
    before = len(edits(client.session))
    assert not await make_updater(Clock())._tick(bot, USER_ID, sessionmaker, _State(frame=1))
    assert len(edits(client.session)) == before


async def test_backs_off_on_retry_after_and_resumes_later(
    bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    session = LimitedSession()
    limited_bot = Bot("1:test", session=session)
    await on_status_screen(limited_bot, await running_task(sessionmaker), sessionmaker)
    session.limited = 1
    clock = Clock()
    updater, state = make_updater(clock, min_gap=0), _State(frame=1)
    base = len(edits(session))

    assert await updater._tick(limited_bot, USER_ID, sessionmaker, state)  # flood: one attempt
    assert len(edits(session)) == base + 1
    state.frame = 2
    clock.now += 20  # still inside the 30 s Telegram asked for (plus the pad)
    assert await updater._tick(limited_bot, USER_ID, sessionmaker, state)
    assert len(edits(session)) == base + 1
    clock.now += 15  # past it
    assert await updater._tick(limited_bot, USER_ID, sessionmaker, state)
    assert len(edits(session)) == base + 2


async def test_background_task_edits_then_ends_on_navigation_and_on_shutdown(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    updater = make_updater(Clock(), min_gap=0)
    updater.ensure(bot, USER_ID, sessionmaker)
    first = updater._tasks[USER_ID]
    updater.ensure(bot, USER_ID, sessionmaker)  # a second call must not start a second task
    assert updater._tasks[USER_ID] is first
    for _ in range(100):
        if edits(client.session):
            break
        await asyncio.sleep(0.01)
    assert len(edits(client.session)) >= 1

    await put_screen(bot, USER_ID, Rendered(text="menu"))
    await asyncio.wait_for(first, 2)  # it notices on its own and ends
    assert USER_ID not in updater._tasks

    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    updater.ensure(bot, USER_ID, sessionmaker)
    running = updater._tasks[USER_ID]
    await updater.stop()  # bot shutdown
    assert running.done() and updater._tasks == {}


# --- through the handlers --------------------------------------------------------------------


async def test_status_screen_is_live_until_the_user_goes_elsewhere(
    client: Chatter, queue: CopierQueue, sessionmaker: async_sessionmaker
) -> None:
    await running_task(sessionmaker)
    await client.say("/start")
    await client.press_data(SysCb(name="channel_copier").pack())
    assert "Скопировано 21 из 50" in client.text()
    assert await SLOTS.tag(USER_ID) == LIVE_TAG
    assert USER_ID in UPDATER._tasks

    await client.press_data(NavCb(key="main").pack())
    assert await SLOTS.tag(USER_ID) is None


async def test_leaving_the_status_screen_releases_it_before_the_edit_goes_out(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await on_status_screen(bot, await running_task(sessionmaker), sessionmaker)
    seen: list[str | None] = []

    class Spy(RecordingSession):
        async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
            seen.append(await SLOTS.tag(USER_ID))
            return await super().make_request(bot, method, timeout)

    spy_bot = Bot("1:test", session=Spy())
    await put_screen(spy_bot, USER_ID, Rendered(text="menu"))
    assert seen == [None]  # the updater already sees a plain screen while the new text is sent
