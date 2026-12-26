"""The edits of the games' settings as the plays met them (services/games/edits.py)."""

from datetime import datetime, timedelta

from shop_bot.db.models.shop import User
from shop_bot.repos.play_stats import Switch
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play_report
from shop_bot.services.games.edits import WINDOW, Change, Edit, Weight, changes, edits, spans
from shop_bot.services.games.play_report import Gives
from tests.play_history import config, played, pool, prize, room, spun

NOW = datetime(2026, 11, 6, 12, 0)
MINUTE, HOUR, DAY = timedelta(minutes=1), timedelta(hours=1), timedelta(days=1)
SINCE = NOW - WINDOW


def test_changes_close_together_are_one_edit() -> None:
    a, b, c = NOW - 3 * DAY, NOW - 3 * DAY + 20 * MINUTE, NOW - DAY
    found = edits([Switch(c, 3, 4), Switch(b, 2, 3), Switch(a, 1, 2)], SINCE, NOW)
    assert found == [Edit(3, 4, b, c, c, NOW), Edit(1, 3, SINCE, a, b, c)]
    assert edits([], SINCE, NOW) == []


def test_settings_put_back_at_once_are_no_edit() -> None:
    """Tried and put back: the plays before and after it stand on one side of the next edit."""
    tried, back, real = NOW - 3 * DAY, NOW - 3 * DAY + MINUTE, NOW - DAY
    found = edits([Switch(real, 1, 5), Switch(back, 2, 1), Switch(tried, 1, 2)], SINCE, NOW)
    assert found == [Edit(1, 5, SINCE, real, real, NOW)]


def test_what_exactly_changed() -> None:
    was = pool(prize(1, 1, weight=1), prize(2, 2), prize(3, weight=2), key_stars=40)
    now = pool(
        *(prize(1, 1, weight=2), prize(3, weight=2), prize(4, 5, weight=0)),
        key_stars=50,
        game_try_price_stars="25",
    )
    assert changes(was, now) == [
        Change("prize", Weight(1, 0.25), Weight(2, 0.5), Gives(1)),
        Change("prize", Weight(1, 0.25), None, Gives(2)),
        Change("prize", None, Weight(0, 0.0), Gives(5)),
        Change("paid", Weight(1, 1 / 3), None, Gives(2)),
        Change("paid", None, Weight(1, 1 / 3), Gives(5)),
        Change("game_try_price_stars", "20", "25"),
        Change("key_stars", 40, 50),
    ]
    sectors = changes(room((1, 10, 1), (2, 50, 1)), room((1, 10, 1), (2, 90, 1), cap=5))
    assert [(c.what, c.of) for c in sectors] == [
        *(("sector", 50), ("sector", 90), ("room_free_cap", None))
    ]
    assert changes(was, was) == []


async def test_the_plays_before_and_after(uow: Uow) -> None:
    """Plays of the very second of the edit are told apart by their settings; an admin's play right
    after it says when it was, and is in no number."""
    uow.add(User(id=1, first_name="а"))
    await uow.flush()
    wheel, mines = [await uow.games.game_by_kind(kind) for kind in ("wheel", "mines")]
    assert wheel is not None and mines is not None
    old = await config(uow.session, pool())
    new = await config(uow.session, pool(prize(1, 1), prize(3)))
    moment = NOW - DAY
    await played(uow.session, wheel, 1, moment - 2 * HOUR, old, 1)
    await played(uow.session, mines, 1, moment, old, 1)
    await played(uow.session, wheel, 1, moment, old)
    await played(uow.session, mines, 1, moment, new, admin=True)
    for at in (moment, moment + HOUR, NOW - HOUR):
        await played(uow.session, wheel, 1, at, new)
    (edit,) = edits(await uow.play_draws.stats.switches(SINCE), SINCE, NOW)
    assert (edit.before, edit.after, edit.first) == (old.id, new.id, moment)
    before, after = spans(edit, frozenset())
    assert (await play_report.figures(uow, wheel.id, before, edit.before)).plays == 2
    assert (await play_report.figures(uow, wheel.id, after, edit.after)).plays == 3


async def test_the_edits_of_the_room(uow: Uow) -> None:
    uow.add(User(id=1, first_name="а"))
    await uow.flush()
    old, new = [await config(uow.session, room((1, stars, 1))) for stars in (10, 20)]
    await spun(uow.session, 1, NOW - DAY, None, 10)
    await spun(uow.session, 1, NOW - DAY, old, 10)
    await spun(uow.session, 1, NOW - HOUR, new, 20)
    assert await uow.play_draws.room_stats.switches(SINCE) == [Switch(NOW - HOUR, old.id, new.id)]
