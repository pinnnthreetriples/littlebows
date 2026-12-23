"""The newbie's timed messages (newbie_pings.py) go once they have done their job: on the person's
next message or press (middlewares/pings.py), and before the next one is sent, so at most one is
ever seen and none hangs above the chat (on the site the whole history stays on the page).

A message lives where it was sent: a guest's on the web chat's page, anyone else's in Telegram.
A bot call reaches the page inside the web chat (`in_web`) or for a guest, so a message elsewhere
waits for the person to come back there: a Telegram user's message is never looked for on the
page, nor a guest's (moved to the Telegram account, services/web_guests.py) in Telegram.

A message that cannot be deleted (too old, deleted already, the bot blocked) is forgotten; one
Telegram could not be asked about (passing.py) is deleted the next time."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import is_web_guest
from shop_bot.services.passing import is_passing
from shop_bot.services.web_scope import in_web

logger = logging.getLogger(__name__)


def on_site(user_id: int) -> bool:
    """Whether what the bot sends or deletes for `user_id` now is on the site's page."""
    return in_web() or is_web_guest(user_id)


async def clear(uow: Uow, bot: Bot, user_id: int, keep: int | None = None) -> list[NewbiePing]:
    """Deletes the user's messages that `bot` reaches now; the rows found, [] when there were
    none. `keep`: the message the person pressed: it becomes the next screen, so it is only
    forgotten. A row without an id (sent before the ids were kept) is left to ping_legacy.py."""
    rows = await uow.newbie_pings.shown(user_id, on_site(user_id))
    for row in rows:
        if row.message_id is None:
            continue
        if row.message_id != keep:
            try:
                await bot.delete_message(user_id, row.message_id)
            except TelegramAPIError as error:
                logger.info("Newbie message %s of %s not deleted: %s", row.kind, user_id, error)
                if is_passing(error):
                    continue
        row.message_id = GONE
    return rows
