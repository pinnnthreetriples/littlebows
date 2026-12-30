"""«Лови шестерёнки»: when a round is offered and what the gears caught do to a spin
(services/games/reels/gears.py)."""

import asyncio
import random

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize, ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import gears, limits
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.fund import BIG_STARS, BigPrizes
from shop_bot.services.games.reels.gears import Catch, GearsGone
from shop_bot.services.games.reels.spin import NothingToWin, SpinResult
from tests.reels_setup import NEARLY_SURE, USER, past, player, prize, run, setup, written

NO_BIG = BigPrizes(0, 0)


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


class Dice(random.Random):
    """`randrange` answers `throw` and keeps what it was asked."""

    def __init__(self, throw: int = 0) -> None:
        super().__init__(1)
        self.throw = throw
        self.asked: list[int] = []

    def randrange(self, start: int, stop: int | None = None, step: int = 1) -> int:
        self.asked.append(start)
        return self.throw


TABLE = [prize("empty", 0), prize("stars", 5), prize("stars", 100), prize("discount", 25)]


def test_what_the_gears_may_add() -> None:
    allowed = [("stars", 5), ("stars", 10), ("coupon", 20), ("discount", 25)]
    blocked = [("stars", 11), ("stars", 25), ("tries", 1), ("tries", 2)]
    blocked += [("discount", 26), ("discount", 50), ("videos", 1), ("empty", 0)]
    assert all(gears.small(prize(kind, amount)) for kind, amount in allowed)
    assert not any(gears.small(prize(kind, amount)) for kind, amount in blocked)


def test_each_gear_adds_five_points_and_only_to_an_empty_spin() -> None:
    """Of 1000 spins 600 are empty: 3 gears turn 150 of them into a small prize."""
    weights = [600, 0, 0, 0]
    dice = Dice(5 * 3 * 600 - 1)
    drawn = gears.draw(TABLE, weights, 3, dice)
    assert drawn == gears.Drawn(TABLE[0], False) and not dice.asked  # nothing small is open
    weights = [600, 0, 390, 10]  # the big prize is never what they add
    for throw, added in ((5 * 3 * 1000 - 1, True), (5 * 3 * 1000, False)):
        dice = Dice(throw)
        dice.choices = lambda people, w, k=1: [  # type: ignore[method-assign]  # the empty one first
            people[0] if w[0] else people[w.index(max(w))]
        ]
        drawn = gears.draw(TABLE, weights, 3, dice)
        assert drawn == gears.Drawn(TABLE[3] if added else TABLE[0], added)
        assert dice.asked == [100 * 600]


def test_the_chance_of_a_prize_grows_by_exactly_that_much() -> None:
    rng = random.Random(3)  # noqa: S311 - repeatable
    weights = [700, 200, 100, 0]
    for caught in (0, 2, 7, 8):
        drawn = [gears.draw(TABLE, weights, caught, rng) for _ in range(6000)]
        won = sum(d is not None and d.prize.kind != "empty" for d in drawn) / 6000
        assert abs(won - (1 if caught == 8 else 0.3 + 0.05 * caught)) < 0.02
        assert all(d and d.prize is TABLE[1] for d in drawn if d and d.added)


def test_all_the_gears_are_refused_when_no_small_prize_is_open() -> None:
    assert gears.draw(TABLE, [600, 0, 400, 0], 8, Dice()) is None
    drawn = gears.draw(TABLE, [600, 0, 400, 0], 7, Dice())
    assert drawn is not None and not drawn.added


async def _game(uow: Uow, *prizes: ReelPrize, **user: int) -> None:
    await setup(uow, *(prizes or (prize("empty", 0),)), **{"game_tries": 9} | user)


async def _plain(uow: Uow, count: int, **spun: object) -> ReelSpin:
    for _ in range(count - 1):
        await past(uow)
    return await past(uow, **spun)


async def _offered(uow: Uow, made: ReelSpin, big: BigPrizes = NO_BIG) -> bool:
    return await gears.offer(uow, made, big, (await player(uow)).tries_balance)


