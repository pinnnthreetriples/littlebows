"""A bought try gives back 85% of what it cost at most, at the richest table the editor of «Барабаны»
takes: whatever the promo code and whatever tries the gears used on it were earned with."""

from collections.abc import Callable

import pytest

from shop_bot.db.models.reels import EMPTY, ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import tries
from shop_bot.services.games.economics import MAX_RTP, room_average
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, gears
from shop_bot.services.games.reels.economics import average
from shop_bot.services.games.reels.rules import Setup, check_change
from shop_bot.services.games.reels.terms import LIMITS, SWITCH, Terms
from shop_bot.services.payables import Discount, price_with
from shop_bot.services.seed_reels import prizes as seeded
from shop_bot.services.seed_wallet import ROOM_SECTORS
from tests.reels_setup import prize

KEY = room_average(ROOM_SECTORS)
STARS = 25  # a single try
TERMS = Terms(KEY, STARS, gears=True)


def _accepted(prizes: list[ReelPrize]) -> bool:
    try:
        check_change(Setup(seeded(), TERMS, True, 500), Setup(prizes, TERMS, True, 500))
    except Notice:
        return False
    return True


def _more_big(add: int) -> list[ReelPrize]:
    """The table the game starts with, where bought tries win 250 stars more often by `add`."""
    table = seeded()
    for one in table:
        if one.kind == "stars" and one.amount == 250:
            one.paid_weight += add
        if one.kind == EMPTY:
            one.paid_weight -= add
    return table


def _more_from_small(add: int) -> list[ReelPrize]:
    """The gears split the empty spins between small stars and discount, and bought spins add big stars."""
    return [
        prize(EMPTY, 0, weight=80_000, paid_weight=100_000 - 2_000 - add),
        prize("coupon", 20, weight=20_000, paid_weight=0),
        prize("discount", 25, weight=0, paid_weight=1_000),
        prize("stars", 10, weight=0, paid_weight=1_000),
        prize("stars", 499, weight=0, paid_weight=add),
    ]


def _richest(make: Callable[[int], list[ReelPrize]]) -> list[ReelPrize]:
    low, high = 0, 20_000
    assert _accepted(make(low)) and not _accepted(make(high))
    while high - low > 1:
        middle = (low + high) // 2
        low, high = (middle, high) if _accepted(make(middle)) else (low, middle)
    return make(low)


def _given(prizes: list[ReelPrize]) -> float:
    """Stars a bought try gives when each bought spin uses a full round of gears, by hand: the whole
    chance of «Пусто» goes to the small prizes, by their weights."""
    plain = average(prizes, BOUGHT)
    paired = list(zip(plain.chances, prizes, strict=True))
    empty = sum(chance for chance, one in paired if one.kind == EMPTY)
    more = empty / sum(chance for chance, one in paired if gears.small(one))
    added = [(chance * more, one) for chance, one in paired if gears.small(one)]
    stars = sum(chance * one.amount for chance, one in added if one.kind == "stars")
    won = sum(chance * one.amount for chance, one in added if one.kind == "tries")
    return (plain.stars + stars + plain.videos * KEY) / (1 - plain.tries - won)


@pytest.mark.parametrize("make", [_more_big, _more_from_small])
def test_the_richest_table_holds_the_limit_with_gears_in_every_bought_spin(
    make: Callable[[int], list[ReelPrize]],
) -> None:
    given = _given(_richest(make))
    assert given <= MAX_RTP * tries.cheapest(STARS) + 0.01
    assert given >= 0.98 * MAX_RTP * tries.cheapest(STARS)  # and it is not judged harder than that


async def _asked(uow: Uow, count: int, percent: int) -> float:
    """What a try costs in this pack with a code of so many percent, in stars."""
    return price_with(await tries.quote(uow, count), Discount(percent, "X")).stars / count


@pytest.mark.parametrize("count", tries.PACKS)
async def test_no_code_sells_a_try_below_the_price_the_limit_is_counted_from(
    uow: Uow, count: int
) -> None:
    richest = _given(_richest(_more_big))
    for percent in range(1, 100):
        asked = await _asked(uow, count, percent)
        assert asked >= tries.cheapest(STARS)
        assert richest / asked <= MAX_RTP + 0.001
    # a pack costs whole stars, rounded up: a single try is up to a star over, the others less
    assert await _asked(uow, count, 99) == pytest.approx(tries.cheapest(STARS), abs=1 / count)


async def _too_generous(uow: Uow) -> None:
    """A table saved before its limit was tightened, in a game that is open."""
    await uow.settings.set(SWITCH, "1")
    await uow.settings.set(gears.SWITCH, "1")
    for one in await uow.reels.prizes.all():
        if one.kind == "stars" and one.amount == 250:
            await uow.reels.prizes.update(one, paid_weight=one.paid_weight + 3_000)
        if one.kind == EMPTY:
            await uow.reels.prizes.update(one, paid_weight=one.paid_weight - 3_000)
    await uow.commit()


async def test_a_table_saved_before_is_refused_only_when_it_gives_still_more(uow: Uow) -> None:
    await _too_generous(uow)
    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert (look.most[BOUGHT] or 0) > LIMITS[BOUGHT]
    big = next(p for p in await uow.reels.prizes.all() if (p.kind, p.amount) == ("stars", 250))
    with pytest.raises(Notice, match="купленная попытка вернула бы"):
        await editor.edit_prize(uow, big, paid_weight=big.paid_weight + 10)
    assert await uow.settings.get_bool(SWITCH)  # the game goes on
    await editor.set_setting(uow, "reels_week_stars_cap", 90)  # and so does the rest of its editor
    await editor.edit_prize(uow, big, paid_weight=big.paid_weight - 10)
    await editor.set_gears(uow, False)
    await editor.set_switch(uow, False)
    assert not await uow.settings.get_bool(SWITCH)
