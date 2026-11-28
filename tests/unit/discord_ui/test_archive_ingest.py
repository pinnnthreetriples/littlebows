"""The archive channel: videos posted there go on sale, per messenger."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import discord
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.db.models.videos import VideoLink
from shop_bot.discord_ui.archive_ingest import (
    NO_ACCESS,
    NOT_ADMIN,
    ArchiveIngest,
    handle_archive_here,
)
from shop_bot.discord_ui.ctx import Env
from shop_bot.discord_ui.reply import Notice
from shop_bot.discord_ui.screens import screen_for
from shop_bot.repos.uow import Uow
from shop_bot.services.discord_archive import is_video, jump_url, parse_jump
from shop_bot.services.i18n import t
from tests.handlers.harness import TEST_TOKEN
from tests.unit.discord_ui.archive_fakes import (
    CHANNEL,
    DC,
    GUILD,
    OTHER_DC,
    TG,
    History,
    buyer,
    make_ingest,
    message,
    sources,
)
from tests.unit.discord_ui.pay_fakes import CONFIG
from tests.unit.stars_fakes import archive
from tests.unit.test_migrations import _migrate

# --- ingest ---------------------------------------------------------------------------------


def test_what_counts_as_a_video_and_the_jump_link() -> None:
    assert is_video("video/mp4", "x.bin") and is_video(None, "Clip.MOV")
    assert not is_video("image/png", "a.png") and not is_video(None, "notes.txt")
    url = jump_url(1, 2, 3)
    assert url == "https://discord.com/channels/1/2/3" and parse_jump(url) == (1, 2, 3)
    assert parse_jump("https://t.me/c/1/2") is None


async def test_a_video_in_the_archive_channel_goes_on_sale(
    sessionmaker: async_sessionmaker,
) -> None:
    ingest = await make_ingest(sessionmaker)
    await ingest.on_message(
        message(5, (("note.txt", "text/plain", 1), ("clip.bin", "video/webm", 77)))
    )
    [source] = await sources(sessionmaker)
    assert (source.guild_id, source.channel_id, source.message_id) == (GUILD, CHANNEL, 5)
    assert (source.attachment_filename, source.size) == ("clip.bin", 77)
    async with sessionmaker() as session:
        link = await session.get(VideoLink, source.link_id)
    assert link is not None and link.active and link.url == jump_url(GUILD, CHANNEL, 5)
    assert not link.starter_only and link.file_id is None


async def test_other_messages_and_channels_are_ignored(sessionmaker: async_sessionmaker) -> None:
    ingest = await make_ingest(sessionmaker)
    await ingest.on_message(message(1, (("p.png", "image/png", 3),)))
    await ingest.on_message(message(2, ()))
    await ingest.on_message(message(3, channel=999))
    assert await sources(sessionmaker) == []


async def test_nothing_is_ingested_before_archive_here(sessionmaker: async_sessionmaker) -> None:
    await ArchiveIngest(sessionmaker).on_message(message(4))
    assert await sources(sessionmaker) == []


async def test_the_same_message_is_not_added_twice(sessionmaker: async_sessionmaker) -> None:
    ingest = await make_ingest(sessionmaker)
    await ingest.on_message(message(7))
    await ingest.on_message(message(7))
    assert len(await sources(sessionmaker)) == 1


async def test_backfill_is_idempotent(sessionmaker: async_sessionmaker) -> None:
    ingest = await make_ingest(sessionmaker)
    channel: Any = History([message(1), message(2, (("p.png", "image/png", 3),)), message(3)])
    first = await ingest.backfill(channel)
    assert (first.seen, first.added) == (3, 2)
    again = await ingest.backfill(channel)
    assert (again.seen, again.added) == (3, 0)
    assert len(await sources(sessionmaker)) == 2


async def test_a_deleted_message_takes_its_video_off_sale(sessionmaker: async_sessionmaker) -> None:
    ingest = await make_ingest(sessionmaker)
    await ingest.on_message(message(1))
    await ingest.on_message(message(2))
    await ingest.on_deleted(999, [1])  # another channel: nothing happens
    async with sessionmaker() as session:
        assert await Uow(session).videos.count(platform="dc") == 2
    await ingest.on_deleted(CHANNEL, [1])
    async with sessionmaker() as session:
        assert await Uow(session).videos.count(platform="dc") == 1


async def test_remember_keeps_the_channel_in_the_settings(sessionmaker: async_sessionmaker) -> None:
    ingest = ArchiveIngest(sessionmaker)
    assert await ingest.channel_id() is None
    async with sessionmaker() as session:
        await ingest.remember(Uow(session), GUILD, CHANNEL)
    assert await ingest.channel_id() == CHANNEL
    assert await ArchiveIngest(sessionmaker).channel_id() == CHANNEL


# --- stock per platform -----------------------------------------------------------------------


async def stock(maker: async_sessionmaker) -> None:
    await archive(maker, ["https://mega.nz/file/a#k", "https://mega.nz/file/b#k"])
    ingest = await make_ingest(maker)
    for mid in (1, 2, 3):
        await ingest.on_message(message(mid))


async def test_each_messenger_is_sold_only_its_own_videos(sessionmaker: async_sessionmaker) -> None:
    await stock(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 2  # Telegram, as before
        assert await uow.videos.count(TG) == 2 and await uow.videos.count(DC) == 3
        telegram = await uow.videos.pick(TG, 5)
        discord_links = await uow.videos.pick(DC, 5)
        assert len(telegram) == 2 and all("discord.com" not in link.url for link in telegram)
        assert len(discord_links) == 3 and all("discord.com" in link.url for link in discord_links)
        assert await uow.videos.count(platform="dc") == 3


async def test_a_discord_buyer_is_never_sold_a_telegram_video(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker, ["https://mega.nz/file/a#k"])
    await buyer(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.discord_users.get(DC)
        assert user is not None
        refused = await screen_for(uow, ("sys", "video_confirm", 1), user, CONFIG)
        assert isinstance(refused, Notice) and refused.text == t(
            "Видео пока нет в наличии. Загляните позже."
        )


def slash(user_id: int, channel: Any, readable: bool = True) -> Any:
    channel.permissions_for.return_value = discord.Permissions(
        view_channel=readable, read_message_history=readable
    )
    response = SimpleNamespace(send_message=AsyncMock(), defer=AsyncMock())
    return SimpleNamespace(
        user=SimpleNamespace(id=user_id),
        guild=SimpleNamespace(id=GUILD, me=object()),
        channel=channel,
        response=response,
        followup=SimpleNamespace(send=AsyncMock()),
    )


def text_channel(messages: list[Any]) -> Any:
    channel = MagicMock(spec=discord.TextChannel)
    channel.id = CHANNEL
    channel.history = History(messages).history
    return channel


async def test_archive_here_is_for_admins_and_scans_the_channel(
    sessionmaker: async_sessionmaker,
) -> None:
    env = Env(sessionmaker, Settings(bot_token=TEST_TOKEN, discord_admin_ids=frozenset({DC})))
    ingest = ArchiveIngest(sessionmaker)
    stranger = slash(OTHER_DC, text_channel([message(1)]))
    await handle_archive_here(stranger, env, ingest)
    assert stranger.response.send_message.await_args.args[0] == NOT_ADMIN
    assert await ingest.channel_id() is None
    blind = slash(DC, text_channel([]), readable=False)
    await handle_archive_here(blind, env, ingest)
    assert blind.response.send_message.await_args.args[0] == NO_ACCESS
    admin = slash(DC, text_channel([message(1), message(2), message(3, (("p.png", None, 1),))]))
    await handle_archive_here(admin, env, ingest)
    assert await ingest.channel_id() == CHANNEL
    assert len(await sources(sessionmaker)) == 2
    assert "добавлено видео: 2" in admin.followup.send.await_args.args[0]
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("discord_archive_guild_id") == str(GUILD)


async def test_the_migration_only_adds_the_sources_table_and_goes_back(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "t7discordpay")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO video_links (id, url, active, starter_only) VALUES (1, 'u', 1, 0)"
        )
    await upgrade(url)
    with closing(sqlite3.connect(db)) as conn:
        columns = [r[1] for r in conn.execute("PRAGMA table_info('video_discord_sources')")]
        assert columns == [
            "link_id",
            "guild_id",
            "channel_id",
            "message_id",
            "attachment_filename",
            "size",
        ]
        assert conn.execute("SELECT count(*) FROM video_links").fetchone() == (1,)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "t7discordpay")
    with closing(sqlite3.connect(db)) as conn:
        assert not list(conn.execute("PRAGMA table_info('video_discord_sources')"))
    await upgrade(url)
