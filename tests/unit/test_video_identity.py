import asyncio
from datetime import UTC, datetime

from aiogram import Bot
from aiogram.types import Chat, Message, Video
from sqlalchemy import select

from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.channel import on_channel_post
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.channel_posts import ChannelVideo
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.stars_fakes import CONFIG, OWNER, archive, invoice, orders
from tests.video_stock import ready


def post(number=42):
    return Message(
        message_id=number,
        date=datetime.now(UTC),
        chat=Chat(id=-1001234567890, type="channel", username="test_channel"),
        video=Video(
            file_id=f"file-{number}",
            file_unique_id=f"unique-{number}",
            width=1,
            height=1,
            duration=1,
        ),
    )


async def test_channel_requires_explicit_configuration(sessionmaker):
    async with sessionmaker() as db:
        uow = Uow(db)
        await on_channel_post(post(), uow, Bot(TEST_TOKEN, session=RecordingSession()), CONFIG)
        assert await uow.videos.count() == 0
        assert await uow.settings.get("video_channel_id") == ""


async def test_simultaneous_channel_posts_do_not_lose_videos(filedb):
    async with filedb() as db:
        await Uow(db).settings.set("video_channel_id", "1234567890")
        await db.commit()
    bot = Bot(TEST_TOKEN, session=RecordingSession())

    async def capture(number):
        async with filedb() as db:
            await on_channel_post(post(number), Uow(db), bot, CONFIG)

    await asyncio.gather(*(capture(n) for n in range(10)))
    async with filedb() as db:
        assert await Uow(db).videos.count() == 10


async def test_capture_merges_public_alias_and_preserves_seen_history(sessionmaker):
    async with sessionmaker() as db:
        uow = Uow(db)
        await uow.users.touch(OWNER, None, "Buyer", None)
        await uow.videos.add_links(["https://t.me/test_channel/42", "https://t.me/c/1234567890/42"])
        await ready(uow)
        before = await uow.videos.pick(OWNER, 2)
        await uow.videos.issue(OWNER, None, before)
        await uow.commit()
        assert not await uow.videos.capture(
            ChannelVideo(-1001234567890, 42, "test_channel", "cached", "unique", "video")
        )
        assert await uow.videos.count() == 1
        assert len(await uow.videos.pick(OWNER, 2)) == 1
        history = await uow.videos.issued(OWNER)
        assert len(history) == 2
        assert {url for url, _ in history} == {"https://t.me/c/1234567890/42"}


async def test_same_file_in_two_posts_is_one_video(sessionmaker):
    async with sessionmaker() as db:
        repo = Uow(db).videos
        assert await repo.capture(ChannelVideo(-1001234567890, 1, None, "a", "same", "video"))
        assert not await repo.capture(ChannelVideo(-1001234567890, 2, None, "b", "same", "video"))
        assert await repo.count() == 1
        link = await db.scalar(select(VideoLink).where(VideoLink.active.is_(True)))
        assert link.file_id == "b"


async def test_edited_post_does_not_silently_replace_the_chosen_video(sessionmaker):
    async with sessionmaker() as db:
        repo = Uow(db).videos
        assert await repo.capture(
            ChannelVideo(-1001234567890, 1, None, "original", "first", "video")
        )
        assert not await repo.capture(
            ChannelVideo(-1001234567890, 1, None, "replacement", "second", "video")
        )
        link = await db.scalar(select(VideoLink).where(VideoLink.active.is_(True)))
        assert link.file_id == "original" and link.file_unique_id == "first"


async def test_delete_and_reimport_keeps_per_user_history(sessionmaker):
    async with sessionmaker() as db:
        uow = Uow(db)
        await uow.users.touch(OWNER, None, "Buyer", None)
        await uow.videos.add_links(["https://mega.nz/seen", "https://mega.nz/fresh"])
        await ready(uow)
        links = await uow.videos.pick(OWNER, 2)
        seen = next(link for link in links if link.url.endswith("seen"))
        await uow.videos.issue(OWNER, None, [seen])
        await uow.videos.remove_links([seen.url])
        await uow.videos.add_links([seen.url])
        assert (await uow.videos.pick(OWNER, 1))[0].url.endswith("fresh")


async def test_concurrent_purchases_use_fresh_videos_for_each_order(filedb):
    links = [f"https://mega.nz/v{n}" for n in range(20)]
    await archive(filedb, links)
    ids = [await invoice(filedb, status="paid", count=1) for _ in links]

    async def buy(invoice_id):
        async with filedb() as db:
            await fulfil.deliver(Uow(db), invoice_id)

    await asyncio.gather(*(buy(item) for item in ids))
    bought = await orders(filedb, OWNER)
    assert len(bought) == len(links)
    assert {order.content for order in bought} == set(links)
