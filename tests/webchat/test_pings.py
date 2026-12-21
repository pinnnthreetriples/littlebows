"""The newbie's timed messages on the site (services/ping_cleanup.py): a guest's goes from the
page on the guest's next message, and the next one replaces it; a Telegram user's is never looked
for on the page."""

from aiogram import Bot
from aiogram.methods import DeleteMessage, SendMessage, SendRichMessage
from sqlalchemy import select

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.webchat.bot import WebSession
from shop_bot.webchat.guests import GuestRoute
from tests.handlers.harness import TEST_TOKEN
from tests.unit.pings_fakes import Clock, newbie, tick
from tests.unit.pings_fakes import clock as clock
from tests.webchat.conftest import WEB_USER, Web

GUEST = GUEST_MIN + 7
PING = "Аня, дарю тебе личную скидку 50% на одну покупку обычных видео. Она действует сутки."


def _shop_bot(web: Web) -> Bot:
    """The shop bot as installed: what it sends a guest goes to the page."""
    bot = Bot(TEST_TOKEN, session=web.telegram)
    web.telegram.middleware(GuestRoute(WebSession(web.telegram, web.chat)))
    return bot


async def _texts(web: Web, user_id: int) -> list[tuple[int, str]]:
    return [(m["id"], m["body"]["text"]) for m in await web.chat.history(user_id)]


async def _message_ids(uow: Uow) -> list[tuple[int | None, bool]]:
    uow.session.expire_all()
    found = await uow.session.execute(select(NewbiePing.message_id, NewbiePing.on_site))
    return [(message_id, on_site) for message_id, on_site in found.all()]


async def test_a_guests_message_leaves_the_page_on_the_next_message(
    web: Web, uow: Uow, config: Settings, clock: Clock
) -> None:
    await newbie(uow, user_id=GUEST)
    clock.at(5)
    await tick(uow, _shop_bot(web), config)
    [(ping, text)] = await _texts(web, GUEST)
    assert text == PING and await _message_ids(uow) == [(ping, True)]
    ops = await web.driver.say(web.user(GUEST), "привет")
    assert {"op": "del", "id": ping} in ops
    assert ping not in [m for m, _ in await _texts(web, GUEST)]
    assert await _message_ids(uow) == [(GONE, True)]
    assert not [c for c in web.telegram.calls if isinstance(c, DeleteMessage)]


async def test_the_next_message_replaces_the_one_on_the_page(
    web: Web, uow: Uow, config: Settings, clock: Clock
) -> None:
    await newbie(uow, user_id=GUEST)
    bot = _shop_bot(web)
    clock.at(5)
    await tick(uow, bot, config)
    [(first, _)] = await _texts(web, GUEST)
    clock.at(21 * 60 + 5)  # the discount it gave ends within 3 hours
    await tick(uow, bot, config)
    [(second, text)] = await _texts(web, GUEST)
    assert second > first and text == "Аня, скидка 50% сгорит через 3 часа ⏳"


async def test_a_telegram_users_message_is_not_looked_for_on_the_page(
    web: Web, uow: Uow, config: Settings, clock: Clock
) -> None:
    """Its id is Telegram's: on the page the same id is another message, which stays."""
    await newbie(uow, user_id=WEB_USER)
    clock.at(5)
    await tick(uow, _shop_bot(web), config)
    [sent] = [c for c in web.telegram.calls if isinstance(c, SendMessage | SendRichMessage)]
    assert sent.chat_id == WEB_USER and await _texts(web, WEB_USER) == []
    shown = await web.chat.send(WEB_USER, {"out": True, "text": "экран", "entities": []})
    row = await uow.session.scalar(select(NewbiePing))
    assert row is not None and row.on_site is False
    row.message_id = shown
    await uow.commit()
    await web.driver.say(web.user(), "привет")
    assert shown in [m for m, _ in await _texts(web, WEB_USER)]
    assert not [c for c in web.telegram.calls if isinstance(c, DeleteMessage)]
    assert await _message_ids(uow) == [(shown, False)]  # goes on their next Telegram message
