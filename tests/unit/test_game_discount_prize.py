"""A game prize that is a discount: it is not the «empty» prize, no limit and no scenario step
touches it, the other prizes keep their chances and colours, and everyone reads it as «Скидка N%»."""

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.handlers.admin.admin_lists import prize_icons
from shop_bot.handlers.admin.game_ask import coupon_asked, parse_prize, prize_line, videos_word
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor, prize_rules
from shop_bot.services.games.policy import Caps, Standing, odds
from shop_bot.services.games.pool import Pool, sector_groups
from shop_bot.services.games.prize import label_of, prize_label, prize_name
from shop_bot.services.games.roll import GEM_BUCKETS, pick_prize
from shop_bot.services.games.scenarios import EMPTY, TRY1, VIDEO, prize_for
from shop_bot.services.i18n import using
from tests.unit.test_games_play import _setup
from tests.unit.test_games_roll import seeded

DEFAULTS = Caps(week_videos=1, day_tries=3, week_budget=20)


def _prize(n: int, videos: int = 0, tries: int = 0, discount: int = 0, weight: int = 10, **more):
    return GamePrize(
        id=n,
        tier_id=1,
        videos_count=videos,
        tries_count=tries,
        discount_pct=discount,
        weight=weight,
        paid_weight=more.get("paid", weight),
        title=more.get("title"),
        titles={},
    )


# the wheel as it is planned: a discount stands before «Пусто» to show it is never taken for it
WHEEL = [
    _prize(1, discount=25, weight=8),
    _prize(2, weight=28),
    _prize(3, videos=1, weight=5),
    _prize(4, tries=1, weight=50),
    _prize(5, tries=3, weight=5),
    _prize(6, discount=50, weight=3, paid=1),
    _prize(7, videos=5, weight=1),
]


def test_a_discount_is_not_the_empty_prize() -> None:
    assert [p.empty for p in WHEEL] == [False, True, False, False, False, False, False]


def test_what_a_limit_takes_goes_to_the_empty_prize_and_a_discount_keeps_its_weight() -> None:
    fresh = odds(WHEEL, Standing("free"), DEFAULTS)
    assert fresh.weights == (8, 29, 5, 50, 5, 3, 0)  # 5 videos are over 1 a week
    won_a_video = odds(WHEEL, Standing("bonus", videos_week=1), DEFAULTS)
    assert won_a_video.weights == (8, 34, 0, 50, 5, 3, 0)
    everything = odds(WHEEL, Standing("free", 1, 3, 20), DEFAULTS)
    assert everything.weights == (8, 89, 0, 0, 0, 3, 0)  # no limit is about discounts


def test_a_bought_try_draws_a_discount_by_its_own_weight_and_five_videos_too() -> None:
    assert odds(WHEEL, Standing("bought", 9, 9, 99), DEFAULTS).weights == (8, 28, 5, 50, 5, 1, 1)


def test_with_nothing_left_to_draw_the_empty_prize_comes_out_not_a_discount() -> None:
    assert pick_prize(WHEEL, seeded(1), [0] * len(WHEEL)).id == 2
    with pytest.raises(ValueError, match="no prize"):
        pick_prize([WHEEL[0], WHEEL[2]], seeded(1), [0, 0])


def test_a_discount_does_not_move_the_colours_of_the_other_prizes() -> None:
    plain = [p for p in WHEEL if not p.discount_pct]
    before, after = Pool(plain, plain), Pool(WHEEL, WHEEL)
    assert after.ranks() == before.ranks()
    assert all(after.place(p) == before.place(p) for p in plain)
    assert after.place(WHEEL[0]) == (1, GEM_BUCKETS)  # 25%: rare
    assert after.place(WHEEL[5]) == (2, GEM_BUCKETS)  # 50%: epic


def test_a_scenario_never_takes_a_discount_for_a_step() -> None:
    assert prize_for(WHEEL, EMPTY) is WHEEL[1]
    assert prize_for(WHEEL, TRY1) is WHEEL[3]
    assert prize_for(WHEEL, VIDEO) is WHEEL[2]
    assert prize_for([WHEEL[0], WHEEL[5]], EMPTY) is None


def test_the_names_of_a_discount_prize() -> None:
    assert prize_name(0, 0, 25) == "Скидка 25%"
    assert label_of(WHEEL[5]) == "Скидка 50%"
    assert prize_label(0, "Супер", {"en": "Super"}, 0, 25) == "Супер"
    with using("en"):
        assert prize_name(0, 0, 25) == "25% discount"
        assert prize_label(0, "Супер", {"en": "Super"}, 0, 25) == "Super"
    with using("tr"):
        assert prize_name(0, 0, 50) == "%50 indirim"


