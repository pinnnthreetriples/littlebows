"""A simulated week of the free game with the default limits (policy.py on the default pools plus
a prize of a try): nobody gets more than one video from free and won tries, the tries won a day
stay within the cap, and all the players together stay within the budget open each day."""

from collections import defaultdict

from shop_bot.db.models.games import GamePrize
from shop_bot.services import seed_data
from shop_bot.services.games.policy import Caps, Standing, allowance, odds
from shop_bot.services.games.roll import pick_prize
from tests.unit.test_games_roll import seeded

DEFAULTS = Caps(week_videos=1, day_tries=3, week_budget=20)
PLAYERS, DAYS = 300, 7


def _pools() -> list[list[GamePrize]]:
    """The one default pool, once per game: every game's free try draws from it."""
    rows = seed_data.PRIZES
    prizes = [
        GamePrize(id=n, videos_count=v, tries_count=0, weight=w, paid_weight=w)
        for n, (v, w) in enumerate(rows)
    ]
    prizes.append(GamePrize(id=len(rows), videos_count=0, tries_count=1, weight=15))
    return [prizes] * len(seed_data.GAMES)


def test_a_week_of_free_play_gives_at_most_one_video_a_player() -> None:
    rng, pools = seeded(2026), _pools()
    videos: dict[int, int] = defaultdict(int)
    budget = 0
    for day in range(DAYS):
        tries_today: dict[int, int] = defaultdict(int)
        for player in range(PLAYERS):
            queue = [("free", pool) for pool in pools]  # each game's free try of the day
            while queue:
                source, pool = queue.pop()
                standing = Standing(source, videos[player], tries_today[player], budget, day)
                prize = pick_prize(pool, rng, odds(pool, standing, DEFAULTS).weights)
                videos[player] += prize.videos_count
                budget += prize.videos_count
                tries_today[player] += prize.tries_count
                queue += [("bonus", pool)] * prize.tries_count
            assert tries_today[player] <= DEFAULTS.day_tries
        assert budget == allowance(DEFAULTS.week_budget, day)  # every day gets its share
    assert max(videos.values()) == 1
    assert budget == sum(videos.values()) == DEFAULTS.week_budget  # the budget ran out
