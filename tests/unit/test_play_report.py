"""The owner's report on the wheel and «Сапёр» (services/games/play_report.py): its numbers next to
ones counted by hand, and what must not be in them."""

from datetime import datetime, timedelta

import pytest

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import Game
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import User
from shop_bot.repos.play_stats import Videos
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play_report
from shop_bot.services.games.plan import (
    Batch,
    Due,
    Mean,
    PerSpin,
    Returned,
    mean_of,
    per_spin,
    stray,
)
from shop_bot.services.games.play_report import ALL, Back, Gives, Side
from tests.play_history import config, played, pool, prize

NOW = datetime(2026, 11, 6, 12, 0)
HOUR, DAY = timedelta(hours=1), timedelta(days=1)
WEEK = Span(NOW - 7 * DAY, NOW)
VIDEO, TRY, EMPTY = Gives(1), Gives(0, 1), Gives()


@pytest.fixture
async def wheel(uow: Uow) -> Game:
    for user_id in (1, 2, 3):
        uow.add(User(id=user_id, first_name="а"))
    await uow.flush()
    found = await uow.games.game_by_kind("wheel")
    assert found is not None
    return found


async def test_the_numbers_are_those_counted_by_hand(uow: Uow, wheel: Game) -> None:
    """Eight bought plays: three videos, a try, four empty. A key gives 40 stars, a try costs 20.
    The plan: a play gives 40 × ¼ = 10 stars and ¼ of a try, so 10 / ¾ / 20 = ⅔ of its price.
    The fact: 120 / 8 = 15 stars and ⅛ of a try, so 15 / ⅞ / 20 = 6/7."""
    by = await config(uow.session, pool())
    for won in (1, 1, 1, 2, 3, 3, 3, 3):
        await played(uow.session, wheel, 1, NOW - HOUR, by, won)
    await played(uow.session, wheel, 2, NOW - HOUR, by, 1, source="free")
    found = await play_report.figures(uow, wheel.id, WEEK)
    assert (found.plays, found.wins) == (9, 5)
    assert found.sides == {"bought": Side(8, 4, 3, 1), "free": Side(1, 1, 1, 0)}
    back = found.back
    assert back is not None and back.fact == pytest.approx(6 / 7)
    assert back.plan == back.due == pytest.approx(2 / 3)
    # The variance of a play: ¼ × 40² + ¼ × (40/3)² − (40/3)² = 800/3.
    assert back.reach == pytest.approx(1.96 * (800 / 3 * 8) ** 0.5 / 8 / 0.75 / 20)
    assert back.early and back.odd == 0
    assert found.prizes["bought"] == {
        EMPTY: Due(4, 4.0, 2.0),
        TRY: Due(1, 2.0, 1.5),
        VIDEO: Due(3, 2.0, 1.5),
    }
    assert found.prizes[ALL][VIDEO] == Due(4, 2.25, 1.6875)
    assert await uow.play_draws.stats.players(wheel.id, WEEK) == {
        **{"all": 2, "free": 1, "bonus": 0, "bought": 1}
    }


async def test_an_empty_shop_and_a_single_play(uow: Uow, wheel: Game) -> None:
    nothing = await play_report.figures(uow, wheel.id, WEEK)
    assert (nothing.plays, nothing.back, nothing.prizes[ALL]) == (0, None, {})
    nobody = await play_report.people(uow, wheel.id, WEEK, NOW)
    assert (nobody.players[ALL], nobody.dry, nobody.week) == (0, (0, 0, 0), Returned(0, 0))
    await played(uow.session, wheel, 1, NOW - HOUR, await config(uow.session, pool()))
    one = await play_report.figures(uow, wheel.id, WEEK)
    assert one.plays == 1 and one.back is not None and one.back.fact == 0 and one.back.early


