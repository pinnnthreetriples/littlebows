"""Guests of the web version: visitors who open the site without Telegram.

«Начать» on the site makes a guest: an account in `users` under an id of its own range
(identity.GUEST_MIN..GUEST_MAX), which the bot serves as any Telegram user, on the site. What only
Telegram can do (pay with Stars, show a protected video) the site leaves to Telegram: its button
opens the bot with `/start web_<id>_<time>_<signature>` (`adopt_link`, good for a day), and the
bot moves the guest's account into the Telegram one (`merge`) and sends there what the guest was
waiting for (`WebSide.adopted`, which the web chat puts in when it starts).

Whoever opens the link takes the guest's account, so the move gives the site nothing of the
Telegram account: the guest's page is told the account moved, and the Telegram user signs in to
the site with the bot's own one-time link (handlers/user/start.py)."""

import secrets
import time
from enum import Enum
from typing import Protocol

from aiogram import Bot
from sqlalchemy import Column, delete, insert, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.base import Base
from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.db.models.room import BONUS
from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import User
from shop_bot.db.models.staff import StaffLedger, UserAttribution
from shop_bot.db.models.web_chat import WebAccess, WebGuest
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MAX, GUEST_MIN, is_web_guest
from shop_bot.services.staff.attribution import attribute_entry, merge_guest_attribution
from shop_bot.services.web_access import sign
from shop_bot.services.web_guest_ids import move_codes

PREFIX = "web_"
PLAY_PREFIX = "play_web_"
PLAY_START = "play"
SOURCE = "web"  # how the admin tells a guest in the lists: no name, this source
SIGNATURE = 24  # hex characters of the link's signature: a /start parameter holds 64 in all
LINK_SECONDS = 24 * 3600  # how long the link moves the guest; the site gives a fresh one each time
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
MAX_GUESTS = 2  # guests one Telegram account takes: a phone and a computer, not a farm of newbies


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


async def new_guest(uow: Uow, *, ref_code: str = "") -> int:
    while True:
        guest_id = GUEST_MIN + secrets.randbelow(GUEST_MAX - GUEST_MIN)
        if await uow.users.get(guest_id) is None and await uow.web_chat.guest(guest_id) is None:
            break
    await uow.users.touch(guest_id, None, "", SOURCE)  # no name: greeted as a stranger
    await uow.web_chat.add_guest(guest_id)
    if ref_code:
        await attribute_entry(uow, guest_id, ref_code, is_new_user=True, channel="web")
    return guest_id


def _base36(number: int) -> str:
    out = ""
    while number:
        number, rest = divmod(number, 36)
        out = DIGITS[rest] + out
    return out or "0"


def _signature(bot_token: str, guest_id: int, issued: int) -> str:
    return sign(bot_token, f"adopt.{guest_id}.{issued}")[:SIGNATURE]


def adopt_link(
    bot_username: str,
    bot_token: str,
    guest_id: int,
    now: float | None = None,
    *,
    prefix: str = PREFIX,
) -> str:
    """The bot in Telegram, opened so that it takes this guest's account."""
    issued = int(time.time() if now is None else now)
    signature = _signature(bot_token, guest_id, issued)
    start = f"{prefix}{_base36(guest_id)}_{_base36(issued)}_{signature}"
    return f"https://t.me/{bot_username}?start={start}"


def _number(part: str, digits: int) -> int | None:
    return int(part, 36) if part.isascii() and part.isalnum() and len(part) <= digits else None


def guest_of(bot_token: str, start: str, now: float | None = None) -> int | None:
    """The guest a `/start` parameter of `adopt_link` names, while the link is fresh; None for
    any other."""
    normalized = (
        PREFIX + start.removeprefix(PLAY_PREFIX) if start.startswith(PLAY_PREFIX) else start
    )
    parts = normalized.removeprefix(PREFIX).split("_")
    if not normalized.startswith(PREFIX) or len(parts) != 3:
        return None
    guest_id, issued = _number(parts[0], 12), _number(parts[1], 8)
    if guest_id is None or issued is None or not GUEST_MIN <= guest_id < GUEST_MAX:
        return None
    if not parts[2].isascii() or not secrets.compare_digest(
        parts[2], _signature(bot_token, guest_id, issued)
    ):
        return None
    age = (time.time() if now is None else now) - issued
    return guest_id if 0 <= age <= LINK_SECONDS else None


class Merged(Enum):
    MOVED = "moved"
    FULL = "full"  # the Telegram account took MAX_GUESTS guests already: this one stays a guest
    NOTHING = "nothing"  # no such guest, already moved, or not a Telegram account to move into


def _user_columns() -> list[Column]:
    """Every column that holds a user's id, but the users' own and the web version's access: the
    guest's code and sessions never come to the Telegram account (`merge` drops them). A person's
    id in any other column: web_guest_ids.py."""
    found = []
    for table in Base.metadata.sorted_tables:
        if table.name in {
            User.__tablename__,
            WebGuest.__tablename__,
            WebAccess.__tablename__,
            UserAttribution.__tablename__,
            StaffLedger.__tablename__,
        }:
            continue
        for column in table.columns:
            to_users = any(
                key.column.table.name == User.__tablename__ for key in column.foreign_keys
            )
            if to_users or column.name == "user_id":
                found.append(column)
    return found


