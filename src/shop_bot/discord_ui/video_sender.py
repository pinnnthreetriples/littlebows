"""Hands an archive video to a buyer: the archive channel's message is forwarded to their DMs.

Forwarding keeps the file on Discord's side and costs nothing. When Discord refuses to forward,
the file is uploaded again if it is small, else the buyer gets its (freshly signed) link."""

import logging
from typing import Any, Protocol

import discord

from shop_bot.discord_ui.ratelimit import retry_after
from shop_bot.services.discord_video import AmbiguousSend, set_sender
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable

log = logging.getLogger(__name__)
UPLOAD_LIMIT = 10 * 1024 * 1024  # what a bot may upload to a DM without a boosted server


def failure(error: Exception) -> SendFailed | Unreachable:
    """The shop's words for what Discord answered while the video went to the buyer."""
    if isinstance(error, discord.Forbidden | discord.NotFound):  # DMs closed (50007), no account
        return Unreachable(str(error))
    if isinstance(error, discord.HTTPException) and error.status == 429:
        return RetryLater(retry_after(error))
    if isinstance(error, discord.DiscordServerError | TimeoutError | OSError):
        return AmbiguousSend(str(error))  # the request may have gone through
    return SendFailed(str(error))


class DirectMessages(Protocol):
    async def dm(self, user_id: int) -> discord.DMChannel: ...

    def forget(self, user_id: int) -> None: ...


class DiscordVideoSender:
    def __init__(self, client: discord.Client, dms: DirectMessages) -> None:
        self.client = client
        self.dms = dms

    async def _archived(self, channel_id: int, message_id: int) -> discord.Message:
        """The archive message, fetched fresh (its attachment links expire)."""
        try:
            channel: Any = self.client.get_channel(channel_id) or await self.client.fetch_channel(
                channel_id
            )
            return await channel.fetch_message(message_id)
        except (discord.Forbidden, discord.NotFound) as error:
            # Not the buyer's fault: the message is gone or the bot lost the channel.
            raise SendFailed(f"archive message {message_id} unavailable: {error}") from error
        except (discord.HTTPException, TimeoutError, OSError, AttributeError) as error:
            raise SendFailed(f"archive message {message_id} not read: {error}") from error

    async def send_video(self, user_id: int, channel_id: int, message_id: int) -> int:
        message = await self._archived(channel_id, message_id)
        try:
            dm = await self.dms.dm(user_id)
            return (await self._copy(dm, message)).id
        except (discord.HTTPException, TimeoutError, OSError) as error:
            self.dms.forget(user_id)
            raise failure(error) from error

    async def _copy(self, dm: discord.DMChannel, message: discord.Message) -> discord.Message:
        try:
            return await message.forward(dm)
        except discord.HTTPException as error:
            # A closed DM, a limit or a server fault is for the caller; anything else (a message
            # Discord will not forward) falls back to a copy of the file.
            if isinstance(error, discord.Forbidden) or error.status == 429 or error.status >= 500:
                raise
            log.warning("discord: forwarding message %s failed, copying it: %s", message.id, error)
        return await self._reupload(dm, message)

    async def _reupload(self, dm: discord.DMChannel, message: discord.Message) -> discord.Message:
        files: list[discord.File] = []
        links: list[str] = []
        total = 0
        for attachment in message.attachments:
            total += attachment.size
            if total <= UPLOAD_LIMIT:
                files.append(await attachment.to_file())
            else:
                links.append(attachment.url)
        return await dm.send(content="\n".join(links) or None, files=files)


def install_sender(client: discord.Client, dms: DirectMessages) -> DiscordVideoSender:
    sender = DiscordVideoSender(client, dms)
    set_sender(sender)
    return sender
