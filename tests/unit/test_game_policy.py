"""The hidden limits of the free game as a pure function: which weight each prize is drawn with.
What a limit takes goes to the empty prize (the first one of POOL), so the others keep their chance."""

from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games.limits import Moment
from shop_bot.services.games.policy import (
    BONUS_DAY,
    BUDGET,
    VIDEO_WEEK,
    Caps,
    Standing,
    allowance,
    odds,
)
from shop_bot.services.games.roll import pick_prize
from tests.unit.test_games_roll import seeded

DEFAULTS = Caps(week_videos=1, day_tries=3, week_budget=20)


def _prize(n: int, videos: int = 0, tries: int = 0, weight: int = 10, paid: int | None = None):
    return GamePrize(
        id=n,
        tier_id=1,
        videos_count=videos,
        tries_count=tries,
        weight=weight,
        paid_weight=weight if paid is None else paid,
    )


# empty 50, 1 video 20, 3 videos 5, a try 10, 3 tries 5
POOL = [
    _prize(1, weight=50, paid=30),
    _prize(2, videos=1, weight=20, paid=40),
    _prize(3, videos=3, weight=5, paid=10),
    _prize(4, tries=1, weight=10, paid=0),
    _prize(5, tries=3, weight=5, paid=5),
]


def test_a_fresh_player_draws_by_the_weights_but_never_over_a_cap() -> None:
    got = odds(POOL, Standing("free"), DEFAULTS)
    assert got.weights == (55, 20, 0, 10, 5)  # 3 videos would take him over 1 a week
    assert got.capped == (VIDEO_WEEK,)


def test_no_limits_draws_by_the_weights() -> None:
    for source in ("free", "bonus"):
        got = odds(POOL, Standing(source, 99, 99, 999), Caps())
        assert got == odds(POOL, Standing(source), Caps())
        assert got.weights == (50, 20, 5, 10, 5)
        assert got.capped == ()


def test_the_week_video_cap_takes_every_video_prize_out() -> None:
    got = odds(POOL, Standing("bonus", videos_week=1), DEFAULTS)
    assert got.weights == (75, 0, 0, 10, 5)
    assert got.capped == (VIDEO_WEEK,)
    looser = odds(POOL, Standing("free", videos_week=1), Caps(week_videos=4))
    assert looser.weights == (50, 20, 5, 10, 5)  # 1 + 3 is still within 4


def test_the_day_try_cap_takes_the_try_prizes_out() -> None:
    caps = Caps(day_tries=3)
    assert odds(POOL, Standing("free", tries_today=0), caps).weights == (50, 20, 5, 10, 5)
    some = odds(POOL, Standing("free", tries_today=1), caps)
    assert some.weights == (55, 20, 5, 10, 0)  # 1 + 3 would be over 3
    assert some.capped == (BONUS_DAY,)
    full = odds(POOL, Standing("bonus", tries_today=3), caps)
    assert full.weights == (65, 20, 5, 0, 0)


def test_the_budget_stops_videos_for_everyone() -> None:
    caps = Caps(week_budget=20)
    got = odds(POOL, Standing("free", budget_used=20), caps)  # a Sunday: the whole budget
    assert got.weights == (75, 0, 0, 10, 5)
    assert got.capped == (BUDGET,)
    near = odds(POOL, Standing("free", budget_used=18), caps)
    assert near.weights == (55, 20, 0, 10, 5)


def test_every_limit_that_fired_is_listed_once() -> None:
    got = odds(POOL, Standing("free", 1, 3, 20), DEFAULTS)
    assert got.weights == (90, 0, 0, 0, 0)
    assert set(got.capped) == {VIDEO_WEEK, BUDGET, BONUS_DAY}
    assert len(got.capped) == 3


def test_a_bought_try_has_no_limits_and_draws_by_its_own_weights() -> None:
    got = odds(POOL, Standing("bought", 100, 100, 1000), DEFAULTS)
    assert got.weights == (30, 40, 10, 0, 5)
    assert got.capped == ()


def test_a_prize_already_out_is_not_counted_as_capped() -> None:
    pool = [_prize(1, weight=5), _prize(2, videos=2, weight=0)]
    assert odds(pool, Standing("free"), DEFAULTS).capped == ()


