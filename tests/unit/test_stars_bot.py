"""The Stars bot holder: replacing the bot while the shop runs, and what the old one still does."""

import asyncio
import json
import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import WebhookInfo
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services import backup
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import (
    POOL,
    PREVIOUS,
    SETTING,
    StarsBot,
    load_previous,
    resume_previous,
    switch,
)
from tests.handlers.harness import RecordingSession

SHOP = "1:shop"
FIRST, SECOND, THIRD = "2:first", "3:second", "4:third"  # noqa: S105 - fake test tokens
HOUR = timedelta(hours=1)


class ClosingSession(RecordingSession):
    closed = False

    async def close(self) -> None:
        self.closed = True


class HookedSession(ClosingSession):
    """The bot has a webhook: some other program already receives its updates."""

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "GetWebhookInfo":
            return WebhookInfo(
                url="https://elsewhere.example/hook", has_custom_certificate=False,
                pending_update_count=0,
            )  # fmt: skip
        return await super().make_request(bot, method, timeout)


class Listener:
    """Stands in for the polling of a bot: runs until cancelled, like the real one."""

    def __init__(self) -> None:
        self.listening: list[str] = []

    async def poll(self, bot: Bot) -> None:
        self.listening.append(bot.token)
        try:
            await asyncio.Event().wait()
        finally:
            self.listening.remove(bot.token)


def _bot(token: str) -> Bot:
    return Bot(token, session=ClosingSession())


async def _let_it_run() -> None:
    await asyncio.sleep(0.02)


def _holder(listener: Listener) -> StarsBot:
    return StarsBot(listener.poll, make=_bot)


async def test_a_replaced_bot_keeps_listening_while_its_invoices_live_then_stops() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(FIRST))
    await _let_it_run()
    assert listener.listening == [FIRST]
    await stars.attach(_bot(SECOND), keep_previous=HOUR)
    await _let_it_run()
    assert sorted(listener.listening) == [FIRST, SECOND]
    await stars.attach(_bot(THIRD), keep_previous=timedelta(0))  # SECOND's time is up at once
    await _let_it_run()
    assert sorted(listener.listening) == [FIRST, THIRD]
    await stars.close()
    assert listener.listening == []


async def test_a_bot_whose_time_is_up_stops_by_itself() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(FIRST))
    await stars.attach(_bot(SECOND), keep_previous=timedelta(0))
    await _let_it_run()
    assert listener.listening == [SECOND]
    await stars.close()


async def test_the_same_bot_under_a_new_token_replaces_its_old_listener_at_once() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot("2:old-token"))
    await stars.attach(_bot("2:new-token"), keep_previous=HOUR)
    await _let_it_run()
    assert listener.listening == ["2:new-token"]  # two listeners of one bot would fight
    await stars.close()


async def test_going_back_to_a_bot_that_is_still_listening_leaves_one_listener_of_it() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(FIRST))
    await stars.attach(_bot(SECOND), keep_previous=HOUR)
    await stars.attach(_bot(FIRST), keep_previous=HOUR)
    await _let_it_run()
    assert sorted(listener.listening) == [FIRST, SECOND]
    await stars.close()


async def test_closing_the_shop_stops_a_bot_still_in_its_grace_time() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(FIRST))
    await stars.attach(_bot(SECOND), keep_previous=HOUR)
    await _let_it_run()
    assert len(listener.listening) == 2
    await stars.close()
    assert listener.listening == []


async def test_a_holder_without_a_listener_only_holds_the_bot() -> None:
    stars = StarsBot()
    bot = _bot(FIRST)
    await stars.attach(bot)
    assert stars.bot is bot
    await stars.close()


@pytest.mark.parametrize("token", ["", "plain text", "12 34:abc", ":abc", "12:"])
async def test_a_malformed_token_is_a_notice(token: str) -> None:
    with pytest.raises(Notice, match="не похоже на токен"):
        await StarsBot(make=_bot).open(token, shop=_bot(SHOP))


async def test_a_refused_bot_is_closed_and_not_connected() -> None:
    made: list[Bot] = []

    def make(token: str) -> Bot:
        made.append(_bot(token))
        return made[-1]

    stars = StarsBot(make=make)
    with pytest.raises(Notice, match="основной бот"):
        await stars.open("1:other", shop=_bot(SHOP))
    assert stars.bot is None
    session: Any = made[0].session
    assert session.closed


