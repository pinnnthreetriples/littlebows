"""When copies of one file meet, the strongest role wins; a beginners' plan blocks promotion."""

import pytest
from sqlalchemy import select

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_source_bindings import _merge
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.video_starter import pick
from tests.unit.premium_fakes import (
    BUYER,
    MAIN,
    PREMIUM,
    START,
    post,
    roles,
    three_channels,
    url,
)

SHARED = "shared-file"


async def channels(maker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(PREMIUM_CHANNEL, PREMIUM)
        await uow.commit()


@pytest.mark.parametrize("premium_first", [True, False])
async def test_one_file_in_main_and_premium_is_premium_in_either_order(sessionmaker, premium_first):
    await channels(sessionmaker)
    order = [(PREMIUM, 1), (MAIN, 1)] if premium_first else [(MAIN, 1), (PREMIUM, 1)]
    async with sessionmaker() as session:
        uow = Uow(session)
        results = [await uow.videos.capture_post(post(c, n, SHARED)) for c, n in order]
        await uow.commit()
        assert [r.created for r in results] == [True, False]
        assert results[-1].role == "premium" and results[-1].promoted == (not premium_first)
        assert await uow.videos.count() == 0
        assert await uow.videos.premium_count() == 1
    assert [role for role, _ in (await roles(sessionmaker)).values()] == ["premium"]


@pytest.mark.parametrize("premium_is_older", [True, False])
async def test_duplicate_rows_merge_into_the_strongest_role(sessionmaker, premium_is_older):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        if premium_is_older:
            await uow.videos.capture(post(PREMIUM, 1, SHARED))
            await uow.videos.add_links([url(MAIN, 9)])
        else:
            await uow.videos.add_links([url(MAIN, 9)])
            await uow.videos.capture(post(PREMIUM, 1, SHARED))
        await uow.commit()
        result = await uow.videos.capture_post(post(MAIN, 9, SHARED))
        await uow.commit()
        assert result.role == "premium" and not result.created
        active = list(await session.scalars(select(VideoLink).where(VideoLink.active.is_(True))))
        assert [(v.channel_role, v.starter_only) for v in active] == [("premium", True)]
        assert await uow.videos.count() == 0


@pytest.mark.parametrize(
    ("survivor", "duplicate", "expected"),
    [
        ("regular", "premium", "premium"),
        ("premium", "regular", "premium"),
        ("regular", "starter", "starter"),
        ("starter", "premium", "premium"),
        ("premium", "starter", "premium"),
        ("starter", "regular", "starter"),
    ],
)
async def test_source_binding_merge_keeps_the_stronger_role(
    sessionmaker, survivor, duplicate, expected
):
    async with sessionmaker() as session:
        keep = VideoLink(url="https://example.com/a", channel_role=survivor)
        drop = VideoLink(url="https://example.com/b", channel_role=duplicate)
        session.add_all([keep, drop])
        await session.flush()
        await _merge(session, keep, drop)
        assert (keep.channel_role, keep.starter_only) == (expected, True)
        assert not drop.active


async def test_premium_never_demoted_by_swap_or_a_new_main_channel(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(post(MAIN, 2, SHARED))
        await uow.videos.capture(post(PREMIUM, 2, SHARED))
        assert await uow.video_channels.swap((MAIN, START), (MAIN, START))
        await uow.commit()
        assert await uow.video_channels.configure(CHANNEL_KEY, "-1009999999999")
        await uow.commit()
        assert await uow.videos.premium_count() == 2
        shared = (await uow.video_starter.resolve([url(MAIN, 2)]))[0]
        assert shared.channel_role == "premium"
        assert await uow.videos.count() == 1  # the former beginners' video, now ordinary


async def test_a_file_in_the_live_starter_slots_is_not_promoted(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        result = await uow.videos.capture_post(post(PREMIUM, 2, f"unique-{START}-1"))
        await uow.commit()
        assert result.blocked and result.role == "starter" and not result.promoted
        assert await uow.videos.premium_count() == 1
        assert [v.url for v in await uow.video_starter.inventory()] == [url(START, 1)]


async def test_a_file_a_buyer_still_needs_from_the_plan_is_not_promoted(sessionmaker):
    await three_channels(sessionmaker, starter_count=2)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(post(START, 2))
        await uow.video_starter.set_sequence(
            await uow.video_starter.resolve([url(START, 1), url(START, 2)])
        )
        await pick(uow, BUYER, 1)
        await uow.settings.set(CHANNEL, "")  # the slots do not hold it any more
        await uow.video_starter.set_sequence([])
        await uow.commit()
        result = await uow.videos.capture_post(post(PREMIUM, 2, f"unique-{START}-2"))
        await uow.commit()
        assert result.blocked and result.role == "starter"


async def test_a_premium_copy_merged_into_a_file_in_the_starter_slots_makes_it_premium(
    sessionmaker,
):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        held = (await uow.video_starter.resolve([url(START, 1)]))[0]
        copy = VideoLink(url=url(PREMIUM, 7), channel_role="premium", starter_only=True)
        session.add(copy)
        await session.flush()
        await _merge(session, held, copy)
        assert (held.channel_role, held.starter_only) == ("premium", True)
        assert await uow.video_starter.inventory() == []


async def test_capture_retiring_a_premium_copy_promotes_the_survivor_in_the_slots(sessionmaker):
    await three_channels(sessionmaker)
    unique = f"unique-{START}-1"
    async with sessionmaker() as session:
        uow = Uow(session)
        session.add(
            VideoLink(
                url=url(PREMIUM, 7),
                channel_role="premium",
                starter_only=True,
                file_unique_id=unique,
                file_id="copy",
            )
        )
        await uow.commit()
        result = await uow.videos.capture_post(post(MAIN, 9, unique))
        await uow.commit()
        assert result.role == "premium"
        assert await uow.videos.count() == 1  # only the main channel's own video
        assert await uow.video_starter.inventory() == []
