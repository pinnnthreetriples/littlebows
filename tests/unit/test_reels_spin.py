"""One spin of «Барабаны»: what it spends and refuses (services/games/reels/spin.py)."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.reels import ReelPrize, ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games import play as play_module
from shop_bot.services.games.reels import givers
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.spend import NoStars, NoTries, PriceChanged
from tests.limits_off import limits_off
from tests.reels_setup import NOW, USER, player, prize, run, setup, written


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    """The plays' lock is shared by the whole process; each test's event loop gets its own."""
    lock = asyncio.Lock()
    monkeypatch.setattr(spin_module, "buy_lock", lock)
    monkeypatch.setattr(play_module, "buy_lock", lock)


async def _wheel(uow: Uow, request_id: str, now: datetime = NOW) -> play_module.PlayResult:
    game = await uow.games.game_by_kind("wheel")
    assert game is not None
    return await play_module.play(uow, USER, game.id, request_id, now, tz=UTC)


async def test_tries_go_free_then_won_then_bought(uow: Uow) -> None:
    await setup(uow, prize("empty", 0), game_tries=1, bonus_tries=1)
    sources = [(await run(uow, n)).source for n in "abc"]
    assert sources == ["free", "bonus", "bought"]
    with pytest.raises(NoTries):
        await run(uow, "d")
    assert await written(uow) == (3, 3, 0, 0)
    rows = list(await uow.session.scalars(select(GamePlay).order_by(GamePlay.id)))
    reels = await uow.games.game_by_kind("reels")
    assert reels is not None
    assert {(r.game_id, r.tier_id, r.prize_id) for r in rows} == {(reels.id, None, None)}
    assert [(r.free, r.day, r.created_at) for r in rows] == [
        (True, "2026-11-06", NOW),
        (False, None, NOW),
        (False, None, NOW),
    ]


async def test_the_wheel_and_the_reels_share_the_free_try(uow: Uow) -> None:
    await setup(uow, prize("empty", 0))
    await limits_off(uow)
    # a try won on the wheel would pay for the reels' spin
    await uow.session.execute(delete(GamePrize).where(GamePrize.tries_count > 0))
    await uow.commit()
    await _wheel(uow, "w")
    with pytest.raises(NoTries):
        await run(uow, "r")
    tomorrow = NOW + timedelta(days=1)
    assert (await run(uow, "r2", now=tomorrow)).source == "free"
    with pytest.raises(NoTries):
        await _wheel(uow, "w2", tomorrow)


async def test_stars_pay_a_spin_at_the_price_shown(uow: Uow) -> None:
    await setup(uow, prize("empty", 0), game_stars=10)
    await uow.settings.set("game_try_price_stars", "7")
    await uow.commit()
    await run(uow, "free")
    with pytest.raises(NoTries):
        await run(uow, "no_pay")
    with pytest.raises(PriceChanged):
        await run(uow, "raised", pay="stars", price=6)
    result = await run(uow, "a", pay="stars", price=7)
    assert result.source == "bought"
    assert (await player(uow)).game_stars == 3
    moves = await uow.wallet.history(USER, None, 5)
    assert [(m.kind, m.amount, m.ref) for m in moves] == [("spin", -7, result.play_id)]
    with pytest.raises(NoStars):
        await run(uow, "poor", pay="stars", price=7)
    assert await written(uow) == (2, 2, 0, 1)


async def test_a_sold_out_archive_spends_nothing(uow: Uow) -> None:
    await setup(uow, prize("videos", 3), links=2, game_tries=1)
    with pytest.raises(Notice, match="Призы закончились"):
        await run(uow, "a")
    assert (await player(uow)).game_tries == 1
    assert await written(uow) == (0, 0, 0, 0)


async def test_a_source_with_nothing_to_draw_spends_nothing(uow: Uow) -> None:
    await setup(uow, prize("stars", 5, weight=1, paid_weight=0), game_tries=1)
    await run(uow, "free")
    with pytest.raises(Notice, match="Призы закончились"):
        await run(uow, "a")
    assert (await player(uow)).game_tries == 1
    assert await written(uow) == (1, 1, 0, 1)


async def test_no_prizes_is_unavailable(uow: Uow) -> None:
    await setup(uow)
    with pytest.raises(Notice, match="Игра сейчас недоступна"):
        await run(uow, "a")


async def test_closed_to_players_open_to_admins(uow: Uow) -> None:
    await setup(uow, prize("empty", 0), game_tries=5)
    for new, reels in (("0", "0"), ("1", "0"), ("0", "1")):
        await uow.settings.set(new_game.SWITCH, new)
        await uow.settings.set(spin_module.SWITCH, reels)
        await uow.commit()
        assert not await spin_module.playable(uow, False)
        with pytest.raises(Notice, match="Игра сейчас недоступна"):
            await run(uow, "p", admin=False)
        assert await spin_module.playable(uow, True)
    assert await written(uow) == (0, 0, 0, 0)
    await uow.settings.set(new_game.SWITCH, "1")
    await uow.commit()
    assert (await run(uow, "p", admin=False)).source == "free"


async def test_a_replay_is_the_spin_as_it_was_drawn(uow: Uow) -> None:
    await setup(uow, prize("stars", 5))
    first = await run(uow, "a")
    one = (await uow.reels.prizes.all())[0]
    one.kind, one.amount = "tries", 9
    await uow.commit()
    again = await run(uow, "a", admin=False)  # answered even when the game is closed
    assert again == first and again.replayed and not first.replayed
    assert await written(uow) == (1, 1, 0, 1)


async def test_a_request_of_another_user_or_game_is_refused(uow: Uow) -> None:
    await setup(uow, prize("empty", 0))
    await limits_off(uow)
    uow.add(User(id=USER + 1))
    await uow.commit()
    await run(uow, "a")
    with pytest.raises(Notice):
        await run(uow, "a", user_id=USER + 1)
    await uow.users.add_tries(USER, 1, bonus=True, kind="admin")
    await uow.commit()
    await _wheel(uow, "w")
    with pytest.raises(Notice):
        await run(uow, "w")
    assert (await written(uow))[:2] == (2, 1)  # the wheel's play, and one spin alone


async def test_the_streak_is_given_for_the_free_spin(uow: Uow) -> None:
    await setup(uow, prize("empty", 0))
    await uow.settings.set("game_streak_bonus_enabled", "1")
    await uow.commit()
    spins = [await run(uow, str(n), now=NOW + timedelta(days=n)) for n in range(4)]
    assert [made.streak for made in spins] == [0, 0, 1, 0]
    user = await player(uow)
    assert (user.bonus_tries, user.game_stars, user.game_stars_out) == (1, 10 + 15, 0)
    plays = [await uow.games.play_by_id(made.play_id) for made in spins]
    assert [play.streak_gift for play in plays if play] == ["stars", "stars", "try", "coupon"]
    codes = await uow.discounts.won_codes(USER, NOW.replace(tzinfo=None) + timedelta(days=3))
    assert [code.percent for code in codes] == [25]


async def test_a_failing_giver_rolls_everything_back(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(win: givers.Win) -> None:
        await win.uow.users.add_tries(win.user.id, 3, bonus=True, kind="prize")
        raise RuntimeError("broken")

    monkeypatch.setitem(givers.GIVERS, "stars", givers.Giver(broken))
    await setup(uow, prize("stars", 5), game_tries=1)
    await uow.settings.set("game_try_price_stars", "7")
    await uow.commit()
    with pytest.raises(RuntimeError):
        await run(uow, "a")
    user = await player(uow)
    assert (user.game_tries, user.bonus_tries or 0) == (1, 0)
    assert await written(uow) == (0, 0, 0, 0)


async def test_a_new_kind_needs_only_a_giver(uow: Uow, monkeypatch: pytest.MonkeyPatch) -> None:
    async def keys(win: givers.Win) -> None:
        await win.uow.wallet.add_keys(win.user.id, win.amount, kind="prize")

    monkeypatch.setitem(givers.GIVERS, "keys", givers.Giver(keys))
    await setup(uow, prize("keys", 4))
    result = await run(uow, "a")
    assert (result.kind, result.amount) == ("keys", 4)
    assert (await player(uow)).game_keys == 4


async def _race(maker: async_sessionmaker, *requests: str) -> list[object]:
    async def one(request_id: str) -> object:
        async with maker() as s:
            try:
                return await run(Uow(s), request_id)
            except Notice as notice:
                return notice

    return list(await asyncio.gather(*(one(request_id) for request_id in requests)))


async def _ready(maker: async_sessionmaker) -> None:
    async with maker() as s:
        prizes: tuple[ReelPrize, ...] = (prize("stars", 5),)
        await setup(Uow(s), *prizes, game_tries=1)
        await run(Uow(s), "free")


async def test_a_double_tap_is_one_spin(filedb: async_sessionmaker) -> None:
    await _ready(filedb)
    first, second = await _race(filedb, "a", "a")
    assert first == second
    assert {first.replayed, second.replayed} == {False, True}  # ty: ignore[unresolved-attribute]
    async with filedb() as s:
        assert await written(Uow(s)) == (2, 2, 0, 2)
        assert (await player(Uow(s))).game_stars == 10


async def test_the_last_try_goes_to_one_of_two_spins(filedb: async_sessionmaker) -> None:
    await _ready(filedb)
    results = await _race(filedb, "a", "b")
    assert sorted(type(r).__name__ for r in results) == ["NoTries", "SpinResult"]
    async with filedb() as s:
        assert await written(Uow(s)) == (2, 2, 0, 2)
        assert (await player(Uow(s))).game_tries == 0


async def test_the_wheel_does_not_answer_for_a_spin_of_the_reels(uow: Uow) -> None:
    await setup(uow, prize("empty", 0), game_tries=1)
    await run(uow, "reels-request")
    wheel = await uow.games.game_by_kind("wheel")
    reels = await uow.games.game_by_kind("reels")
    assert wheel is not None and reels is not None
    for game_id, request_id in ((wheel.id, "reels-request"), (reels.id, "another-request")):
        with pytest.raises(Notice, match="недоступна"):
            await play_module.play(uow, USER, game_id, request_id, NOW, tz=UTC, admin=True)


async def _costs(uow: Uow) -> list[int]:
    return list(await uow.session.scalars(select(ReelSpin.cost).order_by(ReelSpin.play_id)))


def _pack(tries: int, stars: int) -> Invoice:
    return Invoice(
        user_id=USER,
        kind="game_tries",
        item=tries,
        method="stars",
        status="delivered",
        cents=0,
        stars=stars,
    )


async def test_the_cost_is_the_stars_paid_for_the_spin(uow: Uow) -> None:
    await setup(uow, prize("empty", 0), game_stars=20, bonus_tries=1)
    await uow.settings.set("game_try_price_stars", "7")
    await uow.commit()
    for request_id in "abc":
        await run(uow, request_id, pay="stars")
    assert await _costs(uow) == [0, 0, 7]


async def test_a_bought_try_won_again_costs_nothing(uow: Uow) -> None:
    await setup(uow, prize("tries", 1), game_tries=1)
    uow.add(_pack(1, 10))
    await uow.commit()
    await run(uow, "free")  # wins a won try
    await run(uow, "bonus")  # and that one another
    await uow.users.take_try(USER, "bonus", kind="play")
    await uow.commit()
    await run(uow, "bought")  # wins the bought try again
    assert (await run(uow, "again")).source == "bought"
    assert await _costs(uow) == [0, 0, 10, 0]


async def test_the_costs_never_add_up_to_more_than_was_paid(uow: Uow) -> None:
    """A pack's tries are not told apart: a try won while some are left takes one's price, and
    the last one played then costs nothing."""
    await setup(uow, prize("tries", 1), game_tries=2)
    uow.add(_pack(2, 21))
    await uow.commit()
    await run(uow, "free")
    await uow.users.take_try(USER, "bonus", kind="play")
    await uow.commit()
    sources = [(await run(uow, request_id)).source for request_id in "abc"]
    assert sources == ["bought"] * 3
    assert await _costs(uow) == [0, 10, 11, 0]
