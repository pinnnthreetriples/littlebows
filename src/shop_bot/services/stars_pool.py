"""The pool of Stars bots: once the current bot has taken `stars_bot_limit` stars, the next free
bot of the pool replaces it by itself (services/stars_bot.switch), and the full one waits in the
pool. Telegram lets stars be withdrawn 21 days after they were paid, so a full bot is free to
take payments again HOLD after it was replaced: the pool goes round like a magazine.

The limit is checked after every payment, so a bot ends a little above it: an invoice is never
cut in the middle. With the limit 0 nothing is replaced."""

import asyncio
import json
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.stars_bot import POOL, SINCE, StarsBot, bot_id, switch

logger = logging.getLogger(__name__)
LIMIT = "stars_bot_limit"
WARNED = "stars_bot_pool_warned"  # the SINCE of the bot the «pool is empty» alert was sent for
HOLD = timedelta(days=21)
ME_SECONDS = 5
# Two payments at once replace the bot once; an admin's change of the pool waits for a rotation.
_lock = asyncio.Lock()


@dataclass(frozen=True)
class Spare:
    token: str
    name: str = ""  # the bot's username, '' when Telegram did not tell
    filled_at: datetime | None = None  # when it was replaced as full; None: never used
    stars: int = 0  # what it had taken by then

    @property
    def bot_id(self) -> int:
        return bot_id(self.token)

    @property
    def free_at(self) -> datetime | None:
        return self.filled_at + HOLD if self.filled_at else None

    def ready(self, now: datetime) -> bool:
        return self.free_at is None or self.free_at <= now


def load(raw: str) -> list[Spare]:
    try:
        return [
            Spare(
                token=str(e["token"]),
                name=str(e.get("name") or ""),
                filled_at=datetime.fromisoformat(e["filled_at"]) if e.get("filled_at") else None,
                stars=int(e.get("stars") or 0),
            )
            for e in json.loads(raw)
        ]
    except (ValueError, KeyError, TypeError, AttributeError):
        return []  # nothing saved, or damaged: the pool is empty


def dump(pool: list[Spare]) -> str:
    return json.dumps(
        [
            {
                "token": s.token,
                "name": s.name,
                "filled_at": s.filled_at.isoformat() if s.filled_at else None,
                "stars": s.stars,
            }
            for s in pool
        ]
    )


async def spares(uow: Uow) -> list[Spare]:
    return load(await uow.settings.get(POOL, fresh=True))


async def taken(uow: Uow) -> int:
    """The stars the current bot has taken. A bot connected before the pool existed has no
    start time: it counts from now."""
    raw = await uow.settings.get(SINCE, fresh=True)
    try:
        since = datetime.fromisoformat(raw)
    except ValueError:
        await uow.settings.set(SINCE, utc_now().isoformat())
        return 0
    return await uow.stars_payments.taken_since(since)


async def username(bot: Bot) -> str:
    try:
        async with asyncio.timeout(ME_SECONDS):
            return (await bot.me()).username or ""
    except (TelegramAPIError, TimeoutError):
        return ""


@asynccontextmanager
async def _changing(uow: Uow) -> AsyncGenerator[None]:
    """Around a change of the pool, from its reading to its commit: a rotation reads the pool, asks
    Telegram and writes it back whole, so a change made meanwhile would be lost. What the caller
    wrote is committed first: an open write would keep the rotation from saving."""
    await uow.commit()
    async with _lock:
        yield
        await uow.commit()


async def add(uow: Uow, stars: StarsBot, shop: Bot, token: str) -> Spare:
    """Puts a bot into the pool once Telegram has confirmed its token; a Notice says what is
    wrong. A bot already in the pool gets the new token and keeps its place."""
    bot = await stars.open(token, shop=shop)
    try:
        name = await username(bot)
    finally:
        await bot.session.close()
    async with _changing(uow):
        if stars.bot is not None and bot.id == stars.bot.id:  # the same bot, a reissued token
            raise Notice("Этот бот сейчас принимает оплату: в обойму добавляют других ботов.")
        pool = await spares(uow)
        known = next((s for s in pool if s.bot_id == bot.id), None)
        spare = replace(known, token=token, name=name) if known else Spare(token, name)
        pool = [spare if s is known else s for s in pool] if known else [*pool, spare]
        await uow.settings.set(POOL, dump(pool))
        admin_journal.note(uow, uow.actor, "pool_add", _named(spare))
    return spare


