"""The new wheel's sectors: prizes that give the player the same are one sector, in the order of
their first appearance; a pool over the wheel's 8 sectors is counted, not changed."""

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games.pool import (
    WHEEL_SECTORS,
    kind_of,
    pool_of,
    sector_groups,
    sectors_over,
)


def _prize(prize_id: int, videos: int = 0, tries: int = 0, discount: int = 0) -> GamePrize:
    return GamePrize(
        id=prize_id,
        tier_id=1,
        videos_count=videos,
        tries_count=tries,
        discount_pct=discount,
        weight=1,
    )


def test_duplicates_are_one_sector_in_the_order_of_their_first_appearance() -> None:
    prizes = [
        _prize(1, videos=1),
        _prize(2),
        _prize(3, videos=1),
        _prize(4, tries=1),
        _prize(5, discount=25),
        _prize(6),
        _prize(7, videos=1, discount=0),
        _prize(8, discount=50),
        _prize(9, discount=25),
    ]
    groups = sector_groups(prizes)
    assert [[p.id for p in group] for group in groups] == [[1, 3, 7], [2, 6], [4], [5, 9], [8]]
    assert [kind_of(group[0]) for group in groups] == [
        (1, 0, 0),
        (0, 0, 0),
        (0, 1, 0),
        (0, 0, 25),
        (0, 0, 50),
    ]


def test_a_prize_not_saved_yet_has_no_discount_and_is_the_same_as_zero() -> None:
    unsaved = GamePrize(id=2, tier_id=1, videos_count=0, tries_count=0, weight=1)
    assert unsaved.discount_pct is None  # the column's default comes with the insert
    assert [[p.id for p in g] for g in sector_groups([_prize(1), unsaved])] == [[1, 2]]


def test_the_sectors_keep_their_places_while_the_archive_runs_low() -> None:
    prizes = [_prize(1), _prize(2, videos=5), _prize(3, videos=1), _prize(4, videos=5)]
    full, low = pool_of(prizes, 10), pool_of(prizes, 1)
    assert [p.id for p in low.drawable] == [1, 3]
    assert [[p.id for p in g] for g in low.sectors()] == [[1], [2, 4], [3]]
    assert low.sectors() == full.sectors()


def test_sectors_over_counts_the_different_prizes_above_twelve() -> None:
    assert WHEEL_SECTORS == 12
    twelve = [(v, 0, 0) for v in range(12)]
    assert sectors_over(twelve) == 0
    assert sectors_over(twelve[:3]) == 0  # a short wheel is fine as it is
    assert sectors_over(twelve + twelve) == 0  # duplicates share a sector
    assert sectors_over([*twelve, (0, 1, 0), (0, 0, 25)]) == 2
    assert sectors_over([]) == 0