def _parent(column: Column) -> Column | None:
    """The user column of another table a row hangs on (a starter plan's videos on the plan)."""
    return next(
        (key.column for key in column.foreign_keys if key.column.table.name != User.__tablename__),
        None,
    )


async def _move(session: AsyncSession, column: Column, guest_id: int, user_id: int) -> None:
    """The guest's rows go to the user, but where the user has such a row: then the user's stays."""
    moved = update(column.table).where(column == guest_id).values({column.name: user_id})
    await session.execute(moved.prefix_with("OR IGNORE"))
    await session.execute(delete(column.table).where(column == guest_id))


async def _move_with_rows(
    session: AsyncSession, column: Column, rows: list[Column], guest_id: int, user_id: int
) -> None:
    """A row other rows hang on (a starter plan and its videos) comes with them, and only when the
    user has none: the user's own plan is never mixed with the guest's. Its key cannot change
    while rows hang on it, so it is copied to the user, they move, and the guest's is deleted."""
    table = column.table
    if await session.scalar(select(column).where(column == user_id).limit(1)) is None:
        values = [literal(user_id).label(c.name) if c is column else c for c in table.columns]
        copied = select(*values).where(column == guest_id)
        await session.execute(insert(table).from_select([c.name for c in table.columns], copied))
        for row in rows:
            await _move(session, row, guest_id, user_id)
    for row in rows:
        await session.execute(delete(row.table).where(row == guest_id))
    await session.execute(delete(table).where(column == guest_id))


async def _move_all(session: AsyncSession, guest_id: int, user_id: int) -> None:
    columns = _user_columns()
    for column in columns:
        if _parent(column) is not None:
            continue  # moved with the row it hangs on
        rows = [found for found in columns if _parent(found) is column]
        if rows:
            await _move_with_rows(session, column, rows, guest_id, user_id)
        else:
            await _move(session, column, guest_id, user_id)


async def _settle_tries(uow: Uow, guest: User, user: User) -> None:
    """The guest's bought tries come along. Won tries and the newbie's scenario only to an account
    that never played: each guest is a newbie of the games, and guests are easy to make.
    The ledger rows of all of them move (`_move_all`), so what stays behind gets a row too."""
    user.game_tries = (user.game_tries or 0) + (guest.game_tries or 0)
    if await uow.scenarios.has_played(user.id):
        for table in (NewbieRun, NewbiePing):
            await uow.session.execute(delete(table).where(table.user_id == guest.id))
        if guest.bonus_tries:
            await uow.wallet.try_key_moves.write(guest.id, BONUS, -guest.bonus_tries, "guest")
        return
    user.bonus_tries = (user.bonus_tries or 0) + (guest.bonus_tries or 0)


def _settle_wallet(guest: User, user: User) -> None:
    """Moves the guest's stars and keys into the Telegram account."""
    user.game_stars = (user.game_stars or 0) + (guest.game_stars or 0)
    user.game_stars_out = (user.game_stars_out or 0) + (guest.game_stars_out or 0)
    user.game_keys = (user.game_keys or 0) + (guest.game_keys or 0)


async def merge(uow: Uow, guest_id: int, user_id: int, *, user_is_new: bool = False) -> Merged:
    """Moves the guest's account into `user_id`'s: purchases, prizes, history, and the tries as
    `_settle_tries` says. Where both have a row of something one per user, the Telegram account's
    stays, but never over a paid premium copy (`settle_guest`). NOTHING when there is no such guest
    (or it is already merged), and into itself or another guest: that would only delete the
    guest's account. FULL when the account took MAX_GUESTS guests already.

    The bot runs updates at once, so links opened together (several guests into one account, one
    guest into two accounts) race: the account's lock is taken first, everything is read after
    it, and the guest is claimed in one statement that only one of them wins."""
    if guest_id == user_id or is_web_guest(user_id):
        return Merged.NOTHING
    for account in (user_id, guest_id):  # what plays or buys for either account waits
        await uow.video_starter.lock(account)
    # Read under the lock, as the database has it now: not as this session read it before.
    record = await uow.session.get(WebGuest, guest_id, populate_existing=True)
    guest = await uow.session.get(User, guest_id, populate_existing=True)
    user = await uow.session.get(User, user_id, populate_existing=True)
    if guest is None or record is None or record.merged_into is not None or user is None:
        return Merged.NOTHING
    if await uow.web_chat.guests_merged_into(user_id) >= MAX_GUESTS:
        return Merged.FULL
    if not await uow.web_chat.claim(guest_id, user_id):
        return Merged.NOTHING
    await _settle_tries(uow, guest, user)
    _settle_wallet(guest, user)
    user.lang = user.lang or guest.lang
    user.welcomed = user.welcomed or guest.welcomed
    if not user.source and guest.source:
        user.source = guest.source
    await uow.flush()
    uow.session.expunge(guest)
    await uow.session.execute(delete(WebAccess).where(WebAccess.user_id == guest_id))
    await move_codes(uow, guest_id, user_id)
    await merge_guest_attribution(uow, guest_id, user_id, user_is_new=user_is_new)
    await uow.premium.settle_guest(guest_id, user_id)
    await uow.game_streak.give_up_days(guest_id, user_id)
    await _move_all(uow.session, guest_id, user_id)
    await uow.session.execute(delete(User).where(User.id == guest_id))
    return Merged.MOVED
