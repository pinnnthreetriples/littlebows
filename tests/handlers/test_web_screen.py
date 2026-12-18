"""«🌐 Веб-версия» (/web): a one-time link into the web version and a sign-in code."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_access, web_guests
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.handlers.harness_calls import as_plain


async def test_web_opens_the_screen_with_a_link_that_signs_in(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.say("/web")
    assert admin.text().startswith("🌐 Веб-версия")
    url = admin.markup().inline_keyboard[0][0].url
    assert url and url.startswith("https://games.noxxshop.com/w/#login=")
    async with sessionmaker() as session:
        claims = await web_access.current(
            Uow(session), TEST_TOKEN, web_access.LINK, url.split("#login=", 1)[1]
        )
    assert claims.user_id == ADMIN_ID
    assert "🔑 Код для входа" in admin.buttons()


async def test_a_player_has_no_way_back_to_the_site(client: Chatter) -> None:
    """People come from the site into the bot: /web of a player is the main menu."""
    await client.say("/start")
    await client.say("/web")
    assert client.text().startswith("Выбери раздел")
    assert "🔑 Код для входа" not in client.buttons()


async def test_a_new_code_is_shown_once_and_signs_in(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.say("/web")
    await admin.press("🔑 Код для входа")
    calls = (as_plain(c) for c in reversed(admin.session.calls) if hasattr(c, "reply_markup"))
    shown = next(c for c in calls if c.text)
    entity = next(e for e in shown.entities or [] if e.type == "code")
    text = shown.text.encode("utf-16-le")
    code = text[entity.offset * 2 : (entity.offset + entity.length) * 2].decode("utf-16-le")
    async with sessionmaker() as session:
        found = await web_access.user_of_code(Uow(session), code)
    assert found == ADMIN_ID


async def test_the_bot_in_telegram_takes_the_guests_account(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.game_tries = 4
        await uow.commit()
    seen: list[tuple[int, int]] = []

    class Side:
        async def adopted(self, _bot: Bot, guest: int, user: int) -> None:
            seen.append((guest, user))

    monkeypatch.setattr(web_guests, "_web", Side())
    link = web_guests.adopt_link("shop_test_bot", TEST_TOKEN, guest_id)
    await client.say(f"/start {link.split('?start=', 1)[1]}")

    assert seen == [(guest_id, USER_ID)]
    # The site gets nothing of this account: its owner signs in there with the bot's link.
    assert client.text().startswith("✅ Аккаунт с сайта перенесён")
    url = client.markup().inline_keyboard[0][0].url
    assert url and url.startswith("https://games.noxxshop.com/w/#login=")
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and user.game_tries == 4
        assert await session.get(User, guest_id) is None
    await client.say(
        f"/start {link.split('?start=', 1)[1]}"
    )  # the same link again: nothing more to move
    assert len(seen) == 1
