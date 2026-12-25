"""The plays of «Барабаны» are ordinary `game_plays` rows: the pool games (the wheel, «Сапёр»)
must neither count them nor change for them (repos/reels.py `pool_plays`), while what every game
shares (the day's free try, the gifts for spent stars, the general counts) must count them."""

from datetime import UTC, timedelta
from types import SimpleNamespace
from typing import Any

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin import stats_games
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games import first_paid, stoploss
from shop_bot.services.games.economy_report import report_json
from shop_bot.services.games.limits import Moment, play_odds
from shop_bot.services.games.pool import load_pool
from shop_bot.services.games.scenarios import scripted
from tests.handlers.harness import TEST_TOKEN
from tests.reels_setup import past
from tests.unit.test_games_play import NOW, USER, _rng, _setup

AT = NOW - timedelta(days=1)
SPAN = Span(NOW - timedelta(days=7), NOW)
OTHER = 92


async def _game_id(uow: Uow, kind: str) -> int:
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    return game.id


async def _play(uow: Uow, kind: str, n: str, **what: object) -> GamePlay:
    values = {
        "user_id": USER,
        "source": "bought",
        "videos_count": 0,
        "tries_count": 0,
        "discount_pct": 0,
        "created_at": AT,
    } | what
    row = GamePlay(
        game_id=await _game_id(uow, kind),
        free=values["source"] == "free",
        request_id=f"{kind}-{n}",
        **values,
    )
    uow.add(row)
    await uow.flush()
    return row


async def _reels_pile(uow: Uow) -> None:
    """Plays of «Барабаны» that would use up every cap of the pool games, were they counted."""
    for n, source in enumerate(("free", "bonus", "bought") * 5):
        await _play(
            uow, "reels", f"pile-{n}", source=source, videos_count=50, tries_count=5, capped="x"
        )
    await uow.commit()


def _move(uow: Uow, amount: int, kind: str, ref: int | None = None) -> None:
    uow.add(StarMove(user_id=USER, amount=amount, kind=kind, ref=ref, created_at=AT))


async def _limit_numbers(uow: Uow) -> tuple[object, ...]:
    limits, week = uow.game_limits, NOW - timedelta(days=7)
    return (
        await limits.player(USER, week, AT - timedelta(hours=1)),
        await limits.watched_videos(week),
        await limits.videos_by_source(week),
        await limits.capped_plays(week),
        await limits.top_winners(week, 5),
    )


async def test_the_hidden_limits_and_the_odds_do_not_see_reels_plays(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((1, 100), (0, 100)), limits=True)
    await _play(uow, "wheel", "mine", source="free", videos_count=1, day="2026-11-05")
    drawable = (await load_pool(uow, tier_id, USER)).drawable
    moment = Moment.of(NOW, UTC)
    before = await _limit_numbers(uow)
    odds = await play_odds(uow, drawable, USER, "bonus", moment)
    await _reels_pile(uow)
    assert await _limit_numbers(uow) == before
    assert await play_odds(uow, drawable, USER, "bonus", moment) == odds


async def test_reels_plays_are_no_first_bought_plays_and_not_the_pool_s_last(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((1, 100), (0, 100)))
    await uow.settings.set(first_paid.PLAYS, "3")
    mine = await _play(uow, "wheel", "mine")
    drawable = (await load_pool(uow, tier_id, USER)).drawable
    boosted = await first_paid.bought_weights(uow, USER, drawable, (100, 100))
    await _reels_pile(uow)
    assert await uow.games.bought_count(USER) == 1
    assert await first_paid.bought_weights(uow, USER, drawable, (100, 100)) == boosted
    last = await uow.games.last_play(USER)
    assert last is not None and last.id == mine.id
    own = await uow.games.last_play(USER, await _game_id(uow, "reels"))
    assert own is not None and own.id != mine.id


async def test_a_held_deck_of_the_reels_waits_like_any_other(uow: Uow) -> None:
    await _setup(uow)
    held = await _play(uow, "reels", "held", videos_count=3, held_at=AT)
    waiting = await uow.games.waiting_play(USER, AT - timedelta(minutes=1))
    assert waiting is not None and waiting.id == held.id
    assert [p.id for p in await uow.games.expired_holds(NOW)] == [held.id]


async def test_a_reels_spin_leaves_a_newbie_his_scenario_but_marks_the_account(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((0, 1), (1, 1), (2, 1), (3, 1), (5, 1)))
    for scenario in await uow.scenarios.scenarios():
        scenario.enabled = True
    await uow.games.add_prize(tier_id, 0, 1, tries_count=1)
    await uow.games.add_prize(tier_id, 0, 1, tries_count=3)
    await _play(uow, "reels", "first", source="free", day="2026-11-05")
    drawable = (await load_pool(uow, tier_id, USER)).drawable
    assert await uow.scenarios.has_played(USER)  # the guests' merge: a used account
    assert not await uow.scenarios.has_played_pool(USER)
    assert await scripted(uow, USER, "bonus", drawable, NOW, _rng()) is not None


