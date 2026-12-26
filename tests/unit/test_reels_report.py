"""What a spin writes down for the statistics, and the owner's report made of it."""

import asyncio
from datetime import UTC, timedelta

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import ReelConfig, ReelSpin
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import User
from shop_bot.repos.reel_stats import Gears, Videos
from shop_bot.repos.uow import Uow
from shop_bot.services.games.plan import PerSpin, Returned
from shop_bot.services.games.reels import fund
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.report import Drawn, Report, Tries, report
from tests.reels_setup import NOW, USER, count, past, prize, run, setup

HOUR, DAY = timedelta(hours=1), timedelta(days=1)
TRY_PRICE = 25


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _report(uow: Uow, days: int = 7) -> Report:
    return await report(uow, days, NOW.replace(tzinfo=UTC), UTC)


async def _made(uow: Uow, request_id: str, **kwargs: object) -> ReelSpin:
    made = await uow.reels.spins.of_play((await run(uow, request_id, **kwargs)).play_id)
    assert made is not None
    return made


async def test_spins_share_a_row_of_settings_until_anything_changes(uow: Uow) -> None:
    await setup(uow, prize("stars", 7), game_tries=9)
    first, second = await _made(uow, "a"), await _made(uow, "b")
    assert first.config_id == second.config_id and first.admin is True
    kept = await uow.session.get(ReelConfig, first.config_id)
    assert kept is not None and kept.price == TRY_PRICE
    assert [(row["kind"], row["amount"], row["weight"]) for row in kept.prizes] == [("stars", 7, 1)]
    won = (await uow.reels.prizes.all())[0]
    won.weight = 2
    await uow.commit()
    third = await _made(uow, "c")
    await uow.settings.set("game_try_price_stars", "30")
    await uow.commit()
    fourth = await _made(uow, "d")
    won.weight = 1
    await uow.settings.set("game_try_price_stars", str(TRY_PRICE))
    await uow.commit()
    fifth = await _made(uow, "e")
    assert len({first.config_id, third.config_id, fourth.config_id}) == 3
    assert fifth.config_id == first.config_id
    assert await count(uow, ReelConfig) == 3


async def test_a_spin_writes_down_what_it_could_not_draw_and_why(uow: Uow) -> None:
    small, big = prize("stars", 1), prize("stars", 900)
    videos, never = prize("videos", 50), prize("stars", 800, weight=0)
    capped = prize("tries", 4)
    await setup(uow, small, big, videos, never, capped, game_tries=1)
    await uow.settings.set(fund.BIG_STARS, "500")
    await uow.settings.set("reels_day_tries_cap", "3")
    await past(uow, "empty", cost=1000)
    free, bought = await _made(uow, "a"), await _made(uow, "b")
    assert free.shut == {str(big.id): "fund", str(videos.id): "archive", str(capped.id): "cap"}
    assert bought.shut == {str(big.id): "fund", str(videos.id): "archive", str(never.id): "fund"}


async def test_the_report_of_a_week(uow: Uow) -> None:
    await setup(uow, prize("stars", 10), prize("empty", 0, 3, 1))
    await uow.wallet.set_sectors([(100, 1)])  # a key wins 100 stars
    at = NOW - HOUR
    for _ in range(2):
        await past(uow, "stars", 10, cost=TRY_PRICE, at=at)
    await past(uow, "videos", 2, cost=0, at=at, deck={"deck_kept": 1, "deck_sold": 0}, burned=1)
    await past(uow, "videos", 2, source="bonus", at=at, deck={"deck_kept": 2}, late=True)
    await past(uow, "empty", source="free", at=at, shut={"1": "cap", "2": "cap", "3": "fund"})
    await past(uow, "stars", 500, cost=99, at=at, admin=True)  # a check of the owner's
    await past(uow, "stars", 500, cost=99, at=NOW - 8 * DAY, user_id=USER + 1)
    await uow.reels.spins.refused("2026-11-06", "no_tries")
    await uow.reels.spins.refused("2026-11-06", "no_tries")
    await uow.reels.spins.refused("2026-10-01", "failed")
    r = await _report(uow)
    assert (r.players, r.spins, r.cost) == (1, 5, 50)
    assert r.tries == {
        "bought": Tries(3, 3, 20, 2),
        "bonus": Tries(1, 1, 0, 2),
        "free": Tries(1, 0, 0, 0),
    }
    assert r.fact == PerSpin(pytest.approx(220 / 3), 0, TRY_PRICE)
    assert r.plan == PerSpin(10 / 2, 0, TRY_PRICE) and r.plan.rate == 0.2
    assert r.prizes == [
        Drawn("empty", 0, {"bonus": (0, 0.75), "bought": (0, 1.5), "free": (1, 0.75)}),
        Drawn("stars", 10, {"bonus": (0, 0.25), "bought": (2, 1.5), "free": (0, 0.25)}),
        Drawn("videos", 2, {"bonus": (1, 0), "bought": (1, 0)}),
    ]
    assert (r.shut, r.refusals) == ({"cap": 1, "fund": 1}, {"no_tries": 2})
    assert r.videos == Videos(kept=1, late=2, sold=0, burned=1, tries=0)


