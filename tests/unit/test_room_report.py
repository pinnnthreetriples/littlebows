"""The owner's report on the secret room (services/games/room_report.py): what a key gave, and where
the spent ones came from."""

from datetime import datetime, timedelta

import pytest

from shop_bot.db.models.shop import User
from shop_bot.repos.room_stats import KeyMove
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games import room_report
from shop_bot.services.games.plan import Due, Returned
from shop_bot.services.games.room_report import origins
from tests.play_history import config, keys, played, pool, room, spun

NOW = datetime(2026, 11, 6, 12, 0)
HOUR, DAY = timedelta(hours=1), timedelta(days=1)
WEEK = Span(NOW - 7 * DAY, NOW)


@pytest.fixture(autouse=True)
async def players(uow: Uow) -> None:
    for user_id in (1, 2, 3):
        uow.add(User(id=user_id, first_name="а"))
    await uow.flush()


async def test_a_key_next_to_its_plan(uow: Uow) -> None:
    """The sectors 10, 10 and 100 of one weight: 40 stars a key; with the big one closed 10."""
    by = await config(uow.session, room((1, 10, 1), (2, 10, 1), (3, 100, 1), cap=50))
    for stars in (10, 100, 100):
        await spun(uow.session, 1, NOW - HOUR, by, stars)
    await spun(uow.session, 2, NOW - HOUR, by, 10, limited=True)
    await spun(uow.session, 2, NOW - HOUR, by, 100, admin=True)
    await spun(uow.session, 2, NOW - HOUR, None, 100)  # before the record
    found = await room_report.figures(uow, WEEK)
    assert (found.spins, found.limited, found.stars, found.fact) == (4, 1, 220, 55)
    assert found.plan == pytest.approx(40) and found.due == pytest.approx((3 * 40 + 10) / 4)
    # A spin of three sectors: (100 + 100 + 10000) / 3 − 40² = 1800; of the small ones: 0.
    assert found.reach == pytest.approx(1.96 * (3 * 1800) ** 0.5 / 4)
    assert found.early and found.odd == 0
    assert found.sectors[10].came == 2 and found.sectors[10].due == pytest.approx(3)
    assert found.sectors[100] == Due(2, pytest.approx(1), pytest.approx(2 / 3))
    assert await uow.play_draws.room_stats.players(WEEK) == 2


async def test_nobody_spun(uow: Uow) -> None:
    found = await room_report.figures(uow, WEEK)
    assert (found.spins, found.fact, found.early, found.sectors) == (0, 0, True, {})
    assert await room_report.key_origins(uow, WEEK) == {}
    assert await room_report.returned(uow, NOW, frozenset()) == (Returned(0, 0), Returned(0, 0))


async def test_the_oldest_key_goes_first(uow: Uow) -> None:
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    won = await played(uow.session, wheel, 1, NOW - DAY, await config(uow.session, pool()), 1)
    by = await config(uow.session, room((1, 10, 1)))
    for move in (keys(1, 1, "opening"), keys(1, 2, "deck", won.id), keys(1, 1, "streak", won.id)):
        uow.add(move)
        await uow.flush()
    await spun(uow.session, 1, NOW - 8 * DAY, by, 10)  # the old key, before the period
    for _ in range(3):
        await spun(uow.session, 1, NOW - HOUR, by, 10)
    await spun(uow.session, 2, NOW - HOUR, by, 10)  # the ledger knows of no key
    assert await room_report.key_origins(uow, WEEK) == {"wheel": 2, "streak": 1, "unknown": 1}


def test_keys_taken_back_given_and_brought_by_a_guest() -> None:
    """A refund takes the oldest key away and names no origin; a gift of an admin is one; the keys a
    guest won stand among the account's by their time."""
    ledger = [
        KeyMove(1, 1, "deck", 5, "wheel"),
        KeyMove(1, 2, "admin", None, None),
        KeyMove(1, -1, "refund", 9, None),
        KeyMove(1, -1, "room", 100, None),
        KeyMove(1, 1, "deck", 6, "mines"),
        KeyMove(1, -1, "room", 101, None),
        KeyMove(1, -1, "room", 102, None),
        KeyMove(1, -1, "room", 103, None),
    ]
    assert origins(ledger, {100, 101, 102, 103}) == {"admin": 2, "mines": 1, "unknown": 1}
    assert origins(ledger, {102}) == {"mines": 1}


async def test_who_spun_again(uow: Uow) -> None:
    by = await config(uow.session, room((1, 10, 1)))
    first = NOW - 10 * DAY
    for user_id, then in ((1, 30 * HOUR), (2, 3 * DAY)):
        await spun(uow.session, user_id, first, by, 10)
        await spun(uow.session, user_id, first + then, by, 10)
    assert await room_report.returned(uow, NOW, frozenset()) == (Returned(2, 1), Returned(2, 2))
    assert (await room_report.returned(uow, NOW, frozenset({1})))[0] == Returned(1, 0)