def test_the_admin_types_and_reads_a_discount() -> None:
    assert parse_prize("скидка 25") == (0, 0, 25)
    assert parse_prize(" Скидка 30% ") == (0, 0, 30) and parse_prize("50%") == (0, 0, 50)
    assert parse_prize("5") == (5, 0, 0) and parse_prize("попытка") == (0, 1, 0)
    for wrong in ("скидка 0", "скидка 95", "100%", "скидка"):
        with pytest.raises(Notice):
            parse_prize(wrong)
    assert videos_word(0, 0, 25) == "скидка 25%"
    assert prize_line(0, 8, 100, None, 0, True, 25) == "Скидка 25% · вес 8 · 8.0%"
    assert prize_line(0, 8, 100, "Супер", 0, True, 25) == "Супер (скидка 25%) · вес 8 · 8.0%"
    assert prize_icons(0, 0, 25) == "🏷 25%" and prize_icons(0, 0) == "❌"


async def test_the_editor_makes_a_prize_a_discount_and_back(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((2, 1), (0, 5)))
    prize = await editor.add_prize(uow, 0, 8, discount=25)
    assert (prize.videos_count, prize.tries_count, prize.discount_pct) == (0, 0, 25)
    assert prize.paid_weight == 8
    await editor.edit_prize(uow, prize, weight=3, paid_weight=1)
    assert (prize.discount_pct, prize.weight, prize.paid_weight) == (25, 3, 1)
    await editor.edit_prize(uow, prize, discount=50)
    assert prize.discount_pct == 50
    await editor.edit_prize(uow, prize, tries=1)  # another kind alone: the discount goes
    assert (prize.tries_count, prize.discount_pct) == (1, 0)
    await editor.edit_prize(uow, prize, discount=10)
    await editor.edit_prize(uow, prize, videos=0, tries=0, discount=0)  # «0»: empty
    assert prize.empty
    moved = [p.id for p in await uow.games.prizes(tier_id)]
    assert prize.id in moved


@pytest.mark.parametrize(
    ("videos", "tries", "discount", "said"),
    [
        (1, 0, 25, prize_rules.ONE_KIND),
        (0, 1, 25, prize_rules.ONE_KIND),
        (0, 0, 91, prize_rules.DISCOUNT_RANGE),
        (0, 0, 100, prize_rules.DISCOUNT_RANGE),
    ],
)
async def test_the_editor_refuses_two_kinds_and_a_percent_out_of_range(
    uow: Uow, videos: int, tries: int, discount: int, said: str
) -> None:
    game_id, tier_id = await _setup(uow)
    with pytest.raises(Notice, match=said[:20]):
        await editor.add_prize(uow, videos, 5, tries=tries, discount=discount)
    [only] = await uow.games.prizes(tier_id)
    with pytest.raises(Notice, match=said[:20]):
        await editor.edit_prize(uow, only, videos=videos, tries=tries, discount=discount)
    assert (only.videos_count, only.discount_pct) == (2, 0)


async def test_an_enabled_game_keeps_its_empty_prize_and_its_videos(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((2, 1), (0, 5)))
    video, empty = await uow.games.prizes(tier_id)
    with pytest.raises(Notice, match="пустой приз"):
        await editor.edit_prize(uow, empty, discount=25)
    with pytest.raises(Notice, match="приз с видео"):
        await editor.edit_prize(uow, video, discount=25)
    assert (empty.discount_pct, video.discount_pct) == (0, 0)


def test_the_admin_types_a_coupon_apart_from_the_chests() -> None:
    assert parse_prize("купон 25") == (0, 0, 25) and coupon_asked(" Купон 25")
    assert not coupon_asked("скидка 25") and not coupon_asked("25%")
    assert videos_word(0, 0, 25, coupon=True) == "купон 25%"
    assert prize_line(0, 8, 100, None, 0, True, 25, coupon=True) == "Купон 25% · вес 8 · 8.0%"
    with using("ru"):
        assert prize_name(0, 0, 25, coupon=True) == "Купон 25%"


async def test_a_coupon_and_the_chests_of_one_percent_are_two_sectors(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((2, 1), (0, 5)))
    chests = await editor.add_prize(uow, 0, 8, discount=25)
    coupon = await editor.add_prize(uow, 0, 4, discount=25, coupon=True)
    assert (chests.coupon, coupon.coupon) == (False, True)
    groups = sector_groups(await uow.games.prizes(tier_id))
    assert [g[0].id for g in groups if g[0].discount_pct] == [chests.id, coupon.id]
    await editor.edit_prize(uow, chests, coupon=True)  # the chests become a coupon
    assert chests.coupon is True
    await editor.edit_prize(uow, chests, tries=1)  # no discount, no coupon
    assert (chests.coupon, chests.discount_pct) == (False, 0)
    plain = await editor.add_prize(uow, 0, 3, coupon=True)  # a coupon of nothing is no coupon
    assert plain.coupon is False