async def test_the_first_round_comes_after_the_fourth_spin(uow: Uow) -> None:
    await _game(uow)
    assert await gears.spins_left(uow, USER) == 4
    seen = [
        (await _offered(uow, await past(uow)), await gears.spins_left(uow, USER)) for _ in range(5)
    ]
    assert seen == [(False, 3), (False, 2), (False, 1), (True, 1), (True, 1)]


@pytest.mark.parametrize(("used_by", "comes_after"), [(1, 4), (3, 4), (4, 4), (6, 6)])
async def test_a_later_round_comes_after_the_fourth_spin_from_the_last_offer(
    uow: Uow, used_by: int, comes_after: int
) -> None:
    """The spin that used the round counts like any other; one kept for longer holds the next back
    until it is used, and that very spin may offer again."""
    await _game(uow)
    first = await past(uow, offers=True)
    assert await gears.spins_left(uow, USER) == 4
    for n in range(1, comes_after + 1):
        made = await past(uow, round_of=first.play_id if n == used_by else None)
        assert await _offered(uow, made) is (n == comes_after)
        assert await gears.spins_left(uow, USER) == max(4 - n, 1)


async def test_no_round_is_offered_while_another_waits(uow: Uow) -> None:
    await _game(uow)
    first = await past(uow, offers=True)
    made = await _plain(uow, 20)
    assert await _offered(uow, made) is False
    assert await gears.open_round(uow, USER) == first.play_id


async def test_the_rhythm_is_the_players_own(uow: Uow) -> None:
    await _game(uow)
    uow.add(User(id=USER + 1))
    await uow.commit()
    await _plain(uow, 3)
    for _ in range(3):
        await past(uow, offers=True, user_id=USER + 1)
    assert await gears.spins_left(uow, USER) == 1
    assert await _offered(uow, await past(uow)) is True


@pytest.mark.parametrize(
    ("kind", "amount", "offered"),
    [
        ("empty", 0, True),
        ("stars", 499, True),
        ("stars", 500, False),
        ("tries", 3, True),
        ("coupon", 20, True),
        ("videos", 1, False),
        ("discount", 25, False),
    ],
)
async def test_a_round_never_covers_a_prize_with_a_screen_of_its_own(
    uow: Uow, kind: str, amount: int, offered: bool
) -> None:
    await _game(uow)
    made = await _plain(uow, 4, kind=kind, amount=amount)
    assert await _offered(uow, made, BigPrizes(500, 0)) is offered
    assert await _offered(uow, await past(uow)) is True  # then after the next spin that fits


async def test_no_round_without_a_try_to_spend_on_it_or_with_the_gears_off(uow: Uow) -> None:
    await _game(uow, game_tries=0)
    made = await _plain(uow, 4)
    assert await _offered(uow, made) is False
    await uow.users.add_tries(USER, 1, bonus=True, kind="admin")
    assert await _offered(uow, made) is True
    await uow.settings.set(gears.SWITCH, "0")
    assert await _offered(uow, made) is False
    assert await gears.spins_left(uow, USER) is None


@pytest.mark.parametrize(("bought", "offered"), [(1, True), (0, False)])
async def test_a_try_the_spin_itself_brought_brings_no_round(
    uow: Uow, bought: int, offered: bool
) -> None:
    """The last try wins a try: by the tries he had the page has told the scene already that no
    gears come, so they come after a later spin."""
    await _game(
        uow, prize("tries", 1, NEARLY_SURE, NEARLY_SURE), prize("coupon", 20), game_tries=bought
    )
    results = [await run(uow, n) for n in ("a", "b", "c", "d")]  # the day's free one, then won ones
    assert {won.kind for won in results} == {"tries"}
    assert (await player(uow)).tries_balance == bought + 1
    made = await uow.reels.spins.of_play(results[3].play_id)
    assert made is not None and made.offers is offered
    assert await gears.spins_left(uow, USER) == (4 if offered else 1)


async def test_a_spin_offers_a_round_and_the_next_one_uses_it(uow: Uow) -> None:
    await _game(uow, prize("empty", 0, NEARLY_SURE, NEARLY_SURE), prize("coupon", 20))
    results = [await run(uow, n) for n in ("a", "b", "c", "e")]
    round_ = await gears.open_round(uow, USER)
    assert round_ == results[3].play_id
    await uow.settings.set(gears.SWITCH, "0")  # one offered before is kept
    await uow.commit()
    won = await run(uow, "d", catch=Catch(round_, 8))
    made = await uow.reels.spins.of_play(won.play_id)
    assert made is not None and won.kind == "coupon"
    assert (made.round_of, made.gears, made.added, made.offers) == (round_, 8, True, False)
    assert await gears.open_round(uow, USER) is None