def _named(spare: Spare) -> str:
    return f"@{spare.name}" if spare.name else f"бот {spare.bot_id}"


async def remove(uow: Uow, spare_id: int) -> None:
    async with _changing(uow):
        pool = await spares(uow)
        await uow.settings.set(POOL, dump([s for s in pool if s.bot_id != spare_id]))
        for spare in pool:
            if spare.bot_id == spare_id:
                admin_journal.note(uow, uow.actor, "pool_remove", _named(spare))


async def rotate(uow: Uow, stars: StarsBot, shop: Bot, config: Settings) -> None:
    """After a payment: replaces the current bot when it has reached the limit. Never raises:
    the payment it follows is already settled."""
    async with _lock:
        try:
            await _rotate(uow, stars, shop, config)
            await uow.commit()
        except (Notice, SQLAlchemyError, TelegramAPIError) as error:
            logger.exception("The Stars bot was not replaced: %s", error)
            await uow.rollback()


async def _rotate(uow: Uow, stars: StarsBot, shop: Bot, config: Settings) -> None:
    limit = await uow.settings.get_int(LIMIT, fresh=True)
    current = stars.bot
    if limit <= 0 or current is None:
        return
    got = await taken(uow)
    if got < limit:
        return
    now = utc_now()
    pool = await spares(uow)
    await uow.commit()  # no connection is held while Telegram answers about the bots
    old = await username(current) or str(current.id)
    chosen, bot = await _next_free(stars, shop, pool, now)
    if chosen is None or bot is None:
        await _warn_empty(uow, shop, config, old, got, limit)
        return
    rest = [s for s in pool if s is not chosen and s.bot_id != current.id]
    rest.append(Spare(current.token, old, now, got))
    await uow.settings.set(POOL, dump(rest))
    await switch(uow, stars, bot)
    free = sum(1 for s in rest if s.ready(now))
    text = (
        f"🔄 Бот для звёзд сменён: @{old} набрал {got} ⭐ (лимит {limit}).\n"
        f"Теперь оплату принимает @{chosen.name or chosen.bot_id}.\n"
        f"Вывести звёзды с @{old} можно с {(now + HOLD):%d.%m.%Y}.\n"
        f"Свободных ботов в обойме: {free}."
    )
    await to_admins(uow, shop, config, text)


async def _next_free(
    stars: StarsBot, shop: Bot, pool: list[Spare], now: datetime
) -> tuple[Spare | None, Bot | None]:
    """The first bot of the pool that can take over: never used ones first, then the one that
    has waited longest. A bot Telegram no longer accepts is skipped."""
    current = stars.bot.id if stars.bot else 0
    free = sorted(
        (s for s in pool if s.ready(now) and s.bot_id != current),
        key=lambda s: s.filled_at or datetime.min,
    )
    for spare in free:
        try:
            return spare, await stars.open(spare.token, shop=shop)
        except Notice as notice:
            logger.warning("The spare Stars bot %s cannot take over: %s", spare.bot_id, notice)
    return None, None


async def _warn_empty(
    uow: Uow, shop: Bot, config: Settings, name: str, got: int, limit: int
) -> None:
    since = await uow.settings.get(SINCE)
    if await uow.settings.get(WARNED) == since:
        return  # the admins already know about this bot
    await uow.settings.set(WARNED, since)
    text = (
        f"⚠️ Бот для звёзд @{name} набрал {got} ⭐ (лимит {limit}), но сменить его не на кого: "
        "в обойме нет свободного бота. Оплата продолжает идти на него.\n"
        "Добавьте бота: ⚙️ Настройки → 💳 Оплата → 🔄 Обойма ботов."
    )
    await uow.commit()  # no SQLite lock is held while Telegram answers
    if not await to_admins(uow, shop, config, text):
        await uow.settings.set(WARNED, "")  # nobody heard it: said again after the next payment
