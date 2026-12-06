"""A `DScreen` as what discord.py sends: content or embed, the photo file and the button view."""

import asyncio
import io
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import discord

from shop_bot.discord_ui.ctx import PhotoSource
from shop_bot.discord_ui.layout import DScreen
from shop_bot.discord_ui.view import to_view

log = logging.getLogger(__name__)

# Discord wants an answer within 3 seconds. A slower download goes on in the background and
# fills the cache, so the next click has the picture; this one shows the screen without it.
PHOTO_WAIT = 2.0


@dataclass
class Payload:
    content: str | None
    embed: discord.Embed | None
    file: discord.File | None
    view: discord.ui.View

    def send_kwargs(self) -> dict[str, Any]:
        """For send_message / channel.send: unused parts are left out (None is not "unset")."""
        found: dict[str, Any] = {"content": self.content, "view": self.view}
        if self.embed is not None:
            found["embed"] = self.embed
        if self.file is not None:
            found["file"] = self.file
        return found

    def edit_kwargs(self) -> dict[str, Any]:
        """For edit_message: replaces everything, so a photo of the old screen goes away."""
        return {
            "content": self.content,
            "embed": self.embed,
            "attachments": [self.file] if self.file else [],
            "view": self.view,
        }


async def _fetch(photos: PhotoSource | None, file_id: str) -> str | None:
    if photos is None:
        return None
    task = asyncio.ensure_future(photos.photo_url(file_id))
    try:
        return await asyncio.wait_for(asyncio.shield(task), PHOTO_WAIT)
    except TimeoutError as error:
        log.warning("discord: the photo is slow (%r), the screen goes without it now", error)
    except Exception as error:
        log.warning("discord: the photo failed, the screen goes without it: %s", error)
    return None


async def build(screen: DScreen, photos: PhotoSource | None) -> Payload:
    """Call from a running event loop. A photo that cannot be had is dropped, never an error."""
    view = to_view(screen)
    if screen.description is None:
        return Payload(screen.content, None, None, view)
    embed = discord.Embed(description=screen.description)
    file = None
    if screen.upload is not None:
        file = discord.File(io.BytesIO(screen.upload), filename="card.png")
    path = await _fetch(photos, screen.photo) if screen.photo else None
    if path:
        try:
            file = discord.File(io.BytesIO(Path(path).read_bytes()), filename=Path(path).name)
        except OSError as error:
            log.warning("discord: cached photo %s is unreadable: %s", path, error)
    if file is not None:
        embed.set_image(url=f"attachment://{file.filename}")
    return Payload(None, embed, file, view)
