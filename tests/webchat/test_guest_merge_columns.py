"""No column that holds a person's id is forgotten when a guest of the site moves into a Telegram
account: it moves, or services/web_guest_ids.py says why not."""

import importlib
import pkgutil
import re
from collections.abc import Iterable

from sqlalchemy import BigInteger, Column, ForeignKey, Integer, MetaData, Table

from shop_bot.db import models
from shop_bot.db.base import Base
from shop_bot.services import web_guests
from shop_bot.services.web_guest_ids import BY_HAND, NOT_MOVED

for _module in pkgutil.iter_modules(models.__path__):
    importlib.import_module(f"{models.__name__}.{_module.name}")

PERSON = re.compile(
    r"(_id|_by|_into)$|(^|_)(user|owner|payer|author|admin|actor|recipient|chat|inviter|referrer)$"
)


def _looks_like_a_person(column: Column) -> bool:
    """A Telegram id needs BigInteger; an Integer one gives itself away by its name."""
    if not isinstance(column.type, Integer):
        return False
    # A foreign key says whose number it is: `users.id` moves by itself, a game's is not a person.
    if any(key.target_fullname.split(".")[-1] != "user_id" for key in column.foreign_keys):
        return False
    if column.primary_key and column.name == "id":
        return False
    if column.name.endswith("message_id"):
        return False
    return isinstance(column.type, BigInteger) or PERSON.search(column.name) is not None


def _people(tables: Iterable[Table]) -> set[str]:
    return {str(c) for table in tables for c in table.columns if _looks_like_a_person(c)}


def _forgotten(tables: Iterable[Table]) -> list[str]:
    moved = {str(column) for column in web_guests._user_columns()} | set(BY_HAND)
    return sorted(_people(tables) - moved - set(NOT_MOVED))


def test_every_persons_id_moves_with_the_guest_or_says_why_not() -> None:
    forgotten = _forgotten(Base.metadata.sorted_tables)

    assert forgotten == [], (
        f"{forgotten} may hold a person's id, and a guest who moves into Telegram would leave it "
        "behind. In services/web_guest_ids.py: move it in `move_codes` and add it to BY_HAND, or "
        "add it to NOT_MOVED with the reason."
    )
    stale = set(NOT_MOVED) - _people(Base.metadata.sorted_tables)
    assert stale == set(), f"NOT_MOVED in services/web_guest_ids.py names no such column: {stale}"


def test_the_guard_sees_an_unlisted_column() -> None:
    metadata = MetaData()
    Table("plans", metadata, Column("user_id", BigInteger, primary_key=True))
    referrals = Table(
        "referrals",
        metadata,
        Column("id", Integer, primary_key=True),
        Column("referrer_id", Integer),
        Column("invited_by", BigInteger),
        Column("owner", Integer),
        Column("friend", BigInteger),
        Column("plan_owner_id", ForeignKey("plans.user_id")),
    )

    assert _forgotten([referrals]) == [
        "referrals.friend",
        "referrals.invited_by",
        "referrals.owner",
        "referrals.plan_owner_id",
        "referrals.referrer_id",
    ]
