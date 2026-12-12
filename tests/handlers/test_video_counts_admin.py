"""«🎬 Видео»: «Купили сегодня», «Купили за месяц» and «В наличии» are typed in by the owner and
shown to buyers on the regular videos screen; a number not set shows no line."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.test_video_menu import _menu, _stock

DELIVERY = "Выдача: сразу после успешной оплаты"


async def _catalog(client: Chatter) -> str:
    await _menu(client)
    await client.press("Обычное видео")
    return client.text()


async def _setting(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def test_the_owner_types_the_numbers_and_buyers_see_them(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    text = await _catalog(client)
    assert "Купили за месяц" not in text and "В наличии" not in text and DELIVERY in text
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    assert "🛒 Купили за месяц: не задано" in admin.buttons()
    assert "🗃 В наличии: не задано" in admin.buttons()
    await admin.press("🛒 Купили за месяц")
    await admin.say("много")  # refused, the input stays open
    await admin.say("1240")
    assert "🛒 Купили за месяц: 1 240" in admin.buttons()
    await admin.press("🗃 В наличии")
    await admin.say("380")
    assert "🗃 В наличии: 380" in admin.buttons()
    text = await _catalog(client)
    assert f"Купили за месяц: 1 240\nВ наличии: 380\n{DELIVERY}" in text


async def test_a_dash_takes_a_number_and_its_line_away(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🗃 В наличии")
    await admin.say("380")
    await admin.press("🗃 В наличии")
    await admin.say("-")
    assert "🗃 В наличии: не задано" in admin.buttons()
    assert await _setting(sessionmaker, "video_in_stock") == ""
    text = await _catalog(client)
    assert "В наличии" not in text and DELIVERY in text


async def test_cancel_leaves_the_number_as_it_was(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🛒 Купили за месяц")
    await admin.press("Отмена")
    assert admin.text().startswith("🎬 Видео\n")
    assert await _setting(sessionmaker, "video_bought_month") == ""


async def test_the_owner_types_the_videos_bought_today(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    assert "🔥 Купили сегодня: не задано" in admin.buttons()
    await admin.press("🔥 Купили сегодня")
    await admin.say("14")
    assert "🔥 Купили сегодня: 14" in admin.buttons()
    assert await _setting(sessionmaker, "video_bought_today") == "14"