async def test_a_spin_that_names_no_round_leaves_it(uow: Uow) -> None:
    await _game(uow)
    offer = (await past(uow, offers=True)).play_id
    await run(uow, "a")
    assert await gears.open_round(uow, USER) == offer


async def test_a_round_that_is_not_the_players_spends_nothing(uow: Uow) -> None:
    await _game(uow)
    uow.add(User(id=USER + 1))
    await uow.commit()
    foreign = await past(uow, offers=True, user_id=USER + 1)
    never = await past(uow)
    used = await past(uow, offers=True)
    await past(uow, round_of=used.play_id)
    before = await written(uow)
    for round_ in (foreign.play_id, never.play_id, used.play_id, 0, -1, 10**30):
        with pytest.raises(GearsGone):
            await run(uow, f"bad-{round_}", catch=Catch(round_, 8))
    assert await written(uow) == before
    assert (await player(uow)).game_tries == 9


async def test_a_repeat_of_a_spin_with_gears_is_that_spin(uow: Uow) -> None:
    await _game(uow, prize("empty", 0), prize("coupon", 20))
    offer = (await past(uow, offers=True)).play_id
    first = await run(uow, "a", catch=Catch(offer, 8))
    before = await written(uow)
    again = await run(uow, "a", catch=Catch(offer, 8))
    assert again == first and again.replayed and not first.replayed
    assert await written(uow) == before


@pytest.mark.parametrize("source", ["free", "bonus", "bought"])
async def test_all_eight_never_end_with_nothing(uow: Uow, source: str) -> None:
    """The videos are sold out and there is no fund for the stars, and the promise still holds:
    the closures come first, then the gears."""
    await _game(
        uow,
        prize("empty", 0, NEARLY_SURE, NEARLY_SURE),
        prize("videos", 1, 99, 99),
        prize("stars", 7, 99, 99),
        prize("coupon", 20),
        links=0,
        bonus_tries=9 if source == "bonus" else 0,
    )
    await uow.settings.set(BIG_STARS, "5")
    await uow.commit()
    if source != "free":
        await run(uow, "day")  # takes the day's free try
    offer = (await past(uow, offers=True)).play_id
    won = await run(uow, "a", catch=Catch(offer, 8))
    assert (won.source, won.kind) == (source, "coupon")


async def test_a_promise_that_cannot_be_kept_spends_neither_the_try_nor_the_round(
    uow: Uow,
) -> None:
    await _game(uow, prize("empty", 0, 5, 5), prize("stars", 7), prize("videos", 1, 5, 5))
    await uow.settings.set(limits.KEYS["week_stars"], "1")
    await uow.commit()
    offer = (await past(uow, offers=True)).play_id
    before = await written(uow)
    with pytest.raises(NothingToWin):
        await run(uow, "a", catch=Catch(offer, 8))
    assert await written(uow) == before
    assert await gears.open_round(uow, USER) == offer
    assert (await run(uow, "b", catch=Catch(offer, 7))).source == "free"


async def test_two_spins_at_once_cannot_both_use_a_round(filedb: async_sessionmaker) -> None:
    async with filedb() as s:
        uow = Uow(s)
        await _game(uow, prize("empty", 0), prize("coupon", 20))
        offer = (await past(uow, offers=True)).play_id

    async def one(request_id: str) -> SpinResult | GearsGone:
        async with filedb() as s:
            try:
                return await run(Uow(s), request_id, catch=Catch(offer, 8))
            except GearsGone as gone:
                return gone

    results = await asyncio.gather(one("a"), one("b"))
    assert sorted(isinstance(r, GearsGone) for r in results) == [False, True]
    async with filedb() as s:
        uow = Uow(s)
        assert await written(uow) == (2, 2, 0, 0)  # the spin that offered it, and one that used it
        assert (await player(uow)).game_tries == 9  # the day's free one was spent
