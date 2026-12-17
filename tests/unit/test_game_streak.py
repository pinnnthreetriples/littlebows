"""The daily streak: a bonus try on the 3rd and the 7th free day in a row (then every 7 days),
once a day, inside the play, not counted as a won prize by the hidden daily cap."""

import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games import streak
from shop_bot.services.games.limits import Moment
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.view import play_json
from tests.unit.test_games_play import NOW, USER, _rng, _setup

TODAY = date(2026, 11, 6)  # NOW's shop day
EMPTY_MOSTLY = ((0, 1000), (1, 1))


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _played_before(uow: Uow, game_id: int, *days_ago: int, user_id: int = USER) -> None:
    """Free plays `days_ago` days before NOW's day."""
    for n in days_ago:
        day = (TODAY - timedelta(days=n)).isoformat()
        uow.add(
            GamePlay(
                user_id=user_id, game_id=game_id, free=True, day=day, request_id=f"p{user_id}-{n}"
            )
        )
    await uow.commit()


async def _bonus(uow: Uow) -> int:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user.bonus_tries


async def _free_play(uow: Uow, game_id: int, request_id: str = "today") -> PlayResult:
    result = await play(uow, USER, game_id, request_id, NOW, _rng(), tz=UTC)
    assert result.free
    return result


@pytest.mark.parametrize("length", range(1, 23))
def test_the_rewarded_days(length: int) -> None:
    assert streak.rewarded(length) is (length in (3, 7, 10, 14, 17, 21))


@pytest.mark.parametrize(("before", "bonus"), [((), 0), ((1,), 0), ((1, 2), 1)])
async def test_days_one_and_two_give_nothing_the_third_a_try(
    uow: Uow, before: tuple[int, ...], bonus: int
) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, *before)
    result = await _free_play(uow, game_id)
    assert result.streak == bonus
    assert await _bonus(uow) == bonus
    row = await uow.games.play_by_id(result.play_id)
    assert row is not None and row.streak_tries == bonus


async def test_a_missed_day_starts_the_streak_again(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 3, 4)  # the day before yesterday was missed
    assert (await _free_play(uow, game_id)).streak == 0


@pytest.mark.parametrize(("length", "bonus"), [(4, 0), (6, 0), (7, 1), (8, 0), (10, 1)])
async def test_the_seventh_day_gives_a_try_again(uow: Uow, length: int, bonus: int) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, *range(1, length))
    assert (await _free_play(uow, game_id)).streak == bonus


async def test_a_replayed_request_does_not_give_it_twice(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2)
    first = await _free_play(uow, game_id)
    again = await play(uow, USER, game_id, "today", NOW, _rng(), tz=UTC)
    assert again.replayed and (first.streak, again.streak) == (1, 1)
    assert await _bonus(uow) == 1


async def test_only_the_first_free_play_of_the_day_counts(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    dice = await uow.games.game_by_kind("dice")
    assert dice is not None
    dice.enabled = True
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    for videos, weight in EMPTY_MOSTLY:
        await uow.games.add_prize(tier.id, videos, weight)
    await uow.commit()
    await _played_before(uow, game_id, 1, 2)
    assert (await _free_play(uow, game_id, "wheel")).streak == 1
    second = await play(uow, USER, dice.id, "dice", NOW, _rng(), tz=UTC)
    assert (second.free, second.streak) == (False, 0)  # it spends the try the streak gave
    assert await _bonus(uow) == 0


async def test_the_owner_can_switch_it_off(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await uow.settings.set(streak.ENABLED, "0")
    await _played_before(uow, game_id, 1, 2)
    assert (await _free_play(uow, game_id)).streak == 0
    assert await _bonus(uow) == 0


async def test_the_daily_cap_of_won_tries_does_not_count_it(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2)
    result = await _free_play(uow, game_id)
    assert result.streak == 1 and result.tries == 0
    moment = Moment.of(NOW, UTC)
    _videos, won = await uow.game_limits.player(USER, moment.week_ago, moment.day_start)
    assert won == 0  # the streak's try is not a prize


async def test_the_play_json_tells_the_streak(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2)
    body = await play_json(uow, await _free_play(uow, game_id))
    assert (body["streak_bonus"], body["streak_days"]) == (1, 3)
    assert body["tries"] == 1
    await uow.users.add_tries(USER, 1, bonus=True)
    await uow.commit()
    other = await play(uow, USER, game_id, "bonus", NOW, _rng(), tz=UTC)
    body = await play_json(uow, other)
    assert (body["streak_bonus"], body["streak_days"]) == (0, 0)


async def test_the_owner_sees_active_streaks_and_the_tries_given(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2)
    await _free_play(uow, game_id)  # USER: 3 days, ending today, +1
    for user_id, days in ((7, (1, 2, 3)), (8, (1, 2)), (9, (2, 3, 4))):
        uow.add(User(id=user_id))
        await uow.flush()
        await _played_before(uow, game_id, *days, user_id=user_id)
    s = await streak.stats(uow, TODAY.isoformat(), datetime(2026, 11, 1))
    # USER and 7 (3 days up to yesterday); 8 has 2 days; 9 broke it yesterday.
    assert (s.active, s.tries) == (2, 1)
