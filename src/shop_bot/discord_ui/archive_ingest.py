"""The private archive channel: every video posted there goes on sale, as a channel post does in
Telegram (handlers/channel.py).

An admin runs `/archive_here` in the channel: it is remembered in the settings (guild and
channel) and the videos already posted there are added too. After that each new message with a
video attachment becomes a `VideoLink` whose source is that message (`VideoDiscordSource`); a
deleted message takes its video off the sale."""

import logging
from dataclasses import dataclass

import discord
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui.ctx import Env
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.discord_archive import CHANNEL_KEY, GUILD_KEY, DiscordVideo, is_video

log = logging.getLogger(__name__)

NOT_ADMIN = "Эта команда только для админов магазина."
WRONG_PLACE = "Запустите команду в закрытом канале сервера, куда вы кладёте видео."
NO_ACCESS = "Боту нужны права «Просматривать канал» и «Читать историю сообщений» в этом канале."
SAVED = (
    "Канал сохранён как архив: новые видео из него сразу идут в продажу, покупатели получают "
    "их в личные сообщения.\nПросмотрено сообщений: {seen}, добавлено видео: {added}."
)


@dataclass(frozen=True)
class Scan:
    seen: int
    added: int


def video_of(message: discord.Message) -> DiscordVideo | None:
    """The video a message in a guild channel carries (its first video attachment)."""
    if message.guild is None:
        return None
    for attachment in message.attachments:
        if is_video(attachment.content_type, attachment.filename):
            return DiscordVideo(
                message.guild.id,
                message.channel.id,
                message.id,
                attachment.filename,
                attachment.size,
            )
    return None


class ArchiveIngest:
    """Knows which channel is the archive (read once, then kept) and ingests its messages."""

    def __init__(self, sessionmaker: async_sessionmaker) -> None:
        self.sessionmaker = sessionmaker
        self._channel_id: int | None = None
        self._loaded = False

    async def channel_id(self) -> int | None:
        if not self._loaded:
            async with self.sessionmaker() as session:
                raw = await Uow(session).settings.get(CHANNEL_KEY)
            self._channel_id = int(raw) if raw.isdigit() else None
            self._loaded = True
        return self._channel_id

    async def remember(self, uow: Uow, guild_id: int, channel_id: int) -> None:
        await uow.settings.set(GUILD_KEY, str(guild_id))
        await uow.settings.set(CHANNEL_KEY, str(channel_id))
        await uow.commit()
        self._channel_id, self._loaded = channel_id, True

    async def ingest(self, message: discord.Message) -> bool:
        """Puts the message's video on sale; False when it has none or is already there."""
        video = video_of(message)
        if video is None:
            return False
        async with self.sessionmaker() as session:
            uow = Uow(session)
            added = await uow.videos.capture_discord(video)
            await uow.commit()
        if added:
            log.info("discord: archive video %s (%s) added", message.id, video.filename)
        return added

    async def on_message(self, message: discord.Message) -> None:
        if message.channel.id != await self.channel_id():
            return
        try:
            await self.ingest(message)
        except Exception as error:
            log.exception("discord: ingesting archive message %s failed: %s", message.id, error)

    async def on_deleted(self, channel_id: int, message_ids: list[int]) -> None:
        if channel_id != await self.channel_id():
            return
        try:
            async with self.sessionmaker() as session:
                uow = Uow(session)
                retired = await uow.videos.retire_discord(channel_id, message_ids)
                await uow.commit()
        except Exception as error:
            log.exception("discord: retiring deleted archive messages failed: %s", error)
            return
        if retired:
            log.info("discord: %s archive video(s) taken off sale (messages deleted)", retired)

    async def backfill(self, channel: discord.abc.Messageable) -> Scan:
        """Adds the videos already in the channel; running it again adds nothing twice."""
        seen = added = 0
        async for message in channel.history(limit=None, oldest_first=True):
            seen += 1
            added += await self.ingest(message)
        return Scan(seen, added)


async def handle_archive_here(
    interaction: discord.Interaction, env: Env, archive: ArchiveIngest
) -> None:
    """/archive_here: this channel is the archive from now on."""
    async with env.sessionmaker() as session:
        uow = Uow(session)
        allowed = env.config is not None and await admins.is_admin(
            uow, env.config, interaction.user.id
        )
    channel = interaction.channel
    guild = interaction.guild
    if not allowed:
        await interaction.response.send_message(NOT_ADMIN, ephemeral=True)
        return
    if guild is None or not isinstance(channel, discord.TextChannel | discord.Thread):
        await interaction.response.send_message(WRONG_PLACE, ephemeral=True)
        return
    me = channel.permissions_for(guild.me)
    if not (me.view_channel and me.read_message_history):
        await interaction.response.send_message(NO_ACCESS, ephemeral=True)
        return
    await interaction.response.defer(ephemeral=True, thinking=True)
    async with env.sessionmaker() as session:
        await archive.remember(Uow(session), guild.id, channel.id)
    scan = await archive.backfill(channel)
    await interaction.followup.send(SAVED.format(seen=scan.seen, added=scan.added), ephemeral=True)
