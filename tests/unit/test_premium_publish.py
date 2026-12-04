"""What an offer needs to go on sale, and the hook called once when it does."""

from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.repos.uow import Uow
from shop_bot.services import premium_publish
from shop_bot.services.errors import Notice
from shop_bot.services.premium_publish import change, problems
from tests.unit.premium_shop import offer


async def _change(maker: async_sessionmaker, offer_id: int, action: str) -> tuple[str, str]:
    """(toast, status) after the owner asks for `action`."""
    async with maker() as session:
        uow = Uow(session)
        row = await session.get(PremiumOffer, offer_id)
        assert row is not None
        toast = await change(uow, row, action)
        await uow.commit()
        return toast, row.status


@pytest.fixture
def hook(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    mock = AsyncMock()
    monkeypatch.setattr(premium_publish, "after_publish", mock)
    return mock


async def test_an_offer_without_prices_or_edition_lists_each_thing_it_lacks(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, status="draft", stars=0, cents=0, stock=0)
    async with sessionmaker() as session:
        row = await session.get(PremiumOffer, offer_id)
        assert row is not None
        link = await Uow(session).videos.get(row.link_id)
        assert problems(row, link) == [
            "нет цены в звёздах",
            "нет цены в долларах",
            "не задан тираж",
        ]
        link.file_id = None  # the bot does not hold the video
        link.active = False
        row.name = " "
        assert len(problems(row, link)) == 6
        assert problems(row, None)[:2] == [
            "нет названия",
            "видео ещё не сохранено в боте (нет файла)",
        ]


@pytest.mark.parametrize("status", ["draft", "hidden"])
async def test_the_hook_is_called_once_when_a_draft_or_hidden_offer_goes_on_sale(
    sessionmaker: async_sessionmaker, hook: AsyncMock, status: str
) -> None:
    offer_id = await offer(sessionmaker, status=status, stock=2)
    assert await _change(sessionmaker, offer_id, "publish") == (
        "Выпуск в продаже: покупатели его видят.",
        "on_sale",
    )
    hook.assert_awaited_once()
    with pytest.raises(Notice, match="уже в продаже"):
        await _change(sessionmaker, offer_id, "publish")
    hook.assert_awaited_once()


async def test_putting_a_sold_out_offer_back_on_sale_tells_nobody(
    sessionmaker: async_sessionmaker, hook: AsyncMock
) -> None:
    offer_id = await offer(sessionmaker, status="sold_out_manual", stock=2)
    assert (await _change(sessionmaker, offer_id, "restore"))[1] == "on_sale"
    hook.assert_not_awaited()


async def test_a_draft_that_is_not_ready_stays_a_draft_and_the_hook_is_not_called(
    sessionmaker: async_sessionmaker, hook: AsyncMock
) -> None:
    offer_id = await offer(sessionmaker, status="draft", cents=0)
    with pytest.raises(Notice, match="нет цены в долларах"):
        await _change(sessionmaker, offer_id, "publish")
    hook.assert_not_awaited()
    async with sessionmaker() as session:
        row = await session.get(PremiumOffer, offer_id)
        assert row is not None and row.status == "draft"


async def test_hide_and_sold_out_only_move_an_offer_that_is_on_sale_or_shown_sold_out(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    assert (await _change(sessionmaker, offer_id, "soldout"))[1] == "sold_out_manual"
    assert (await _change(sessionmaker, offer_id, "hide"))[1] == "hidden"
    for action in ("hide", "soldout"):
        with pytest.raises(Notice, match="не подходит"):
            await _change(sessionmaker, offer_id, action)