async def test_a_spin_is_compared_with_the_plan_wherever_its_try_came_from(uow: Uow) -> None:
    """Two tries won on the wheel cost nothing here, and one won here is spent on the wheel: by
    the money the return would be nothing or without end, by the spin it is what the table gives."""
    await setup(uow, prize("stars", 20), prize("tries", 1))
    for kind, amount in (("stars", 20), ("tries", 1)):
        await past(uow, kind, amount, cost=0, at=NOW - HOUR)
    r = await _report(uow)
    assert r.cost == 0 and r.fact == r.plan == PerSpin(10, 0.5, TRY_PRICE)
    assert r.fact.rate == pytest.approx(10 / 0.5 / TRY_PRICE)
    assert r.tries["bought"].tries == 1
    assert PerSpin(5, 1, TRY_PRICE).rate is None


async def test_each_table_counts_by_its_own_spins(uow: Uow) -> None:
    await setup(uow, prize("stars", 10))
    await past(uow, "stars", 10, at=NOW - HOUR)
    (await uow.reels.prizes.all())[0].amount = 40
    await uow.settings.set("game_try_price_stars", "100")
    await uow.commit()
    for _ in range(2):
        await past(uow, "stars", 40, at=NOW - HOUR)
    r = await _report(uow)
    assert r.plan == r.fact == PerSpin(pytest.approx(30), 0, pytest.approx(75))


async def test_how_far_chance_alone_may_take_the_return(uow: Uow) -> None:
    """Of the 10 stars or nothing, 5 is the mean and the deviation; a try won as often as not is
    worth what a spin gives and is played out, so everything doubles."""
    await setup(uow, prize("stars", 10), prize("empty", 0))
    await past(uow, at=NOW - HOUR)
    assert (await _report(uow)).stray == pytest.approx(1.96 * 5 / TRY_PRICE)
    for _ in range(3):
        await past(uow, "stars", 10, at=NOW - HOUR)
    assert (await _report(uow)).stray == pytest.approx(1.96 * 5 / TRY_PRICE / 2)
    await setup(uow, prize("tries", 1), prize("stars", 10), user_id=USER + 1)
    await past(uow, at=NOW - 20 * DAY, user_id=USER + 1)
    month = await report(uow, 30, NOW.replace(tzinfo=UTC), UTC, frozenset({USER}))
    assert month.plan is not None and month.plan.rate == pytest.approx(10 / TRY_PRICE)
    assert month.stray == pytest.approx(0)  # a try or 10 stars: both come to 10
    (await uow.reels.prizes.all())[1].kind = "coupon"
    await uow.commit()
    await past(uow, at=NOW - DAY, user_id=USER + 1)
    assert (await report(uow, 7, NOW.replace(tzinfo=UTC), UTC, frozenset({USER}))).stray == 0