def test_when_every_weight_is_zero_the_draw_falls_back_to_the_empty_prize() -> None:
    pool = [_prize(1, videos=1, weight=5), _prize(2, weight=0), _prize(3, videos=2, weight=5)]
    weights = odds(pool, Standing("free", videos_week=1), DEFAULTS).weights
    assert weights == (0, 10, 0)
    assert {pick_prize(pool, seeded(n), weights).id for n in range(20)} == {2}


def test_the_bounds_of_a_moment_are_in_shop_time() -> None:
    moscow = ZoneInfo("Europe/Moscow")  # UTC+3
    m = Moment.of(datetime(2026, 11, 13, 1, 30), moscow)  # a Friday, 01:30 in Moscow
    assert m.utc == datetime(2026, 11, 12, 22, 30)
    assert m.day_start == datetime(2026, 11, 12, 21, 0)
    assert m.week_start == datetime(2026, 11, 8, 21, 0)  # Monday the 9th, 00:00 in Moscow
    assert m.week_ago == datetime(2026, 11, 5, 22, 30)
    assert m.week_day == 4


def test_a_week_day_moment_turns_at_midnight_shop_time() -> None:
    moscow = ZoneInfo("Europe/Moscow")
    sunday = Moment.of(datetime(2026, 11, 15, 23, 59), moscow)
    monday = Moment.of(datetime(2026, 11, 16, 0, 1), moscow)  # still Sunday 21:01 in UTC
    assert (sunday.week_day, monday.week_day) == (6, 0)
    assert sunday.week_start == datetime(2026, 11, 8, 21, 0)
    assert monday.week_start == datetime(2026, 11, 15, 21, 0)


def test_the_budget_opens_day_by_day_and_sunday_has_all_of_it() -> None:
    assert [allowance(20, d) for d in range(7)] == [3, 6, 9, 12, 15, 18, 20]
    assert [allowance(7, d) for d in range(7)] == [1, 2, 3, 4, 5, 6, 7]
    assert [allowance(1, d) for d in range(7)] == [1] * 7
    assert allowance(0, 3) == 0  # no budget stays no limit


def test_the_budget_of_today_blocks_videos_over_it() -> None:
    caps = Caps(week_budget=20)
    monday = odds(POOL, Standing("free", budget_used=2, week_day=0), caps)
    assert monday.weights == (55, 20, 0, 10, 5)  # 2 + 3 is over 3 on Monday, 2 + 1 is not
    assert monday.capped == (BUDGET,)
    done = odds(POOL, Standing("free", budget_used=3, week_day=0), caps)
    assert done.weights == (75, 0, 0, 10, 5)


def test_what_a_day_did_not_use_carries_over() -> None:
    caps = Caps(week_budget=7)
    quiet_week = Standing("free", budget_used=0, week_day=4)  # nobody won Monday … Friday
    assert odds(POOL, quiet_week, caps).weights == (50, 20, 5, 10, 5)  # 5 open: 3 fits
    used = Standing("free", budget_used=4, week_day=4)
    assert odds(POOL, used, caps).weights == (55, 20, 0, 10, 5)  # 1 left


def _chance(weights: tuple[int, ...], index: int) -> float:
    return weights[index] / sum(weights)


def test_a_capped_player_wins_tries_exactly_as_often_as_anybody() -> None:
    fresh = odds(POOL, Standing("free"), Caps())
    for standing, caps in (
        (Standing("bonus", videos_week=1), DEFAULTS),  # no videos
        (Standing("free", budget_used=20), DEFAULTS),  # the budget is gone
        (Standing("free", tries_today=1), Caps(day_tries=3)),  # the 3 tries are out
    ):
        capped = odds(POOL, standing, caps)
        assert capped.capped
        assert sum(capped.weights) == sum(fresh.weights)
        for index, prize in enumerate(POOL):
            if capped.weights[index] and (prize.videos_count or prize.tries_count):
                assert _chance(capped.weights, index) == _chance(fresh.weights, index)


def test_without_an_empty_prize_the_rest_share_what_a_limit_took() -> None:
    pool = [_prize(1, videos=1, weight=20), _prize(2, tries=1, weight=10)]
    assert odds(pool, Standing("free", videos_week=1), DEFAULTS).weights == (0, 10)


def test_a_bought_try_never_hits_a_prize_shown_at_zero() -> None:
    pool = [_prize(1, weight=10), _prize(2, videos=5, weight=0, paid=50)]
    assert odds(pool, Standing("bought"), DEFAULTS).weights == (10, 0)
