"""Sends the shop's own messages (a purchase, a prize, a reminder) to a Discord user's DMs."""

import asyncio
import logging

import discord
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui.ctx import PhotoSource
from shop_bot.discord_ui.layout import to_discord
from shop_bot.discord_ui.payload import build
from shop_bot.discord_ui.ratelimit import retry_after
from shop_bot.discord_ui.video_sender import install_sender
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable
from shop_bot.services.render import Rendered

log = logging.getLogger(__name__)
MAX_RETRY_WAIT = 30.0


class DiscordMessenger:
    def __init__(
        self,
        client: discord.Client,
        sessionmaker: async_sessionmaker,
        photos: PhotoSource | None = None,
    ) -> None:
        self.client = client
        self.sessionmaker = sessionmaker
        self.photos = photos
        self._dms: dict[int, discord.DMChannel] = {}

    async def _channel(self, user_id: int) -> discord.DMChannel:
        channel = self._dms.get(user_id)
        if channel is None:
            user = await self.client.fetch_user(user_id)
            channel = await user.create_dm()
            self._dms[user_id] = channel
            await self._remember(user_id, channel.id)
        return channel

    async def dm(self, user_id: int) -> discord.DMChannel:
        """The private chat with the user (opened and remembered on first use)."""
        return await self._channel(user_id)

    def forget(self, user_id: int) -> None:
        """Drops the cached chat: the next message opens it again."""
        self._dms.pop(user_id, None)

    async def _remember(self, user_id: int, channel_id: int) -> None:
        try:
            async with self.sessionmaker() as session:
                await Uow(session).discord_users.set_dm_channel(user_id, channel_id)
                await session.commit()
        except Exception as error:  # only a cache: the send must not fail because of it
            log.warning("discord: could not remember the DM channel of %s: %s", user_id, error)

    async def _post(self, user_id: int, screen: Rendered) -> None:
        channel = await self._channel(user_id)
        payload = await build(to_discord(screen), self.photos)
        await channel.send(**payload.send_kwargs())

    async def send_screen(self, user_id: int, screen: Rendered) -> None:
        try:
            try:
                await self._post(user_id, screen)
            except discord.HTTPException as error:
                if error.status != 429:
                    raise
                await asyncio.sleep(min(retry_after(error), MAX_RETRY_WAIT))
                await self._post(user_id, screen)
        except (discord.Forbidden, discord.NotFound) as error:  # DMs closed (50007) or no account
            self._dms.pop(user_id, None)
            raise Unreachable(str(error)) from error
        except discord.HTTPException as error:
            self._dms.pop(user_id, None)
            if error.status == 429:
                raise RetryLater(1.0) from error
            raise SendFailed(str(error)) from error


def install(
    client: discord.Client, sessionmaker: async_sessionmaker, photos: PhotoSource | None = None
) -> DiscordMessenger:
    """Makes the services' messages reach Discord users through `client`. `photos` turns the
    Telegram file_id of a screen into a picture (without it a screen goes without its photo)."""
    sender = DiscordMessenger(client, sessionmaker, photos)
    messenger.set_discord(sender)
    install_sender(client, sender)
    return sender
