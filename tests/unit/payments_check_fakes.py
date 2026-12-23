"""Telegram's side of the daily payments check: Stars bots with a list of transactions each, a
clock, and one run of the check in a session of its own, as the background job does it."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError, TelegramUnauthorizedError
from aiogram.methods import GetStarTransactions
from aiogram.types import StarTransaction, StarTransactions, TransactionPartnerUser, User
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import payments_check
from tests.handlers.harness import ADMIN_ID, RecordingSession
from tests.unit.stars_fakes import CONFIG, PAYER, recording_bot, sent

STARS_TOKEN = "2:stars"  # noqa: S105 - a fake test token
STARS_CONFIG = CONFIG.model_copy(update={"stars_bot_token": SecretStr(STARS_TOKEN)})
MORNING = datetime(2026, 12, 25, 8, 0)  # UTC, 11:00 of the shop
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)


class Telegram(RecordingSession):
    """Every Stars bot of the test, by token."""

    def __init__(self) -> None:
        super().__init__()
        self.lists: dict[str, list[StarTransaction]] = {STARS_TOKEN: []}
        self.down: set[str] = set()
        self.revoked: set[str] = set()
        self.asked: list[tuple[str, int | None]] = []  # (token, offset)
        self.while_asked: Callable[[], Awaitable[None]] | None = None

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        assert isinstance(method, GetStarTransactions)  # it never writes anything to Telegram
        self.asked.append((bot.token, method.offset))
        if self.while_asked is not None:
            await self.while_asked()
        if bot.token in self.down:
            raise TelegramNetworkError(method=method, message=f"no route to bot{bot.token}/")
        if bot.token in self.revoked:
            raise TelegramUnauthorizedError(method=method, message="Unauthorized")
        start = method.offset or 0
        page = self.lists[bot.token][start : start + (method.limit or 100)]
        return StarTransactions(transactions=page)


def deal(
    charge: str,
    ago: timedelta = HOUR,
    *,
    refund: bool = False,
    amount: int = 160,
    kind: str = "invoice_payment",
) -> StarTransaction:
    user = TransactionPartnerUser(
        transaction_type=kind,
        user=User(id=PAYER, is_bot=False, first_name="Анна"),
        invoice_payload="inv-7",
    )
    side = {"receiver": user} if refund else {"source": user}
    return StarTransaction(
        id=charge, amount=amount, date=(MORNING - ago).replace(tzinfo=UTC), **side
    )


class Shop:
    """The shop at `now`, and the messages its admin got."""

    def __init__(self, maker: async_sessionmaker, patch: pytest.MonkeyPatch) -> None:
        self.maker, self.now, self.bot, self.config = maker, MORNING, recording_bot(), STARS_CONFIG
        self.telegram = Telegram()
        patch.setattr(payments_check, "STARTED", float("-inf"))
        patch.setattr(payments_check, "utc_now", lambda: self.now)
        patch.setattr(payments_check, "local_now", lambda _config: self.now + 3 * HOUR)
        patch.setattr(payments_check, "real_bot", lambda t: Bot(t, session=self.telegram))

    @property
    def told(self) -> list[str]:
        return sent(self.bot, ADMIN_ID)

    async def check(self, after: timedelta = timedelta(0)) -> None:
        """The step of a tick `after` the last one: nothing but the database is remembered."""
        self.now += after
        async with self.maker() as session:
            await payments_check.check_payments(Uow(session), self.bot, self.config)

    async def add(self, *rows: object) -> None:
        async with self.maker() as session:
            session.add_all(rows)
            await session.commit()

    async def set(self, key: str, value: str) -> None:
        async with self.maker() as session:
            await Uow(session).settings.set(key, value)
            await session.commit()

    async def saved(self, charge: str, status: str = "credited") -> None:
        await self.add(
            StarsPayment(
                charge_id=charge,
                payer_id=PAYER,
                payload="inv-7",
                currency="XTR",
                total_amount=160,
                status=status,
            )
        )
