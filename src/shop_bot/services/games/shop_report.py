"""The owner's report on the purchases and the players: where a purchase was asked for, the refused
withdrawals, the gifts of tries, who left and came back, and the last changes of the numbers."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.db.models.shop_log import ShopLog
from shop_bot.repos.shop_report import Asked
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow

KIND = "shop"
EDITS = 10  # the changes shown


@dataclass(frozen=True)
class ShopReport:
    opened: dict[str, int]
    invoices: list[Asked]
    withdrawals: dict[str, int]  # refused, by the reason
    log: dict[str, tuple[int, int]]
    reminded: tuple[int, int]
    edits: list[ShopLog]


async def shop_report(uow: Uow, days: int, now: datetime, without: frozenset[int]) -> ShopReport:
    """The report of the `days` days before `now` (naive UTC); `without`: the admins."""
    since = now - timedelta(days=days)
    span = Span(since, now, without)
    repo = uow.reports.shop
    return ShopReport(
        opened=await repo.opened(span),
        invoices=await repo.invoices(span),
        withdrawals=await uow.reports.game.refusals("withdraw", span),
        log=await repo.log(span),
        reminded=await repo.reminded(span),
        edits=await repo.edits(Span(since, now), EDITS),
    )