async def test_what_is_not_counted(uow: Uow, wheel: Game) -> None:
    """A play from before the record, an admin's, one of a player who is an admin now, one of the
    other game, one outside the period."""
    by = await config(uow.session, pool())
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    at = NOW - HOUR
    await played(uow.session, wheel, 1, at, None, 1)
    await played(uow.session, wheel, 1, at, by, 1, admin=True)
    await played(uow.session, wheel, 2, at, by, 1)
    await played(uow.session, mines, 1, at, by, 1)
    await played(uow.session, wheel, 1, NOW - 8 * DAY, by, 1)
    span = Span(WEEK.since, WEEK.until, frozenset({2}))
    assert (await play_report.figures(uow, wheel.id, span)).plays == 0
    assert (await play_report.figures(uow, mines.id, span)).plays == 1


async def test_the_due_is_by_the_draw_and_the_plan_by_the_settings(uow: Uow, wheel: Game) -> None:
    """The week's correction halved the video of a bought try, and the archive could not pay the
    prize of ten: the plan does not know of it, the due does."""
    by = await config(uow.session, pool(prize(1, 1), prize(3), prize(4, 10, paid=2)))
    for won in (1, 3):
        await played(uow.session, wheel, 1, NOW - HOUR, by, won, weights={"1": 1, "3": 3})
    found = await play_report.figures(uow, wheel.id, WEEK)
    assert found.back is not None and found.unpaid == 2
    assert found.back.due == pytest.approx(40 / 4 / 20)
    assert found.back.plan == pytest.approx(40 * (1 + 10 * 2) / 4 / 20)
    assert Gives(10) not in found.prizes[ALL]


async def test_a_deleted_or_edited_prize_stays_what_it_was(uow: Uow, wheel: Game) -> None:
    """The report reads the snapshot: the prize 1 gave one video, then five; it is gone now."""
    was = await config(uow.session, pool(prize(1, 1), prize(3)))
    then = await config(uow.session, pool(prize(1, 5), prize(3)))
    await played(uow.session, wheel, 1, NOW - 2 * HOUR, was, 1)
    await played(uow.session, wheel, 1, NOW - HOUR, then, 1)
    prizes = (await play_report.figures(uow, wheel.id, WEEK)).prizes[ALL]
    assert prizes[Gives(1)] == prizes[Gives(5)] == Due(1, 0.5, 0.25)


async def test_a_draw_nothing_could_come_out_of(uow: Uow, wheel: Game) -> None:
    by = await config(uow.session, pool())
    await played(uow.session, wheel, 1, NOW - HOUR, by, 3, weights={"1": 0, "2": 0, "3": 0})
    prizes = (await play_report.figures(uow, wheel.id, WEEK)).prizes[ALL]
    assert prizes == {EMPTY: Due(1, 1.0, 0.0)}


def test_tries_that_win_tries_without_end() -> None:
    endless = mean_of([1.0], [0.0], [1])
    assert endless == Mean(0.0, 1.0, 0.0)
    fact, plan = per_spin([Batch(2, 0, 2, 20, endless)])
    assert fact == plan == PerSpin(0, 1, 20) and plan.rate is None
    assert stray([Batch(2, 0, 2, 20, endless)], plan) is None
    back = Back(None, None, None, None)
    assert back.early and back.odd == 0


def test_what_chance_explains() -> None:
    """100 draws of ½: 95 of 100 times within 9.8 of 50; of ten prizes looked at together each is
    allowed 14, and half a draw more as a count is whole."""
    usual, far = Due(62, 50, 25), Due(66, 50, 25)
    assert usual.reach(1) == pytest.approx(10.3, abs=0.01)
    assert usual.reach(10) == pytest.approx(14.54, abs=0.01)
    assert (usual.odd(1), usual.odd(10), far.odd(10), Due(34, 50, 25).odd(10)) == (1, 0, 1, -1)
    assert Due(30, 4.9, 4).early and Due(30, 4.9, 4).odd(1) == 0
    assert [Back(f, 0.5, 0.5, 0.1).odd for f in (0.45, 0.61, 0.39)] == [0, 1, -1]


