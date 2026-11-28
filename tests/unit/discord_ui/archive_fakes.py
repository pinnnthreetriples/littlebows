"""Shared pieces of the Discord video archive tests."""

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoDiscordSource
from shop_bot.discord_ui.archive_ingest import (
    ArchiveIngest,
)
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, video_delivery
from tests.unit.stars_fakes import invoice, recording_bot

DC = 1076926540429926470
OTHER_DC = DC + 1
TG = 1001
GUILD, CHANNEL = 111, 222


def message(
    mid: int,
    files: tuple[tuple[str, str | None, int], ...] = (("a.mp4", "video/mp4", 9),),
    channel: int = CHANNEL,
) -> Any:
    return SimpleNamespace(
        id=mid,
        guild=SimpleNamespace(id=GUILD),
        channel=SimpleNamespace(id=channel),
        attachments=[
            SimpleNamespace(filename=name, content_type=kind, size=size, url=f"https://cdn/{name}")
            for name, kind, size in files
        ],
    )


class History:
    def __init__(self, messages: list[Any]) -> None:
        self.messages = messages

    async def history(
        self, limit: int | None = None, oldest_first: bool = False
    ) -> AsyncIterator[Any]:
        for each in self.messages:
            yield each


async def make_ingest(maker: async_sessionmaker) -> ArchiveIngest:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set("discord_archive_channel_id", str(CHANNEL))
        await uow.commit()
    return ArchiveIngest(maker)


async def sources(maker: async_sessionmaker) -> list[VideoDiscordSource]:
    async with maker() as session:
        return list(
            await session.scalars(select(VideoDiscordSource).order_by(VideoDiscordSource.link_id))
        )


async def buyer(maker: async_sessionmaker, user_id: int = DC) -> None:
    async with maker() as session:
        uow = Uow(session)
        user, _ = await uow.discord_users.touch(user_id, "ann", "Ann", "en-US")
        user.lang = "ru"
        await uow.commit()


class Recorder:
    def __init__(self, error: Exception | None = None) -> None:
        self.error, self.calls = error, []

    async def send_video(self, user_id: int, channel_id: int, message_id: int) -> int:
        self.calls.append((user_id, channel_id, message_id))
        if self.error:
            raise self.error
        return 4242


async def paid_order(maker: async_sessionmaker) -> int:
    await make_ingest(maker)
    ingest = ArchiveIngest(maker)
    await ingest.on_message(message(5))
    await buyer(maker)
    invoice_id = await invoice(maker, user_id=DC, status="paid", count=1)
    async with maker() as session:
        await fulfil.deliver(Uow(session), invoice_id)
    async with maker() as session:
        order_id = await session.scalar(select(VideoDelivery.order_id))
    assert order_id is not None
    return order_id


async def delivery(maker: async_sessionmaker) -> VideoDelivery:
    async with maker() as session:
        found = await session.scalar(select(VideoDelivery))
    assert found is not None
    return found


async def run_delivery(maker: async_sessionmaker, order_id: int) -> None:
    async with maker() as session:
        await video_delivery.run(Uow(session), recording_bot(), order_id)


async def discord_stock(maker: async_sessionmaker, count: int = 1) -> None:
    """`count` videos of the archive channel on sale."""
    ingest = await make_ingest(maker)
    for mid in range(1, count + 1):
        await ingest.on_message(message(mid))
