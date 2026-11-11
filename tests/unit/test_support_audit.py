"""Independent audit regressions for delivery boundaries and production screen upgrades."""

import asyncio
import sqlite3
from collections import Counter
from contextlib import closing

from aiogram.methods import SendMessage

from shop_bot.repos.uow import Uow
from shop_bot.services import support, support_admin
from shop_bot.services.seed_support import SUPPORT_SCREENS
from shop_bot.services.support_dispatch import dispatch_once
from tests.unit.support_dispatch_fakes import SupportSession, bot_with, configured
from tests.unit.test_migrations import _migrate
from tests.unit.test_support_core import ADMIN, CLIENT, message


async def test_late_part_of_older_album_during_send_stays_waiting(sessionmaker):
    config = configured()
    async with sessionmaker() as session:
        uow = Uow(session)
        first = await support.accept(uow, config, message(1, album="older"), CLIENT)
        await support.accept(uow, config, message(2, "Latest question"), CLIENT)
        token = await support_admin.acquire(uow, config, first.thread_id, ADMIN)
        draft = await support_admin.draft(
            uow, config, first.thread_id, ADMIN, token, message(3, "Answer")
        )
        await support_admin.confirm(uow, config, draft.id, ADMIN, token)
        await uow.commit()

    class LatePartSession(SupportSession):
        async def make_request(self, bot, method, timeout=None):
            if isinstance(method, SendMessage) and method.text == "Answer":
                async with sessionmaker() as session:
                    await support.accept(Uow(session), config, message(4, album="older"), CLIENT)
            return await super().make_request(bot, method, timeout)

    transport = LatePartSession()
    bot = bot_with(transport)
    while await dispatch_once(bot, sessionmaker, config):
        pass
    async with sessionmaker() as session:
        uow = Uow(session)
        thread = await uow.support.get_thread(first.thread_id)
        assert thread.waiting_since is not None
        assert await uow.support.count_waiting() == 1


async def test_migrated_screens_keep_distinct_buttons_with_the_same_action(tmp_path):
    path = tmp_path / "buttons.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db:
        for key in ("support_write", "support_sent", "support_error"):
            actual = db.execute(
                "SELECT b.text, b.action, b.style FROM buttons b JOIN screens s "
                'ON s.id=b.screen_id WHERE s."key"=?',
                (key,),
            ).fetchall()
            expected = [
                (button["text"], button["action"], button["style"])
                for row in SUPPORT_SCREENS[key]["rows"]
                for button in row
            ]
            assert Counter(actual) == Counter(expected), key


async def test_preloaded_album_draft_refreshes_after_waiting_for_write_lock(filedb):
    config = configured()
    async with filedb() as session:
        uow = Uow(session)
        incoming = await support.accept(uow, config, message(1), CLIENT)
        token = await support_admin.acquire(uow, config, incoming.thread_id, ADMIN)
        original = await support_admin.draft(
            uow, config, incoming.thread_id, ADMIN, token, message(2, album="cached")
        )
        await uow.commit()
    loaded = 0
    together = asyncio.Event()

    async def add(number):
        nonlocal loaded
        async with filedb() as session:
            uow = Uow(session)
            cached = await uow.support.get_draft(original.id)
            assert len(cached.content.get("items", [cached.content])) == 1
            loaded += 1
            if loaded == 2:
                together.set()
            await together.wait()
            draft = await support_admin.draft(
                uow, config, incoming.thread_id, ADMIN, token, message(number, album="cached")
            )
            await uow.commit()
            return draft.id

    assert await asyncio.gather(add(3), add(4)) == [original.id, original.id]
    async with filedb() as session:
        draft = await Uow(session).support.get_draft(original.id)
        assert {item["source_message_id"] for item in draft.content["items"]} == {2, 3, 4}
