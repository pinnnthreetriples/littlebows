"""«🌐 Веб-версия» (/web): a one-time link into the web version and a sign-in code."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import web_access
from tests.handlers.harness import TEST_TOKEN, USER_ID, Chatter


async def test_web_opens_the_screen_with_a_link_that_signs_in(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await client.say("/web")
    assert client.text().startswith("🌐 Веб-версия")
    url = client.markup().inline_keyboard[0][0].url
    assert url and url.startswith("https://games.noxxshop.com/w/#login=")
    async with sessionmaker() as session:
        claims = await web_access.current(
            Uow(session), TEST_TOKEN, web_access.LINK, url.split("#login=", 1)[1]
        )
    assert claims.user_id == USER_ID
    assert "🔑 Код для входа" in client.buttons()


async def test_a_new_code_is_shown_once_and_signs_in(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await client.say("/web")
    await client.press("🔑 Код для входа")
    shown = next(c for c in reversed(client.session.calls) if getattr(c, "text", None))
    entity = next(e for e in shown.entities or [] if e.type == "code")
    text = shown.text.encode("utf-16-le")
    code = text[entity.offset * 2 : (entity.offset + entity.length) * 2].decode("utf-16-le")
    async with sessionmaker() as session:
        found = await web_access.user_of_code(Uow(session), code)
    assert found == USER_ID
