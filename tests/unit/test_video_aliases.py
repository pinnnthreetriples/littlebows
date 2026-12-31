import asyncio

from sqlalchemy import select

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import normalize, targets
from shop_bot.services.channel_posts import ChannelVideo
from tests.video_stock import ready

USER, OTHER = 77, 88
FIRST = "https://t.me/c/1234567890/1"
SECOND = "https://t.me/c/1234567890/2"
PUBLIC = "https://t.me/test_channel/1"


def post(number=1, unique="same", file="cached"):
    return ChannelVideo(-1001234567890, number, "test_channel", file, unique, "video")


async def test_identical_post_reimport_keeps_seen_history_after_restart(sessionmaker):
    async with sessionmaker() as db:
        uow = Uow(db)
        uow.add(User(id=USER))
        uow.add(User(id=OTHER))
        await uow.flush()
        assert await uow.videos.capture(post())
        await ready(uow)
        seen = (await uow.videos.pick(USER, 1))[0]
        await uow.videos.issue(USER, None, [seen])
        assert not await uow.videos.capture(post(2))
        seen_id = seen.id
        await uow.commit()
    async with sessionmaker() as db:
        uow = Uow(db)
        assert await uow.videos.add_links([FIRST, SECOND, PUBLIC]) == 0
        assert await uow.videos.count() == 1
        assert {link.id for link in (await targets(db, [FIRST, SECOND, PUBLIC])).values()} == {
            seen_id
        }
        await uow.videos.add_links(["https://mega.nz/fresh"])
        await ready(uow)
        assert (await uow.videos.pick(USER, 1))[0].url == "https://mega.nz/fresh"
        assert await uow.videos.issued_count(USER) == 1
        assert await uow.videos.issued_count(OTHER) == 0


async def test_legacy_alias_merge_preserves_history_and_queued_snapshots(uow):
    uow.add(User(id=USER))
    await uow.flush()
    urls = ["http://t.me/Test_Channel/1/", FIRST, "https://t.me/TEST_CHANNEL/1"]
    old = [VideoLink(url=url, file_id=f"snapshot-{n}") for n, url in enumerate(urls)]
    uow.session.add_all(old)
    await uow.flush()
    order = await uow.orders.add(
        Order(
            user_id=USER,
            product_name="Videos",
            price_cents=0,
            total_cents=0,
            status="delivered",
            content="\n".join(urls),
            source="video",
        )
    )
    await uow.videos.issue(USER, order.id, old)
    await uow.deliveries.enqueue(order)
    queued = list(await uow.session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
    snapshots = [(row.url, row.file_id, row.media_kind) for row in queued]
    assert not await uow.videos.capture(post())
    assert await uow.videos.count() == 1
    issues = list(await uow.session.scalars(select(VideoIssue)))
    assert {issue.link_id for issue in issues} == {old[0].id}
    assert {row.link_id for row in queued} == {old[0].id}
    assert [(row.url, row.file_id, row.media_kind) for row in queued] == snapshots
    assert await uow.videos.add_links([*urls, PUBLIC, FIRST]) == 0
    assert await uow.videos.count() == 1
    assert {link.id for link in (await targets(uow.session, urls)).values()} == {old[0].id}


async def test_soft_delete_and_reimport_through_another_alias_preserves_history(uow):
    uow.add(User(id=USER))
    await uow.flush()
    await uow.videos.capture(post())
    await ready(uow)
    seen = (await uow.videos.pick(USER, 1))[0]
    await uow.videos.issue(USER, None, [seen])
    await uow.videos.capture(post(2))
    assert await uow.videos.remove_links([SECOND]) == 1
    assert await uow.videos.count() == 0
    assert await uow.videos.add_links([PUBLIC, SECOND]) == 1
    assert await uow.videos.count() == 1
    assert (await uow.videos.pick(USER, 1))[0].id == seen.id
    assert await uow.videos.issued_count(USER) == 1
    assert await uow.videos.remove_links(["http://t.me/TEST_CHANNEL/2/"]) == 1
    assert await uow.videos.count() == 0


async def test_edited_secondary_alias_cannot_replace_original_media(uow):
    await uow.videos.capture(post())
    await uow.videos.capture(post(2))
    assert not await uow.videos.capture(post(2, unique="replacement", file="different"))
    link = (await targets(uow.session, [SECOND]))[SECOND]
    assert link.url == FIRST
    assert link.file_id == "cached" and link.file_unique_id == "same"
    assert await uow.videos.count() == 1
    assert await uow.videos.add_links([SECOND]) == 0


async def test_repeated_capture_remaps_all_prior_aliases_to_survivor(uow):
    # File was first captured under /2, before a legacy /1 row was recognized.
    legacy = VideoLink(url=FIRST)
    uow.add(legacy)
    await uow.flush()
    await uow.videos.capture(post(2))
    await uow.videos.capture(post(3))
    assert not await uow.videos.capture(post())
    urls = [FIRST, SECOND, "https://t.me/c/1234567890/3"]
    assert {link.id for link in (await targets(uow.session, urls)).values()} == {legacy.id}
    assert await uow.videos.add_links(urls) == 0
    assert await uow.videos.count() == 1
    assert set(await uow.session.scalars(select(VideoAlias.link_id))) == {legacy.id}


async def test_manual_import_reuses_legacy_spelling_without_case_folding_external(uow):
    old = VideoLink(url="HTTP://T.ME/Test_Channel/1/")
    uow.add(old)
    await uow.flush()
    assert await uow.videos.add_links([PUBLIC]) == 0
    assert (await targets(uow.session, [PUBLIC]))[PUBLIC].id == old.id
    assert await uow.videos.add_links(["https://mega.nz/Case", "https://mega.nz/case"]) == 2
    assert await uow.videos.count() == 3
    assert normalize("http://t.me/TEST_CHANNEL/01/") == PUBLIC


async def test_concurrent_reimports_cannot_recreate_known_alias(filedb):
    async with filedb() as db:
        uow = Uow(db)
        await uow.videos.capture(post())
        await uow.videos.capture(post(2))
        await uow.commit()

    async def reimport():
        async with filedb() as db:
            uow = Uow(db)
            added = await uow.videos.add_links([SECOND, "http://t.me/TEST_CHANNEL/2/"])
            await uow.commit()
            return added

    assert await asyncio.gather(*(reimport() for _ in range(5))) == [0] * 5
    async with filedb() as db:
        assert await Uow(db).videos.count() == 1


async def test_bulk_import_counts_assets_once_across_aliases_and_batches(uow):
    urls = [f"https://t.me/c/1234567890/{n}" for n in range(1, 502)]
    assert await uow.videos.add_links(urls) == 501
    assert await uow.videos.add_links([url.replace("https", "http") + "/" for url in urls]) == 0
    assert await uow.videos.count() == 501
