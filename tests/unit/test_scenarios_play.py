"""The newbies' scenarios in play: who gets one, the steps across the games, the tries they need,
the bought tries that wait, and the hidden limits that do not touch them. The games and the
hidden limits are the seeded defaults (a weekly cap of 1 video, 3 won tries a day)."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.limits import Moment, play_odds
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.spend import NoTries
from tests.limits_off import set_enabled
from tests.sapper_on import sapper_on
from tests.unit.test_games_roll import seeded
from tests.video_stock import stock

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def setup(uow: Uow, only: tuple[str, ...] = ("Сценарий А",), tries: int = 0) -> None:
    """The seeded wheel and mines on, 10 videos in the archive, a new player with `tries` bought
    tries; of the scenarios only `only` are on."""
    uow.add(User(id=USER, game_tries=tries))
    await stock(uow, LINKS)
    for kind in ("wheel", "mines"):
        game = await uow.games.game_by_kind(kind)
        assert game is not None
        game.enabled = True
    await sapper_on(uow)
    for scenario in await uow.scenarios.scenarios():
        await set_enabled(uow, scenario.id, scenario.title in only)
    await uow.commit()


async def game_id(uow: Uow, kind: str) -> int:
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    return game.id


async def spin(uow: Uow, kind: str, request: str, seed: int = 1) -> PlayResult:
    return await play(uow, USER, await game_id(uow, kind), request, NOW, seeded(seed), tz=UTC)


def outcome(result: PlayResult) -> str:
    if result.videos:
        return "video"
    return {0: "empty", 1: "try1", 3: "try3"}[result.tries]


async def run_steps(uow: Uow) -> tuple[int, bool]:
    run = await uow.scenarios.run_of(USER)
    assert run is not None
    return run.step, run.finished_at is not None


async def test_scenario_a_plays_exactly_its_steps_with_the_tries_it_gives(uow: Uow) -> None:
    await setup(uow)
    got = [outcome(await spin(uow, "wheel", f"r{n}", seed=n)) for n in range(5)]
    assert got == ["try1", "try3", "empty", "empty", "video"]
    assert await run_steps(uow) == (5, True)
    with pytest.raises(NoTries):  # 1 free + the won +1 and +3: exactly five plays
        await spin(uow, "wheel", "r5")


async def test_scenario_b_plays_exactly_its_steps(uow: Uow) -> None:
    await setup(uow, only=("Сценарий Б",))
    got = [outcome(await spin(uow, "wheel", f"r{n}", seed=n)) for n in range(4)]
    assert got == ["try3", "empty", "empty", "video"]
    assert await run_steps(uow) == (4, True)
    with pytest.raises(NoTries):
        await spin(uow, "wheel", "r4")


async def test_the_steps_go_on_across_the_games(uow: Uow) -> None:
    await setup(uow)
    kinds = ["wheel", "mines", "mines", "wheel", "mines"]  # free, then the won ones
    got = [outcome(await spin(uow, kind, f"r{n}")) for n, kind in enumerate(kinds)]
    assert got == ["try1", "try3", "empty", "empty", "video"]
    plays = list(await uow.session.scalars(select(GamePlay).order_by(GamePlay.id)))
    assert [p.source for p in plays] == ["free", "bonus", "bonus", "bonus", "bonus"]
    assert len({p.scenario_run_id for p in plays}) == 1 and plays[0].scenario_run_id


async def test_the_scenario_is_chosen_once_and_kept(uow: Uow) -> None:
    await setup(uow, only=("Сценарий А", "Сценарий Б"))
    first = outcome(await spin(uow, "wheel", "r0", seed=3))
    run = await uow.scenarios.run_of(USER)
    assert run is not None
    for scenario in await uow.scenarios.scenarios():  # the other one alone stays on
        await set_enabled(uow, scenario.id, scenario.id != run.scenario_id)
    await set_enabled(uow, run.scenario_id, True)
    await uow.commit()
    await spin(uow, "wheel", "r1")
    again = await uow.scenarios.run_of(USER)
    assert again is not None and (again.id, again.scenario_id) == (run.id, run.scenario_id)
    assert first in ("try1", "try3")


async def test_a_player_who_played_before_gets_no_scenario(uow: Uow) -> None:
    await setup(uow)
    uow.add(
        GamePlay(user_id=USER, game_id=await game_id(uow, "wheel"), free=True, request_id="old")
    )
    await uow.commit()
    await spin(uow, "wheel", "r0")
    assert await uow.scenarios.run_of(USER) is None


async def test_a_bought_try_does_not_move_the_scenario(uow: Uow) -> None:
    await setup(uow, tries=5)
    await spin(uow, "wheel", "r0")  # free: +1 try
    await spin(uow, "wheel", "r1")  # the won try: +3 tries
    user = await uow.users.get(USER)
    assert user is not None
    user.bonus_tries = 0  # leave only bought tries
    await uow.commit()
    bought = await spin(uow, "wheel", "r2")
    play_row = await uow.games.play_by_request("r2")
    assert play_row is not None and play_row.source == "bought"
    assert play_row.scenario_run_id is None and bought.play_id == play_row.id
    assert await run_steps(uow) == (2, False)


async def test_a_repeated_request_does_not_move_the_scenario_twice(uow: Uow) -> None:
    await setup(uow)
    first = await spin(uow, "wheel", "r0")
    again = await spin(uow, "wheel", "r0")
    assert again.replayed and again.play_id == first.play_id
    assert await run_steps(uow) == (1, False)


async def test_with_every_scenario_off_the_play_is_ordinary(uow: Uow) -> None:
    await setup(uow, only=())
    await spin(uow, "wheel", "r0")
    assert await uow.scenarios.run_of(USER) is None
    row = await uow.games.play_by_request("r0")
    assert row is not None and row.scenario_run_id is None


async def test_a_game_without_the_steps_prize_plays_ordinarily(uow: Uow) -> None:
    await setup(uow)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    tier = await uow.games.main_tier()
    for prize in await uow.games.prizes(tier.id):
        if prize.tries_count:
            await uow.games.delete_prize(prize.id)
    await uow.commit()
    await spin(uow, "mines", "r0")  # no +1 here: no scenario starts
    assert await uow.scenarios.run_of(USER) is None


async def test_the_hidden_limits_neither_stop_the_scenario_nor_count_it(uow: Uow) -> None:
    await setup(uow)
    await uow.settings.set("game_week_video_budget", "1")
    other = USER + 1
    uow.add(User(id=other))
    uow.add(
        GamePlay(
            user_id=other,
            game_id=await game_id(uow, "wheel"),
            free=True,
            request_id="spent",
            videos_count=5,
            created_at=NOW - timedelta(hours=1),
        )
    )
    await uow.commit()  # the week's budget is gone: an ordinary play wins no video
    got = [outcome(await spin(uow, "wheel", f"r{n}", seed=n)) for n in range(5)]
    assert got == ["try1", "try3", "empty", "empty", "video"]  # 4 won tries today, over the cap
    plays = list(await uow.session.scalars(select(GamePlay).where(GamePlay.user_id == USER)))
    assert all(p.capped == "" for p in plays)
    moment = Moment.of(NOW, UTC)
    assert await uow.game_limits.player(USER, moment.week_ago, moment.day_start) == (0, 0)


async def test_a_newbies_gift_leaves_the_weeks_budget_to_the_other_players(uow: Uow) -> None:
    await setup(uow)
    await uow.settings.set("game_week_video_budget", "1")
    for n in range(5):
        await spin(uow, "wheel", f"r{n}", seed=n)  # the scenario ends with the gift video
    moment = Moment.of(NOW, UTC)
    assert (await uow.game_limits.videos_by_source(moment.week_start))["bonus"] == 1
    assert await uow.game_limits.watched_videos(moment.week_start) == 0  # the budget is whole
    other = USER + 1
    uow.add(User(id=other))
    await uow.commit()
    tier = await uow.games.main_tier()
    prizes = await uow.games.prizes(tier.id)
    odds = await play_odds(uow, prizes, other, "free", moment)
    one_video = [w for p, w in zip(prizes, odds.weights, strict=True) if p.videos_count == 1]
    assert one_video and all(one_video)  # another player can still win the week's one video


async def test_after_the_video_the_player_plays_by_the_usual_rules(uow: Uow) -> None:
    await setup(uow, only=("Сценарий Б",))
    for n in range(4):
        await spin(uow, "wheel", f"r{n}", seed=n)
    user = await uow.users.get(USER)
    assert user is not None
    user.bonus_tries = 1
    await uow.commit()
    await spin(uow, "wheel", "after")
    row = await uow.games.play_by_request("after")
    assert row is not None and row.scenario_run_id is None and row.source == "bonus"


async def test_a_prize_shown_at_zero_percent_is_never_forced(uow: Uow) -> None:
    await setup(uow)
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    for prize in await uow.games.prizes((await uow.games.main_tier()).id):
        if prize.tries_count == 1:
            prize.weight = prize.paid_weight = 0
    await uow.commit()
    await spin(uow, "wheel", "r0")
    assert await uow.scenarios.run_of(USER) is None