async def test_a_bot_with_a_webhook_is_refused() -> None:
    stars = StarsBot(make=lambda token: Bot(token, session=HookedSession()))
    with pytest.raises(Notice, match="включён webhook"):
        await stars.open(SECOND, shop=_bot(SHOP))


async def test_the_connected_token_is_refused_but_a_reissued_one_of_that_bot_is_not() -> None:
    stars = StarsBot(make=_bot, bot=_bot("2:old-token"))
    with pytest.raises(Notice, match="уже подключён"):
        await stars.open("2:old-token", shop=_bot(SHOP))
    reissued = await stars.open("2:new-token", shop=_bot(SHOP))
    assert reissued.id == stars.bot.id  # type: ignore[union-attr]


def test_only_the_replaced_bots_with_time_left_are_loaded() -> None:
    now = utc_now()
    raw = json.dumps(
        [
            {"token": FIRST, "until": (now + HOUR).isoformat()},
            {"token": SECOND, "until": (now - HOUR).isoformat()},
        ]
    )
    assert load_previous(raw, now) == [(FIRST, now + HOUR)]


@pytest.mark.parametrize("raw", ["", "not json", "{}", '[{"token": "2:x"}]', "[1]"])
def test_a_missing_or_damaged_list_loads_as_empty(raw: str) -> None:
    assert load_previous(raw, utc_now()) == []


async def _settings(sessionmaker: async_sessionmaker) -> dict[str, str]:
    async with sessionmaker() as session:
        return {key: await Uow(session).settings.get(key) for key in (SETTING, PREVIOUS)}


async def test_switching_keeps_the_old_bot_until_its_last_open_invoice_ends(
    sessionmaker: async_sessionmaker,
) -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(FIRST))
    late = utc_now() + timedelta(hours=5)  # an invoice issued when invoices lived longer
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.invoices.add(
            Invoice(
                user_id=1, kind="video", item=1, method="stars", cents=1, stars=1, expires_at=late
            )
        )
        await switch(uow, stars, _bot(SECOND))
    saved = await _settings(sessionmaker)
    assert saved[SETTING] == SECOND
    [(token, until)] = load_previous(saved[PREVIOUS], utc_now())
    assert token == FIRST and abs(until - (late + timedelta(minutes=10))) < timedelta(seconds=2)
    await _let_it_run()
    assert sorted(listener.listening) == [FIRST, SECOND]
    await stars.close()


async def test_a_restart_inside_the_window_brings_the_old_bot_back() -> None:
    listener = Listener()
    stars = _holder(listener)
    await stars.attach(_bot(SECOND))
    until = utc_now() + HOUR
    raw = json.dumps(
        [
            {"token": FIRST, "until": until.isoformat()},
            {"token": SECOND, "until": until.isoformat()},  # the current bot needs no second one
        ]
    )
    resume_previous(stars, raw)
    await _let_it_run()
    assert sorted(listener.listening) == [FIRST, SECOND]
    await stars.close()


async def test_a_switch_that_cannot_be_saved_leaves_the_old_bot_connected(
    sessionmaker: async_sessionmaker,
) -> None:
    stars = StarsBot(make=_bot, bot=_bot(FIRST))
    old, new = stars.bot, _bot(SECOND)
    async with sessionmaker() as session:
        uow = Uow(session)

        async def refuse() -> None:
            raise SQLAlchemyError("database is locked")

        uow.commit = refuse  # type: ignore[method-assign]
        with pytest.raises(Notice, match="Не удалось сохранить токен"):
            await switch(uow, stars, new)
    assert stars.bot is old
    session_of_new: Any = new.session
    assert session_of_new.closed


def test_the_backup_has_no_bot_tokens_in_it(tmp_path: Path) -> None:
    path = tmp_path / "bot.db"
    with closing(sqlite3.connect(path)) as conn:
        conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)")
        conn.executemany(
            "INSERT INTO settings VALUES (?, ?)",
            [(SETTING, FIRST), (PREVIOUS, "[]"), (POOL, "[]"), ("invoice_minutes", "60")],
        )
        conn.commit()
    copy = backup._snapshot(path)  # noqa: SLF001 - what build_archive puts into the zip
    restored = tmp_path / "copy.db"
    restored.write_bytes(copy)
    with closing(sqlite3.connect(restored)) as conn:
        rows = dict(conn.execute("SELECT key, value FROM settings").fetchall())
    assert rows == {"invoice_minutes": "60"}
