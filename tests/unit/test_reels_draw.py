import random
from collections import Counter

from shop_bot.db.models.reels import ReelPrize
from shop_bot.services.games.reels.draw import EMPTY, drawable, pick, weight_of, without

KINDS, VIDEOS = ("stars", "videos"), ("videos",)


def seeded(seed: int) -> random.Random:
    return random.Random(seed)  # noqa: S311 - a fixed seed makes the draws repeatable in tests


def _prize(
    number: int,
    kind: str = "stars",
    amount: int = 5,
    *,
    symbol: str | None = "key",
    length: int = 3,
    rows: int = 1,
    weight: int = 1,
    paid_weight: int = 1,
) -> ReelPrize:
    return ReelPrize(
        id=number,
        kind=kind,
        amount=amount,
        symbol=symbol,
        length=length,
        rows=rows,
        weight=weight,
        paid_weight=paid_weight,
    )


def _empty(number: int, weight: int = 1, paid_weight: int = 1) -> ReelPrize:
    return _prize(number, EMPTY, 0, symbol=None, weight=weight, paid_weight=paid_weight)


def _ids(prizes: list[ReelPrize], stock: int) -> list[int]:
    return [p.id for p in drawable(prizes, stock, KINDS, VIDEOS)]


def test_a_kind_nobody_gives_is_never_drawable() -> None:
    assert _ids([_prize(1), _prize(2, "car"), _empty(3)], stock=0) == [1, 3]


def test_videos_need_the_whole_amount_in_the_archive() -> None:
    prizes = [_prize(1, "videos", 3), _prize(2, "videos", 10), _prize(3, "stars", 10), _empty(4)]
    assert _ids(prizes, stock=10) == [1, 2, 3, 4]
    assert _ids(prizes, stock=9) == [1, 3, 4]
    assert _ids(prizes, stock=0) == [3, 4]


def test_a_broken_prize_is_dropped() -> None:
    broken = [
        _prize(1, amount=0),
        _prize(2, amount=-1),
        _prize(3, symbol=None),
        _prize(4, symbol="joker"),
        _prize(5, length=2),
        _prize(6, length=5),
        _prize(7, rows=0),
        _prize(8, rows=3),
    ]
    assert _ids(broken, stock=100) == []


def test_the_weight_follows_the_try_and_the_two_are_independent() -> None:
    prize = _prize(1, weight=0, paid_weight=7)
    assert weight_of(prize, "bought") == 7
    assert weight_of(prize, "free") == weight_of(prize, "bonus") == 0
    negative = _prize(2, weight=-3, paid_weight=-4)
    assert weight_of(negative, "free") == weight_of(negative, "bought") == 0


def _drawn(prizes: list[ReelPrize], source: str, rng: random.Random) -> int:
    prize = pick(prizes, source, rng)
    assert prize is not None
    return prize.id


def test_pick_follows_the_weights_of_the_try() -> None:
    prizes = [
        _prize(1, weight=1, paid_weight=0),
        _prize(2, weight=3, paid_weight=1),
        _prize(3, weight=0, paid_weight=1),
    ]
    rng = seeded(7)
    free = Counter(_drawn(prizes, "free", rng) for _ in range(4000))
    assert free[3] == 0
    assert 0.2 < free[1] / 4000 < 0.3
    assert 0.7 < free[2] / 4000 < 0.8
    bought = Counter(_drawn(prizes, "bought", rng) for _ in range(4000))
    assert bought[1] == 0
    assert 0.45 < bought[2] / 4000 < 0.55


def test_a_try_is_never_spent_on_a_certain_loss() -> None:
    prizes = [_prize(1, weight=1, paid_weight=0), _empty(2)]
    assert pick(prizes, "free", seeded(1)) is not None
    assert pick(prizes, "bought", seeded(1)) is None


def test_with_nothing_to_draw_there_is_no_prize() -> None:
    assert pick([_prize(1, weight=0)], "free", seeded(1)) is None
    assert pick([], "bought", seeded(1)) is None


class Spy(random.Random):
    """Keeps the weights the draw was made with."""

    drawn: list[int]

    def choices(self, population, weights=None, *, cum_weights=None, k=1):  # noqa: ANN001, ANN201
        self.drawn = list(weights or [])
        return super().choices(population, weights, k=k)


def _weights(prizes: list[ReelPrize], source: str = "free", **blocked: list) -> list[int]:
    spy = Spy(1)
    assert pick(prizes, source, spy, **blocked) is not None
    return spy.drawn


def test_a_blocked_prize_gives_its_weight_to_the_empty_one_alone() -> None:
    assert without([3, 5, 2, 10], {1}, 3) == [3, 0, 2, 15]
    assert without([3, 5, 2, 10], {0, 2}, 3) == [0, 5, 0, 15]
    assert without([3, 5, 2], {1}, None) == [3, 0, 2]
    assert without([3, 5, 2], set(), 0) == [3, 5, 2]


def test_held_and_gone_prizes_leave_the_other_chances_as_they_were() -> None:
    prizes = [_prize(1, weight=3), _prize(2, weight=5), _prize(3, weight=2), _empty(4, 10)]
    assert _weights(prizes) == [3, 5, 2, 10]
    assert _weights(prizes, held=[prizes[1]]) == [3, 0, 2, 15]
    assert _weights(prizes, held=[prizes[1]], gone=[prizes[2]]) == [3, 0, 0, 17]


def test_the_empty_prize_with_a_chance_takes_the_weight() -> None:
    prizes = [_empty(1, 0), _prize(2, weight=5), _empty(3, 4), _prize(4)]
    assert _weights(prizes, held=[prizes[1]]) == [0, 0, 9, 1]
    only = [_empty(1, 0), _prize(2, weight=5), _prize(3)]
    assert _weights(only, held=[only[1]]) == [5, 0, 1]


def test_a_free_try_with_every_win_held_draws_the_empty_prize() -> None:
    prizes = [_prize(1), _empty(2)]
    assert pick(prizes, "free", seeded(1), held=[prizes[0]]) is prizes[1]
    assert pick(prizes[:1], "free", seeded(1), held=prizes[:1]) is None  # nothing to draw


def test_a_bought_try_with_every_win_held_is_refused() -> None:
    prizes = [_prize(1), _empty(2)]
    assert pick(prizes, "bought", seeded(1), held=[prizes[0]]) is None


def test_with_every_win_gone_nothing_is_spent() -> None:
    prizes = [_prize(1), _empty(2)]
    assert pick(prizes, "free", seeded(1), gone=[prizes[0]]) is None
