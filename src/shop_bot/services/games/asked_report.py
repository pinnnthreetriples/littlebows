"""The owner's report on what surrounds the games: on which screen invoices are asked for and which are
paid, why stars could not be taken out, who played after a reminder, who blocked the bot and who came
back. The admins are in no number, and a refusal names nobody. What became of the newcomers
is the funnel's to tell (services/funnel.py), who edited what the journal's."""

from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.contacts import BACK, LEFT
from shop_bot.repos.invoice_places import Asked
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.repos.uow import Uow
from shop_bot.services.places import BOT, SITE

FROM_CHAT = (BOT, SITE)


@dataclass(frozen=True)
class Place:
    """A screen: the invoices asked for there, those of them paid, their money. A purchase in a chat has the `kind` of goods for its screen."""

    name: str | None
    kind: str | None
    asked: int
    paid: int
    money: Money


@dataclass(frozen=True)
class AskedReport:
    places: list[Place]  # where most are asked for first
    refusals: dict[str, int]  # of a withdrawal, by the reason
    reminded: int  # the reminders sent a day ago or earlier
    played: int  # of them, those with a play within 24 hours
    blocked: int  # the users who blocked the bot in the period
    back: int  # those who came back in it
    since: datetime | None  # the first of the reminders and blocks written down; None: none is yet

    @property
    def asked(self) -> int:
        return sum(place.asked for place in self.places)

    @property
    def paid(self) -> int:
        return sum(place.paid for place in self.places)


def places(rows: list[Asked]) -> list[Place]:
    found: dict[tuple[str | None, str | None], Place] = {}
    for row in rows:
        key = row.place, row.kind if row.place in FROM_CHAT else None
        was = found.get(key, Place(*key, 0, 0, Money()))
        found[key] = Place(*key, was.asked + row.asked, was.paid + row.paid, was.money + row.money)
    return sorted(found.values(), key=lambda place: -place.asked)


async def report(uow: Uow, span: Span, days: tuple[str, str], now: datetime) -> AskedReport:
    """`days`: the first and the last shop day of the span; `now`: naive UTC."""
    contacts = uow.users.contacts
    reminded, played = await contacts.after_reminder(span, now)
    return AskedReport(
        places=places(await uow.invoices.asked(span)),
        refusals=await uow.play_draws.stats.refusals("withdraw", *days),
        reminded=reminded,
        played=played,
        blocked=await contacts.people(span, LEFT),
        back=await contacts.people(span, BACK),
        since=await contacts.since(),
    )
