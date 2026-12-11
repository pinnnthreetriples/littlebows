"""Guests of the web version: visitors who open the site without Telegram.

«Начать» on the site makes a guest: an account in `users` under an id of its own range
(identity.GUEST_MIN..GUEST_MAX), which the bot serves as any Telegram user, on the site. What only
Telegram can do (pay with Stars, show a protected video) the site leaves to Telegram: its button
opens the bot with `/start web_<id>_<time>_<signature>` (`adopt_link`, good for a day), and the
bot moves the guest's account into the Telegram one (`merge`) and sends there what the guest was
waiting for (`WebSide.adopted`, put in by the web chat as messenger.set_discord does for Discord).

Whoever opens the link takes the guest's account, so the move gives the site nothing of the
Telegram account: the guest's page is told the account moved, and the Telegram user signs in to
the site with the bot's own one-time link (handlers/user/start.py)."""

import secrets
import time
from typing import Protocol

from aiogram import Bot
from sqlalchemy import Column, delete, update

from shop_bot.db.base import Base
from shop_bot.db.models.shop import User
from shop_bot.db.models.web_chat import WebAccess, WebGuest
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MAX, GUEST_MIN, is_web_guest
from shop_bot.services.web_access import sign

PREFIX = "web_"
SOURCE = "web"  # how the admin tells a guest in the lists: no name, this source
SIGNATURE = 24  # hex characters of the link's signature: a /start parameter holds 64 in all
LINK_SECONDS = 24 * 3600  # how long the link moves the guest; the site gives a fresh one each time
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


class WebSide(Protocol):
    async def adopted(self, bot: Bot, guest_id: int, user_id: int) -> None:
        """The guest is now `user_id`: send what waited for Telegram, tell the page it moved."""


_web: WebSide | None = None


def set_web(side: WebSide | None) -> None:
    """Called when the web chat starts (None when it stops)."""
    global _web
    _web = side


async def adopted(bot: Bot, guest_id: int, user_id: int) -> None:
    if _web is not None:
        await _web.adopted(bot, guest_id, user_id)


async def new_guest(uow: Uow) -> int:
    while True:
        guest_id = GUEST_MIN + secrets.randbelow(GUEST_MAX - GUEST_MIN)
        if await uow.users.get(guest_id) is None and await uow.web_chat.guest(guest_id) is None:
            break
    await uow.users.touch(guest_id, None, "", SOURCE)  # no name: greeted as a stranger
    await uow.web_chat.add_guest(guest_id)
    return guest_id


def _base36(number: int) -> str:
    out = ""
    while number:
        number, rest = divmod(number, 36)
        out = DIGITS[rest] + out
    return out or "0"


def _signature(bot_token: str, guest_id: int, issued: int) -> str:
    return sign(bot_token, f"adopt.{guest_id}.{issued}")[:SIGNATURE]


def adopt_link(bot_username: str, bot_token: str, guest_id: int, now: float | None = None) -> str:
    """The bot in Telegram, opened so that it takes this guest's account."""
    issued = int(time.time() if now is None else now)
    signature = _signature(bot_token, guest_id, issued)
    start = f"{PREFIX}{_base36(guest_id)}_{_base36(issued)}_{signature}"
    return f"https://t.me/{bot_username}?start={start}"


def _number(part: str, digits: int) -> int | None:
    return int(part, 36) if part.isascii() and part.isalnum() and len(part) <= digits else None


def guest_of(bot_token: str, start: str, now: float | None = None) -> int | None:
    """The guest a `/start` parameter of `adopt_link` names, while the link is fresh; None for
    any other."""
    parts = start.removeprefix(PREFIX).split("_")
    if not start.startswith(PREFIX) or len(parts) != 3:
        return None
    guest_id, issued = _number(parts[0], 12), _number(parts[1], 8)
    if guest_id is None or issued is None or not GUEST_MIN <= guest_id < GUEST_MAX:
        return None
    if not secrets.compare_digest(parts[2], _signature(bot_token, guest_id, issued)):
        return None
    age = (time.time() if now is None else now) - issued
    return guest_id if 0 <= age <= LINK_SECONDS else None


def _user_columns() -> list[Column]:
    """Every column that holds a user's id, but the users' own and the web version's access: the
    guest's code and sessions never come to the Telegram account (`merge` drops them)."""
    found = []
    for table in Base.metadata.sorted_tables:
        if table.name in {User.__tablename__, WebGuest.__tablename__, WebAccess.__tablename__}:
            continue
        for column in table.columns:
            to_users = any(
                key.column.table.name == User.__tablename__ for key in column.foreign_keys
            )
            if to_users or column.name == "user_id":
                found.append(column)
    return found


async def merge(uow: Uow, guest_id: int, user_id: int) -> bool:
    """Moves the guest's account into `user_id`'s: tries, purchases, prizes, history. Where both
    have a row of something one per user, the Telegram account's stays. False when there is no
    such guest (or it is already merged), and into itself or another guest: that would only
    delete the guest's account."""
    if guest_id == user_id or is_web_guest(user_id):
        return False
    guest = await uow.users.get(guest_id)
    record = await uow.web_chat.guest(guest_id)
    user = await uow.users.get(user_id)
    if guest is None or record is None or record.merged_into is not None or user is None:
        return False
    user.bonus_tries = (user.bonus_tries or 0) + (guest.bonus_tries or 0)
    user.game_tries = (user.game_tries or 0) + (guest.game_tries or 0)
    user.lang = user.lang or guest.lang
    user.welcomed = user.welcomed or guest.welcomed
    record.merged_into = user_id
    await uow.flush()
    uow.session.expunge(guest)
    await uow.session.execute(delete(WebAccess).where(WebAccess.user_id == guest_id))
    for column in _user_columns():
        moved = update(column.table).where(column == guest_id).values({column.name: user_id})
        await uow.session.execute(moved.prefix_with("OR IGNORE"))
        await uow.session.execute(delete(column.table).where(column == guest_id))
    await uow.session.execute(delete(User).where(User.id == guest_id))
    return True
