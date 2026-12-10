"""«🎬 Купить видео» while premium sales are off: no chooser, the regular catalog at once, and its
«Назад» leads home; switched back on, the chooser returns without a restart."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.test_video_menu import CATALOG, CHOOSER, _menu, _stock

HOME = "Выберите раздел в меню внизу."


async def _sales(maker: async_sessionmaker, on: bool) -> None:
    async with maker() as session:
        await Uow(session).settings.set("premium_sales", "1" if on else "0")
        await session.commit()


async def _visited(maker: async_sessionmaker) -> list[str]:
    async with maker() as session:
        rows = await session.scalars(
            select(SectionVisit.section).where(SectionVisit.user_id == USER_ID)
        )
        return list(rows)


async def test_without_premium_the_button_opens_the_catalog_and_back_goes_home(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _sales(sessionmaker, on=False)
    await _menu(client)
    assert client.text() == CATALOG
    assert client.buttons() == ["1 видео", "2 видео", "5 видео", "✍️ Своё количество", "Назад"]
    assert await _visited(sessionmaker) == ["videos"]
    await client.press("Назад")
    assert client.text().startswith(HOME)


async def test_without_premium_coming_soon_also_leads_home(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _sales(sessionmaker, on=False)
    await _menu(client)
    assert "Скоро будет" in client.text()
    await client.press("Назад")
    assert client.text().startswith(HOME)


async def test_old_buttons_to_the_chooser_and_the_custom_count_back_agree(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _sales(sessionmaker, on=False)
    await client.say("/start")
    await client.press_data("s:videos:0")  # notices, link buttons, the premium list's way back
    assert client.text() == CATALOG
    await client.press("✍️ Своё количество")
    await client.press("Назад")
    assert client.text() == CATALOG
    await client.press("Назад")
    assert client.text().startswith(HOME)


async def test_switching_premium_back_on_brings_the_chooser_back_at_once(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _sales(sessionmaker, on=False)
    await _menu(client)
    assert client.text() == CATALOG
    await _sales(sessionmaker, on=True)
    await _menu(client)
    assert client.text() == CHOOSER
    await client.press("Обычное видео")
    await client.press("Назад")
    assert client.text() == CHOOSER


async def test_the_owner_editing_screens_still_gets_the_chooser(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _sales(sessionmaker, on=False)
    await _menu(admin)
    assert admin.text() == CHOOSER
    await admin.press("Обычное видео")
    assert admin.text() == CATALOG
    await admin.press("Назад")
    assert admin.text() == CHOOSER
