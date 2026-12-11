"""The newbie's timed messages sent before their ids were kept (services/ping_legacy.py): a guest's
reminder is found on the page and goes on the guest's next message, once; nothing else goes."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy import select

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.repos.uow import Uow
from shop_bot.services import ping_legacy
from shop_bot.services.identity import GUEST_MIN
from shop_bot.webchat.bot import WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.guests import GuestRoute
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN
from tests.unit.pings_fakes import Clock, newbie, tick
from tests.unit.pings_fakes import clock as clock
from tests.webchat.conftest import Web

GUEST = GUEST_MIN + 9
GAMES = "https://games.test"


class Site:
    """The web chat, counting how often its history is read."""

    def __init__(self, chat: WebChat) -> None:
        self.chat, self.reads = chat, 0

    async def history(self, user_id: int) -> list[dict[str, Any]]:
        self.reads += 1
        return await self.chat.history(user_id)

    async def delete(self, user_id: int, message_id: int) -> bool:
        return await self.chat.delete(user_id, message_id)


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), webapp_url=GAMES)


@pytest.fixture
async def site(web: Web) -> AsyncIterator[Site]:
    found = Site(web.chat)
    ping_legacy.set_site(found)
    yield found
    ping_legacy.set_site(None)


async def _old_reminder(web: Web, uow: Uow, config: Settings) -> tuple[int, dict[str, Any]]:
    """A reminder on the guest's page as it was sent before the ids were kept: the row has none,
    and its time is a moment before the message's (prod: 00:02:57.95 and 1796947378)."""
    bot = Bot(TEST_TOKEN, session=web.telegram)
    web.telegram.middleware(GuestRoute(WebSession(web.telegram, web.chat)))
    await tick(uow, bot, config)
    [shown] = await web.chat.history(GUEST)
    row = await uow.session.scalar(select(NewbiePing))
    assert row is not None and row.on_site
    at = datetime.fromtimestamp(shown["body"]["at"], UTC).replace(tzinfo=None)
    row.message_id, row.on_site, row.sent_at = None, False, at - timedelta(milliseconds=50)
    await uow.commit()
    return shown["id"], shown["body"]


async def _ids(web: Web) -> list[int]:
    return [m["id"] for m in await web.chat.history(GUEST)]


async def _row(uow: Uow) -> int | None:
    uow.session.expire_all()
    return await uow.session.scalar(select(NewbiePing.message_id))


async def test_an_old_reminder_leaves_the_page_on_the_next_message_once(
    web: Web, uow: Uow, config: Settings, clock: Clock, site: Site
) -> None:
    await newbie(uow, user_id=GUEST)
    clock.at(5)
    ping, body = await _old_reminder(web, uow, config)
    assert body["text"].startswith("Аня, дарю тебе личную скидку")
    ops = await web.driver.say(web.user(GUEST), "привет")
    assert {"op": "del", "id": ping} in ops and ping not in await _ids(web)
    assert await _row(uow) == GONE and site.reads == 1
    await web.driver.say(web.user(GUEST), "ещё")
    assert site.reads == 1  # settled: never looked for again


async def test_nothing_but_the_reminder_goes(
    web: Web, uow: Uow, config: Settings, clock: Clock, site: Site
) -> None:
    """Another message of the bot at the same moment, the same text under other buttons, the same
    message long after: none is the reminder. The name changed since: the reminder still is."""
    await newbie(uow, user_id=GUEST)
    clock.at(5)
    ping, body = await _old_reminder(web, uow, config)
    user = await uow.users.get(GUEST)
    assert user is not None
    user.first_name = "Анон с сайта"
    await uow.commit()
    others = [
        body | {"rows": [[{"text": "В меню", "data": "n:main"}]]},
        body | {"text": "Скидки сегодня", "entities": []},
        body | {"at": body["at"] + 10 * 60},
        {"out": False, "text": body["text"], "rows": body["rows"], "at": body["at"]},
    ]
    kept = [await web.chat.send(GUEST, other) for other in others]
    await web.driver.say(web.user(GUEST), "привет")
    left = await _ids(web)
    assert ping not in left and set(kept) <= set(left)


async def test_an_old_reminder_the_owner_rewrote_since_stays(
    web: Web, uow: Uow, config: Settings, clock: Clock, site: Site
) -> None:
    """Its text is no longer the reminder's: not surely it, so it stays, and the row is settled."""
    await newbie(uow, user_id=GUEST)
    clock.at(5)
    ping, _body = await _old_reminder(web, uow, config)
    screen = await uow.screens.get("ping_no_luck")
    assert screen is not None
    screen.text, screen.texts = "новый текст", {}
    await uow.commit()
    await web.driver.say(web.user(GUEST), "привет")
    assert ping in await _ids(web) and await _row(uow) == GONE


async def test_the_old_reminder_pressed_stays_as_the_next_screen(
    web: Web, uow: Uow, config: Settings, clock: Clock, site: Site
) -> None:
    await newbie(uow, user_id=GUEST)
    clock.at(5)
    ping, body = await _old_reminder(web, uow, config)
    ops = await web.driver.press(web.user(GUEST), ping, body["rows"][0][0]["data"])
    assert ops is not None and {"op": "del", "id": ping} not in ops
    assert ping in await _ids(web) and await _row(uow) == GONE