async def test_the_rounds_of_gears(uow: Uow) -> None:
    await setup(uow, prize("coupon", 20))
    at = NOW - HOUR
    first, second = [(await past(uow, at=at, offers=True)).play_id for _ in range(2)]
    await past(uow, at=at, offers=True)
    await past(uow, "coupon", 20, at=at, round_of=first, gears=8, added=True)
    await past(uow, at=at, round_of=second, gears=3)
    await past(uow, at=at, offers=True, admin=True)
    assert (await _report(uow)).gears == Gears(offered=3, used=2, caught=11, full=1, added=1)


async def test_a_player_made_an_admin_leaves_the_report(uow: Uow) -> None:
    await setup(uow, prize("stars", 10))
    uow.add(User(id=USER + 1))
    for who in (USER, USER + 1):  # both played before one of them became an admin
        await past(uow, "stars", 10, cost=5, at=NOW - 10 * DAY, user_id=who)
        await past(uow, "stars", 10, cost=5, at=NOW - 9 * DAY + HOUR, user_id=who)
    own = frozenset({USER + 1})
    r = await report(uow, 30, NOW.replace(tzinfo=UTC), UTC, own)
    assert (r.players, r.cost, r.next_day.players, r.other_games[0]) == (1, 10, 1, 1)
    assert (await _report(uow, 30)).players == 2


async def test_an_empty_report(uow: Uow) -> None:
    r = await _report(uow)
    assert (r.spins, r.fact, r.plan, r.prizes, r.dry) == (0, None, None, [], (0, 0, 0))
    assert r.gears == Gears(0, 0, 0, 0, 0)
    assert r.next_day == Returned(0, 0)


async def test_long_runs_without_a_win(uow: Uow) -> None:
    await setup(uow, prize("stars", 1))
    long_ago = NOW - 3 * DAY
    kinds = ["empty"] * 6 + ["stars"] + ["empty"] * 2
    for kind in kinds:
        await past(uow, kind, int(kind == "stars"), at=long_ago)  # played on after the run
    for _ in range(5):
        await past(uow, at=long_ago, user_id=USER + 1)  # stopped on it
    for _ in range(7):
        await past(uow, at=NOW - HOUR, user_id=USER + 2)  # may still come back
    assert (await _report(uow)).dry == (7, 3, 1)


async def test_who_came_back(uow: Uow) -> None:
    await setup(uow, prize("stars", 1))
    first = NOW - 10 * DAY
    for user, then in ((1, 30 * HOUR), (2, 4 * DAY), (3, HOUR), (4, 8 * DAY)):
        await past(uow, at=first, user_id=user)
        await past(uow, at=first + then, user_id=user)
    await past(uow, at=NOW - 3 * DAY, user_id=5)  # too early to tell about the week
    r = await _report(uow)
    assert (r.next_day, r.week) == (Returned(5, 1), Returned(4, 2))


async def test_the_other_games_before_and_after(uow: Uow) -> None:
    await setup(uow, prize("stars", 1))
    first = NOW - 10 * DAY
    await past(uow, at=first)
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    for n, moved in enumerate((-8 * DAY, -DAY, -HOUR, HOUR, 8 * DAY)):
        uow.add(
            GamePlay(
                user_id=USER,
                game_id=wheel.id,
                free=False,
                source="bought",
                request_id=f"wheel-{n}",
                result={},
                created_at=first + moved,
            )
        )
    await uow.commit()
    assert (await _report(uow)).other_games == (1, 2, 1)


async def test_the_discounts_and_the_coupons(uow: Uow) -> None:
    await setup(uow, prize("stars", 1))
    at = NOW - HOUR
    for bought, paid in ((0, 0), (2, 5)):
        spun = await past(uow, "discount", 25, at=at)
        uow.add(
            SaleChest(
                play_id=spun.play_id,
                user_id=USER,
                percent=25,
                price=100,
                unit=75,
                state="done",
                bought=bought,
                paid_tries=paid,
                created_at=at,
            )
        )
    spun = await past(uow, "coupon", 20, at=at)
    uow.add(WonDiscount(user_id=USER, play_id=spun.play_id, percent=20, won_at=at))
    await uow.commit()
    r = await _report(uow)
    assert (r.chests, r.coupons) == ((2, 1, 5), (1, 0))
    assert await uow.session.scalar(select(func.count()).select_from(SaleChest)) == 2
