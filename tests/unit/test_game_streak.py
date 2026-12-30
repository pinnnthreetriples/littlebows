"""The daily streak: a gift every free day in a row, a round of seven (stars, stars, a try, a coupon, a try, stars, a key), once a
day, inside the play, not counted as a won prize by the hidden daily cap."""

import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import grant as grant_discount
from shop_bot.services.games import play as play_module
from shop_bot.services.games import streak
from shop_bot.services.games.history import history_json
from shop_bot.services.games.limits import Moment
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.view import play_json
from tests.sapper_on import sapper_on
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


async def _gift_on(uow: Uow, length: int) -> PlayResult:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, *range(1, length))
    return await _free_play(uow, game_id)


@pytest.mark.parametrize(
    ("day", "kind", "amount"),
    [
        (1, "stars", 10),
        (2, "stars", 15),
        (3, "try", 1),
        (4, "coupon", 25),
        (5, "try", 1),
        (6, "stars", 25),
        (7, "key", 1),
    ],
)
@pytest.mark.parametrize("round_", [0, 1])
async def test_every_day_of_a_round_gives_its_gift(
    uow: Uow, day: int, kind: str, amount: int, round_: int
) -> None:
    result = await _gift_on(uow, day + 7 * round_)
    tries = amount if kind == "try" else 0
    assert result.gift == streak.Gift(kind, amount)
    assert (result.streak, await _bonus(uow)) == (tries, tries)
    row = await uow.games.play_by_id(result.play_id)
    assert row is not None
    assert (row.streak_gift, row.streak_amount, row.streak_tries) == (kind, amount, tries)


async def test_a_missed_day_starts_the_streak_again(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 3, 4)  # the day before yesterday was missed
    assert (await _free_play(uow, game_id)).gift == streak.Gift("stars", 15)


async def test_the_key_goes_to_the_wallet(uow: Uow) -> None:
    await _gift_on(uow, 7)
    user = await uow.users.get(USER)
    assert user is not None and (user.game_keys, user.bonus_tries) == (1, 0)


async def test_the_coupon_is_a_discount_for_a_day(uow: Uow) -> None:
    result = await _gift_on(uow, 4)
    now = NOW.replace(tzinfo=None)
    [promo] = await uow.discounts.won_codes(USER, now)
    assert promo.percent == 25 and promo.max_uses == 1
    # it is not the prize of the play: the game's numbers and the play's discount do not have it
    assert await uow.discounts.won_of_play(result.play_id) is None
    assert await uow.discounts.won_totals() == {}


async def test_the_stars_can_be_taken_out_and_come_once(uow: Uow) -> None:
    first = await _gift_on(uow, 6)
    game = await uow.games.play_by_id(first.play_id)
    assert game is not None
    again = await play(uow, USER, game.game_id, "today", NOW, _rng(), tz=UTC)
    user = await uow.users.get(USER)
    assert again.replayed and again.gift == first.gift
    assert user is not None and (user.game_stars, user.game_stars_out) == (25, 25)
    [move] = await uow.wallet.history(USER, None, 5)
    assert (move.kind, move.amount, move.ref) == ("streak", 25, first.play_id)


async def test_the_gift_is_in_the_history(uow: Uow) -> None:
    await _gift_on(uow, 7)
    page = await history_json(uow, USER, (None, None, None))
    assert [(i["kind"], i["amount"]) for i in page["items"]] == [("won_key", 1)]


async def test_a_replayed_request_does_not_give_it_twice(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2)
    first = await _free_play(uow, game_id)
    again = await play(uow, USER, game_id, "today", NOW, _rng(), tz=UTC)
    assert again.replayed and (first.streak, again.streak) == (1, 1)
    assert await _bonus(uow) == 1


async def test_only_the_first_free_play_of_the_day_counts(uow: Uow) -> None:
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    await sapper_on(uow)
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    for videos, weight in EMPTY_MOSTLY:
        await uow.games.add_prize(tier.id, videos, weight)
    await uow.commit()
    await _played_before(uow, game_id, 1, 2)
    assert (await _free_play(uow, game_id, "wheel")).streak == 1
    second = await play(uow, USER, mines.id, "mines", NOW, _rng(), tz=UTC)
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
    await uow.users.add_tries(USER, 1, bonus=True, kind="admin")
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


async def test_day4_coupon_reports_existing_coupons_remaining_time(uow: Uow) -> None:
    """When the player already has an active 25% coupon with 1 hour left, Day-4 streak keeps it
    and reports its real remaining time (3600s), not a fresh 24 hours (86400s)."""
    game_id, _tier = await _setup(uow, prizes=EMPTY_MOSTLY)
    await _played_before(uow, game_id, 1, 2, 3)
    prior = GamePlay(
        user_id=USER, game_id=game_id, free=False, source="bonus", request_id="prior-c25"
    )
    uow.add(prior)
    await uow.flush()
    await grant_discount(uow, prior, 25, NOW - timedelta(hours=23), prize=False)
    await uow.commit()
    result = await _free_play(uow, game_id, "day4-existing")
    body = await play_json(uow, result, new_game=True, now=NOW)
    assert body["streak_gift"] == {"kind": "coupon", "amount": 25, "left": 3600}