async def test_who_left_and_who_came_back(uow: Uow, wheel: Game) -> None:
    """The first player began before the record: he is no newcomer. The second came back on the next
    day, the third did not; he stopped on five empty plays in a row."""
    by = await config(uow.session, pool())
    await played(uow.session, wheel, 1, NOW - 40 * DAY, None)
    began = NOW - 20 * DAY
    for user_id, at in ((1, began), (1, began + 30 * HOUR), (2, began), (2, began + 30 * HOUR)):
        await played(uow.session, wheel, user_id, at, by, 1)
    for n in range(5):
        await played(uow.session, wheel, 3, began + n * HOUR, by, 3)
    found = await play_report.people(uow, wheel.id, Span(NOW - 30 * DAY), NOW)
    assert found.players == {"all": 3, "free": 0, "bonus": 0, "bought": 3}
    assert found.dry == (5, 1, 1)
    assert found.next_day == found.week == Returned(2, 1)


async def test_a_guest_of_the_site_who_came_into_his_account_is_one_player(
    uow: Uow, wheel: Game
) -> None:
    """The plays of a guest move to the account (services/web_guests.py), the record goes by the
    play: nothing is counted twice or lost."""
    by = await config(uow.session, pool())
    before = await played(uow.session, wheel, 1, NOW - 2 * HOUR, by, 1, site=True)
    await played(uow.session, wheel, 2, NOW - HOUR, by, 3)
    before.user_id = 2
    await uow.flush()
    assert (await play_report.figures(uow, wheel.id, WEEK)).plays == 2
    assert (await uow.play_draws.stats.players(wheel.id, WEEK))[ALL] == 1


async def test_the_limits_the_refusals_and_the_hats(uow: Uow, wheel: Game) -> None:
    by, at = await config(uow.session, pool()), NOW - HOUR
    await played(uow.session, wheel, 1, at, by, capped="video_week,budget", hats="48")
    await played(uow.session, wheel, 1, at, by, capped="budget", hats="48")
    await played(uow.session, wheel, 1, at, by, hats="0", scenario_run_id=1)
    assert await uow.play_draws.stats.capped(wheel.id, WEEK) == ({"video_week": 1, "budget": 2}, 1)
    assert await uow.play_draws.stats.hats(wheel.id, WEEK) == {"0": 1, "48": 2}
    for day, reason in (
        ("2026-11-05", "no_tries"),
        ("2026-11-06", "no_tries"),
        ("2026-11-07", "x"),
    ):
        await uow.play_draws.refused(day, "wheel", reason)
    await uow.play_draws.refused("2026-11-06", "mines", "failed")
    assert await uow.play_draws.stats.refusals("wheel", "2026-11-05", "2026-11-06") == {
        "no_tries": 2
    }


async def test_what_became_of_the_wins(uow: Uow, wheel: Game) -> None:
    by, at = await config(uow.session, pool()), NOW - HOUR
    held = {"held_at": at}
    first = await played(uow.session, wheel, 1, at, by, 1, deck_kept=1, deck_sold=0, **held)
    second = await played(uow.session, wheel, 1, at, by, 1, deck_kept=0, deck_sold=1, **held)
    await played(uow.session, wheel, 1, at, by, 1, late=True, deck_kept=1, deck_sold=0, **held)
    waits = await played(uow.session, wheel, 1, at, by, 1, **held)
    stats = uow.play_draws.stats
    assert await stats.videos(wheel.id, WEEK) == Videos(kept=1, late=1, sold=1, waiting=1)
    for play, outcome, paid in ((first, "all", 4), (second, "sell", 0), (waits, None, 0)):
        row = NewbieChest(play_id=play.id, user_id=1, outcome=outcome, paid_tries=paid)
        row.created_at = at
        uow.add(row)
    offer = {"user_id": 1, "percent": 25, "state": "done", "created_at": at}
    uow.add(SaleChest(play_id=first.id, bought=2, paid_tries=5, **offer))
    uow.add(SaleChest(play_id=second.id, **offer))
    uow.add(WonDiscount(user_id=1, play_id=first.id, percent=20, won_at=at))
    await uow.flush()
    assert await stats.chests(wheel.id, WEEK) == ({"all": 1, "sell": 1}, 4)
    assert await stats.sales(wheel.id, WEEK) == (2, 1, 5)
    assert await stats.coupons(wheel.id, WEEK) == (1, 0)
