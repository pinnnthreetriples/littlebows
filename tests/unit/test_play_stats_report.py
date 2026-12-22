"""The owner's report on a game (services/games/report.py): the fact next to the plan."""

from datetime import timedelta

import pytest
from sqlalchemy import select

from shop_bot.db.models.play_stats import GameEvent, GameRefusal
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.report import Report, Tries, report
from shop_bot.services.lifetime import utc_now
from tests.play_stats_setup import add_play, pool

NOW = utc_now()
ANNA, BORIS, OWNER = 1, 2, 9


async def _game(uow: Uow, kind: str = "wheel") -> int:
    for user in (ANNA, BORIS, OWNER):
        uow.add(User(id=user, first_name=str(user)))
    await uow.flush()
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    return game.id


async def _report(uow: Uow, game_id: int, kind: str = "wheel", days: int = 7) -> Report:
    return await report(uow, game_id, kind, days, NOW)


async def test_the_money_and_the_prizes_stand_next_to_their_plan(uow: Uow) -> None:
    game = await _game(uow)
    config = await uow.play_stats.config("pool", "a", pool(rtp=0.5, key=100))
    for hour, won in enumerate((True, False, False, False), start=1):
        at = NOW - timedelta(hours=hour)
        await add_play(uow, game, ANNA, at, config, won=won, cost=50)
    await add_play(uow, game, BORIS, NOW - timedelta(hours=5), config, source="free", won=True)
    await add_play(uow, game, OWNER, NOW - timedelta(hours=6), config, won=True, admin=True)
    await add_play(uow, game, ANNA, NOW - timedelta(days=8), config, won=True, cost=50)
    found = await _report(uow, game)
    assert (found.plays, found.players) == (5, 2)  # neither the owner's play nor an old one
    assert found.tries == {"bought": Tries(4, 1, 1, 0), "free": Tries(1, 1, 1, 0)}
    assert (found.money.cost, found.money.worth, found.money.rate) == (200, 100, 0.5)
    assert found.money.plan == pytest.approx(0.5)
    drawn = {d.prize[0]: (d.count, d.expected) for d in found.prizes}
    assert drawn == {1: (2, 1.25), 0: (3, 3.75)}  # a video: one draw in four


async def test_numbers_put_back_later_are_a_stretch_of_their_own(uow: Uow) -> None:
    game = await _game(uow)
    old = await uow.play_stats.config("pool", "old", pool(key=100))
    new = await uow.play_stats.config("pool", "new", pool(key=200))
    days = [(6, old, True), (5, old, False), (3, new, True), (1, old, False)]
    for ago, config, won in days:
        await add_play(uow, game, ANNA, NOW - timedelta(days=ago), config, won=won, cost=100)
    edits = (await _report(uow, game)).edits
    assert [(e.since, e.plays, e.money.rate) for e in edits] == [
        (NOW - timedelta(days=1), 1, 0),
        (NOW - timedelta(days=3), 1, 2.0),
        (NOW - timedelta(days=6), 2, 0.5),
    ]


async def test_a_long_run_and_who_left_on_it_and_who_came_back(uow: Uow) -> None:
    game = await _game(uow)
    config = await uow.play_stats.config("pool", "a", pool())
    for n in range(6):  # six empty ones in a row, and no play since
        await add_play(uow, game, ANNA, NOW - timedelta(days=9, minutes=-n), config)
    for n, won in enumerate((False,) * 5 + (True,)):  # five, then a win
        await add_play(uow, game, BORIS, NOW - timedelta(days=9, minutes=-n), config, won=won)
    await add_play(uow, game, BORIS, NOW - timedelta(days=7, hours=12), config)
    found = await _report(uow, game, days=30)
    assert found.dry == (6, 2, 1)
    assert (found.next_day.players, found.next_day.came) == (2, 1)
    assert (found.week.players, found.week.came) == (2, 1)


async def test_the_videos_bought_with_other_chests_are_not_won_ones(uow: Uow) -> None:
    game = await _game(uow)
    config = await uow.play_stats.config("pool", "a", pool())
    each = [
        {"kept": 3, "sold": 0, "late": False},  # one won, two more bought
        {"kept": 0, "sold": 1, "late": False},
        {"kept": 1, "sold": 0, "late": True},
    ]
    for hour, choice in enumerate(each, start=1):
        await add_play(uow, game, ANNA, NOW - timedelta(hours=hour), config, won=True, **choice)
    videos = (await _report(uow, game)).videos
    assert (videos.kept, videos.sold, videos.late) == (1, 1, 1)


async def test_the_pages_events_and_the_refusals_of_this_game_only(uow: Uow) -> None:
    game = await _game(uow)
    told = [
        ("scene_view", {"scene": "wheel", "from": "home"}),
        ("scene_view", {"scene": "room", "from": "home"}),
        ("game_start", {"game": "wheel", "paid": True}),
        ("game_start", {"game": "wheel", "paid": True}),  # the page closed: no end came
        ("game_start", {"game": "sapper", "paid": True}),
        ("game_finish", {"game": "wheel", "ms": 4000, "prize": "empty"}),
        ("short_open", {"what": "stars", "need": 5, "scene": "wheel"}),
        ("short_open", {"what": "keys", "need": 1, "scene": "room"}),
    ]
    at = NOW - timedelta(hours=1)
    for name, props in told:
        uow.add(GameEvent(user_id=ANNA, name=name, props=props, created_at=at))
    for kind, reason in (("wheel", "no_stars"), ("room", "no_keys")):
        uow.add(GameRefusal(user_id=ANNA, game=kind, reason=reason, created_at=at))
    await uow.flush()
    found = await _report(uow, game)
    v = found.visits
    assert (v.visits, v.finished, v.left, v.average_ms, v.short) == (1, 1, 1, 4000, {"stars": 1})
    assert found.refusals == {"no_stars": 1}


async def test_the_hats_of_sapper(uow: Uow) -> None:
    game = await _game(uow, "mines")
    config = await uow.play_stats.config("pool", "a", pool())
    result = {"reveal": [0, 0, 1]}
    for hour, hats in enumerate(("481", "40", None), start=1):
        at = NOW - timedelta(hours=hour)
        await add_play(uow, game, ANNA, at, config, hats=hats, result=result)
    hats = (await _report(uow, game, "mines")).hats
    assert hats is not None
    assert (hats.games, hats.opened, hats.unfinished, hats.first) == (2, 5, 1, {"4": 2})


async def test_old_events_and_refusals_are_forgotten(uow: Uow) -> None:
    await _game(uow)
    for days in (1, 366):
        at = NOW - timedelta(days=days)
        uow.add(GameEvent(user_id=ANNA, name="scene_view", props={}, created_at=at))
        uow.add(GameRefusal(user_id=ANNA, game="wheel", reason="refused", created_at=at))
    await uow.flush()
    await uow.play_stats.forget_events(NOW)
    for model in (GameEvent, GameRefusal):
        assert len((await uow.session.scalars(select(model))).all()) == 1
