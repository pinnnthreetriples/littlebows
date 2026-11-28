"""Videos for Discord buyers: a copy of the archive channel's message goes to their DMs.

Services never import discord.py: the Discord runner installs a sender with `set_sender`, which
reports failures in the words of `services/messenger.py` (Unreachable, RetryLater, SendFailed)
plus `AmbiguousSend` when the outcome of the request is not known (it may have gone through)."""

import logging
from typing import Protocol

from sqlalchemy import update

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_archive import owned
from shop_bot.repos.video_rate import reserve
from shop_bot.services.discord_archive import parse_jump
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, SendFailed
from shop_bot.services.throttle import TOO_OFTEN

logger = logging.getLogger(__name__)

SENT = mark("🎬 Видео отправлено вам в личные сообщения.")


class AmbiguousSend(SendFailed):
    """The request may have reached Discord: the video could already be in the DMs."""


class VideoSender(Protocol):
    async def send_video(self, user_id: int, channel_id: int, message_id: int) -> int:
        """Copies the archive message to the user's DMs and returns the id of the copy.
        Raises Unreachable, RetryLater, AmbiguousSend or SendFailed."""


_sender: VideoSender | None = None


def set_sender(sender: VideoSender | None) -> None:
    """Called when the Discord client is up (None when it stops)."""
    global _sender
    _sender = sender


async def _send(user_id: int, url: str) -> int:
    parsed = parse_jump(url)
    if parsed is None:
        raise ValueError("Delivery source is not a Discord archive message")
    if _sender is None:
        raise SendFailed("the Discord client is not running")
    return await _sender.send_video(user_id, parsed[1], parsed[2])


async def send(_bot: object, _uow: Uow, row: VideoDelivery, user_id: int) -> int | None:
    """The delivery sender of a paid video (video_delivery._attempt); there is no message slot
    to prepare on Discord, one request is one attempt."""
    return await _send(user_id, row.url)


async def deliver_issue_to_discord(uow: Uow, user_id: int, issue_id: int) -> str:
    """«Мой архив» → «получить снова»: the buyer's own video goes to their DMs again, without
    touching the purchase. Returns the answer to show; raises Notice when it cannot be done."""
    if not 0 < issue_id < 2**63:
        raise Notice(t("Этот товар больше недоступен."))
    # Share the paid-delivery writer lock and rate gates (as services/archive_video.py does).
    await uow.session.execute(update(User).where(User.id == user_id).values(id=User.id))
    source = await owned(uow.session, user_id, issue_id)
    if source is None or parse_jump(source.url) is None:
        await uow.commit()
        raise Notice(t("Этот товар больше недоступен."))
    now = utc_now()
    ready = await reserve(uow.session, user_id, now)
    await uow.commit()  # never hold a SQLite writer lock while waiting for Discord
    if ready > now:
        raise Notice(t(TOO_OFTEN))
    try:
        await _send(user_id, source.url)
    except MessengerError as error:
        logger.info("Archive video %s not re-sent to %s: %s", issue_id, user_id, error)
        raise Notice(t("Не удалось отправить сообщение. Попробуйте чуть позже.")) from error
    return t(SENT)
