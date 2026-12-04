"""The draft offer of a premium post, and what merging two copies of a file does to offers."""

import pytest
from aiogram.types import MessageEntity
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from tests.unit.premium_fakes import PREMIUM, post
from tests.unit.premium_shop import offer
from tests.unit.test_premium_capture import connect, deliver, message


async def _offers(maker: async_sessionmaker) -> list[PremiumOffer]:
    async with maker() as session:
        return list((await session.scalars(select(PremiumOffer).order_by(PremiumOffer.id))).all())


async def test_a_premium_post_makes_one_hidden_draft_from_its_caption_and_the_defaults(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_default_price_stars", "300")
        await uow.settings.set("premium_default_price_cents", "500")
        await uow.settings.set("premium_default_stock", "10")
        await uow.commit()
    bold = MessageEntity(type="bold", offset=0, length=7)
    await deliver(
        sessionmaker,
        message(PREMIUM, 7, "p7", caption="Эксклюзив\nВторая строка", caption_entities=[bold]),
    )
    (draft,) = await _offers(sessionmaker)
    assert (draft.status, draft.name, draft.description) == (
        "draft",
        "Эксклюзив",
        "Эксклюзив\nВторая строка",
    )
    assert draft.entities == [{"type": "bold", "offset": 0, "length": 7}]
    assert (draft.price_stars, draft.price_cents, draft.stock_total) == (300, 500, 10)


async def test_a_post_without_a_caption_is_named_by_its_number_and_starts_empty(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 12, "p12"))
    (draft,) = await _offers(sessionmaker)
    assert draft.name == "Премиум-видео №12"
    assert (draft.price_stars, draft.price_cents, draft.stock_total) == (0, 0, 0)


async def test_reposts_and_edits_never_change_an_offer_whatever_its_state(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 7, "p7", caption="Первое"))
    async with sessionmaker() as session:
        found = (await session.scalars(select(PremiumOffer))).one()
        found.status, found.name, found.stock_total = "on_sale", "Своё имя", 4
        await session.commit()
    assert await deliver(sessionmaker, message(PREMIUM, 7, "p7", caption="Правка")) == []
    (kept,) = await _offers(sessionmaker)
    assert (kept.status, kept.name, kept.description, kept.stock_total) == (
        "on_sale",
        "Своё имя",
        "Первое",
        4,
    )


async def test_a_file_promoted_from_the_ordinary_archive_gets_its_draft(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("video_channel_id", "-1001111111111")
        await session.commit()
    await deliver(sessionmaker, message("-1001111111111", 1, "shared"))
    texts = await deliver(sessionmaker, message(PREMIUM, 5, "shared"))
    assert all("Черновик выпуска создан" in text for text in texts)
    assert len(await _offers(sessionmaker)) == 1


async def test_a_failing_draft_never_loses_the_captured_video(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
):
    async def broken(self, link_id, **values):
        raise SQLAlchemyError("no draft today")

    monkeypatch.setattr("shop_bot.repos.premium.PremiumRepo.add_draft", broken)
    await connect(sessionmaker)
    await deliver(sessionmaker, message(PREMIUM, 7, "p7"))
    async with sessionmaker() as session:
        links = list(
            await session.scalars(select(VideoLink).where(VideoLink.channel_role == "premium"))
        )
        assert len(links) == 1
    assert await _offers(sessionmaker) == []


async def _twin_link(maker: async_sessionmaker, number: int, unique: str) -> int:
    """A second link of the same file as `unique` has, as an older import could have made one."""
    async with maker() as session:
        link = await session.scalar(select(VideoLink).where(VideoLink.url.like(f"%/{number}")))
        assert link is not None
        link.file_unique_id = unique
        await session.commit()
        return link.id


async def test_two_copies_of_a_file_that_both_have_an_offer_are_not_merged(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    first, second = await offer(sessionmaker, number=7), await offer(sessionmaker, number=8)
    await _twin_link(sessionmaker, 8, "unique-7")
    async with sessionmaker() as session:
        uow = Uow(session)
        result = await uow.videos.capture_post(post(PREMIUM, 7, "unique-7"))
        await uow.commit()
    assert result.conflict
    async with sessionmaker() as session:
        links = list(await session.scalars(select(VideoLink).where(VideoLink.active.is_(True))))
    assert len(links) == 2 and {o.id for o in await _offers(sessionmaker)} == {first, second}


async def test_an_offer_follows_its_video_when_a_copy_is_merged_into_another(
    sessionmaker: async_sessionmaker,
):
    await connect(sessionmaker)
    async with sessionmaker() as session:  # the older copy, which survives, has no offer
        session.add(
            VideoLink(
                url="https://t.me/c/3333333333/7", file_unique_id="unique-7", channel_role="premium"
            )
        )
        await session.commit()
    only = await offer(sessionmaker, number=8)
    await _twin_link(sessionmaker, 8, "unique-7")
    async with sessionmaker() as session:
        uow = Uow(session)
        result = await uow.videos.capture_post(post(PREMIUM, 7, "unique-7"))
        await uow.commit()
    assert not result.conflict
    (moved,) = await _offers(sessionmaker)
    assert moved.id == only
    async with sessionmaker() as session:
        survivor = await session.scalar(
            select(VideoLink).where(VideoLink.url == "https://t.me/c/3333333333/7")
        )
        assert survivor is not None and moved.link_id == survivor.id
