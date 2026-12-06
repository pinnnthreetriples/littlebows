"""Opening «🎬 Купить видео», «💎 Полный доступ» and «🍀 Зона удачи» records the first visit."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.visits import SectionVisit
from tests.handlers.harness import USER_ID, Chatter


async def _sections(maker: async_sessionmaker) -> set[str]:
    async with maker() as session:
        found = await session.scalars(
            select(SectionVisit.section).where(SectionVisit.user_id == USER_ID)
        )
        return set(found)


async def test_each_section_is_recorded_when_it_opens(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    assert await _sections(sessionmaker) == set()
    await client.tap("🎬 Купить видео")
    assert await _sections(sessionmaker) == {"videos"}
    await client.tap("💎 Полный доступ")
    assert await _sections(sessionmaker) == {"videos", "full_access"}
    await client.tap("🍀 Зона удачи")
    assert await _sections(sessionmaker) == {"videos", "full_access", "games"}
    await client.tap("🍀 Зона удачи")  # again: still one row each
    assert len(await _sections(sessionmaker)) == 3