async def _wheel_week(uow: Uow) -> None:
    """A bought try of 600 stars played on the wheel, 300 won in the room."""
    await uow.settings.set("game_try_price_stars", "600")
    row = await _play(uow, "wheel", "paid")
    _move(uow, -600, "spin", row.id)
    _move(uow, 300, "win")
    await uow.flush()


async def test_the_weekly_correction_counts_the_pool_games_alone(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((1, 10), (0, 90)))
    await uow.settings.set("stoploss_min_plays", "1")
    await _wheel_week(uow)
    drawable = (await load_pool(uow, tier_id, USER)).drawable
    factor = await stoploss.recount(uow, drawable, NOW)
    row = await _play(uow, "reels", "paid", videos_count=2)
    _move(uow, -1000, "spin", row.id)
    _move(uow, 9000, "reelwin", row.id)
    assert await stoploss.room_won(uow, SPAN) == 300
    assert (await uow.economy.plays(SPAN, paid=True)).plays == 1
    await uow.settings.set(stoploss.FACTOR, "1000")
    assert await stoploss.recount(uow, drawable, NOW) == factor
    last = (await uow.economy.corrections(1))[0]
    assert (last.plays, last.spent, last.paid_out) == (1, 600, 300)


async def test_room_wins_are_shared_out_by_where_the_keys_came_from(uow: Uow) -> None:
    await _setup(uow)
    _move(uow, 300, "win")
    assert await stoploss.room_won(uow, SPAN) == 300  # no key sold in the span
    await _play(uow, "wheel", "sold", deck_sold=1)
    assert await stoploss.room_won(uow, SPAN) == 300
    await _play(uow, "reels", "sold", deck_sold=2)
    assert await stoploss.room_won(uow, SPAN) == 100


async def test_the_money_report_keeps_reels_apart_but_counts_its_stars(uow: Uow) -> None:
    await _setup(uow)
    await _wheel_week(uow)
    before = await report_json(uow, 7, NOW, frozenset())
    assert before["reels"] == {
        "plays": 0,
        "paid_plays": 0,
        "players": 0,
        "spent": 0,
        "won": 0,
        "return": None,
    }
    paid = await _play(uow, "reels", "paid", videos_count=1)
    await _play(uow, "reels", "free", source="free", day="2026-11-05")
    _move(uow, 150, "reelwin", paid.id)
    # a try of a pack with a discount: the return goes by the price of a single one
    await past(uow, "stars", 150, cost=480, at=AT, user_id=USER)
    after = await report_json(uow, 7, NOW, frozenset())
    assert (after["paid"], after["free"]) == (before["paid"], before["free"])
    assert after["reels"] == {
        "plays": 1,  # the spins: «paid» and «free» above are plays with none
        "paid_plays": 1,
        "players": 1,
        "spent": 600,
        "won": 150,
        "return": 0.25,
    }
    money = after["money"]
    assert (money["spent"], money["won"], money["return"]) == (1200, 450, 0.375)


async def test_what_the_games_share_counts_reels_plays(uow: Uow) -> None:
    await _setup(uow)
    uow.add(User(id=OTHER))
    free = await _play(uow, "reels", "free", source="free", day="2026-11-05")
    paid = await _play(uow, "reels", "paid")
    _move(uow, -40, "spin", paid.id)
    _move(uow, 70, "reelwin", paid.id)
    await uow.flush()
    assert await uow.games.has_free_play(USER, "2026-11-05")
    assert await uow.game_streak.free_days(USER) == [free.day]
    assert await uow.gifts.spent(USER) == 40
    played = await uow.antifraud.activity(USER)
    assert (played.star_spend_stars, played.paid_spins, played.free_spins) == (40, 1, 1)
    assert await uow.stats.plays(SPAN) == (1, 1)
    assert await uow.wallet.won_total(USER) == 70


async def test_the_statistics_list_offers_reels_once_it_has_plays(uow: Uow) -> None:
    await _setup(uow)
    ctx: Any = SimpleNamespace(uow=uow, config=Settings(bot_token=TEST_TOKEN))
    reels = await _game_id(uow, "reels")
    assert reels not in await stats_games._titles(ctx)
    await _play(uow, "reels", "one")
    assert (await stats_games._titles(ctx))[reels] == "Барабаны"
