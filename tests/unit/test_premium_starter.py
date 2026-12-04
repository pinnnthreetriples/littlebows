"""Buying a premium video leaves the beginners' offer of the buyer as it was."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.repos.uow import Uow
from tests.unit.premium_fakes import BUYER, PREMIUM, three_channels, url
from tests.unit.premium_fakes import link_of as link_at
from tests.unit.premium_shop import hold, invoice, pay


async def _premium_offer(maker: async_sessionmaker) -> int:
    link = await link_at(maker, url(PREMIUM, 1))
    async with maker() as session:
        row = PremiumOffer(
            link_id=link.id,
            name="Эксклюзив",
            price_stars=160,
            price_cents=200,
            stock_total=1,
            status="on_sale",
        )
        session.add(row)
        await session.commit()
        return row.id


async def _offered(maker: async_sessionmaker) -> list[str]:
    async with maker() as session:
        links, _ = await Uow(session).video_starter.candidate(BUYER)
        return [link.url for link in links]


async def test_a_premium_purchase_does_not_end_the_beginners_offer(
    sessionmaker: async_sessionmaker,
) -> None:
    await three_channels(sessionmaker)
    offer_id = await _premium_offer(sessionmaker)
    assert await _offered(sessionmaker) == [url("-1005555555555", 1)]
    number = await invoice(sessionmaker, BUYER, offer_id)
    assert await hold(sessionmaker, number) is None
    assert await pay(sessionmaker, number) is not None
    assert await _offered(sessionmaker) == [url("-1005555555555", 1)]


async def test_an_ordinary_video_of_the_buyer_still_ends_it(
    sessionmaker: async_sessionmaker,
) -> None:
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        await uow.videos.issue(BUYER, None, await uow.videos.pick(BUYER, 1))
        await uow.commit()
    assert await _offered(sessionmaker) == []
