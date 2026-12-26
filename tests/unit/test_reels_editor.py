"""The rules of editing «Барабаны»: each refusal, and that a refusal writes nothing. The gears are
off here; what they add to the rules is in test_reels_guard.py."""

from typing import Any

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor as games_editor
from shop_bot.services.games.reels import editor, gears
from shop_bot.services.games.room_editor import save_room_wheel
from tests.reels_setup import no_prizes

PRICE = 25


@pytest.fixture(autouse=True)
async def _room(uow: Uow) -> None:
    """A key of the secret room wins 5 stars on average, a try costs 25."""
    await no_prizes(uow)
    await uow.wallet.set_sectors([(0, 1), (10, 1)])
    await uow.settings.set("game_try_price_stars", str(PRICE))
    await uow.settings.set(gears.SWITCH, "0")
    await uow.commit()


async def snapshot(uow: Uow) -> tuple[list[tuple[Any, ...]], str]:
    await uow.flush()
    prizes = [tuple(getattr(p, f) for f in editor.FIELDS) for p in await uow.reels.prizes.all()]
    return prizes, await uow.settings.get("reels_enabled")


async def refused(uow: Uow, match: str, action: Any) -> None:
    before = await snapshot(uow)
    with pytest.raises(Notice, match=match):
        await action
    assert await snapshot(uow) == before
    assert not uow.session.new and not uow.session.dirty


def stars(uow: Uow, amount: int = 5, paid_weight: int = 1, **kwargs: Any) -> Any:
    values = {"symbol": "s1", "weight": 1} | kwargs
    return editor.add_prize(uow, "stars", amount, paid_weight=paid_weight, **values)


def empty(uow: Uow, weight: int = 10, paid_weight: int = 10) -> Any:
    return editor.add_prize(uow, "empty", weight=weight, paid_weight=paid_weight)


@pytest.mark.parametrize(
    ("kind", "values", "match"),
    [
        ("gift", {"amount": 1, "symbol": "s1"}, "вида приза нет"),
        ("stars", {"amount": 1, "symbol": "cat"}, "выберите картинку"),
        ("stars", {"amount": 1, "symbol": None}, "выберите картинку"),
        ("stars", {"amount": 1, "symbol": "s1", "length": 2}, "выберите картинку"),
        ("stars", {"amount": 1, "symbol": "s1", "rows": 3}, "выберите картинку"),
        ("stars", {"amount": 0, "symbol": "s1"}, "от 1 до 100000"),
        ("stars", {"amount": 100_001, "symbol": "s1"}, "от 1 до 100000"),
        ("videos", {"amount": 101, "symbol": "s1"}, "от 1 до 100"),
        ("tries", {"amount": 101, "symbol": "s1"}, "от 1 до 100"),
        ("discount", {"amount": 91, "symbol": "s1"}, "от 1 до 90"),
        ("coupon", {"amount": 0, "symbol": "s1"}, "от 1 до 90"),
        ("empty", {"symbol": "s1"}, "нет картинки"),
        ("empty", {"amount": 1}, "нет картинки"),
        ("empty", {"weight": -1}, "Вес"),
        ("empty", {"paid_weight": 1_000_001}, "Вес"),
    ],
)
async def test_a_wrong_prize_is_refused(
    uow: Uow, kind: str, values: dict[str, Any], match: str
) -> None:
    await refused(uow, match, editor.add_prize(uow, kind, **values))


async def test_one_empty_and_one_prize_per_line(uow: Uow) -> None:
    await empty(uow)
    await stars(uow)
    await refused(uow, "уже есть", empty(uow))
    await refused(uow, "уже занята", stars(uow, 1))
    other = await stars(uow, 1, length=4)
    await stars(uow, 1, rows=2)
    await refused(uow, "уже занята", editor.edit_prize(uow, other, length=3))


async def test_a_return_above_the_limit_is_refused_by_its_number(uow: Uow) -> None:
    await empty(uow, paid_weight=1)
    await refused(uow, r"200\.0%", stars(uow, 100))
    await refused(uow, r"78\.0%", stars(uow, 39))
    prize = await stars(
        uow, 38
    )  # 19 stars of 25: 76%, and 84% of the 22.5 a try of the big pack costs
    await refused(uow, "76%.*дешевле на 10%.*85%", editor.edit_prize(uow, prize, amount=39))
    blank = (await uow.reels.prizes.all())[0]
    await refused(uow, "76%", editor.delete_prize(uow, blank))
    await refused(uow, "76%", editor.edit_prize(uow, blank, paid_weight=0))


async def test_videos_are_counted_at_the_rooms_average(uow: Uow) -> None:
    await empty(uow, paid_weight=0)
    await editor.add_prize(uow, "videos", 3, "s2", weight=1, paid_weight=1)  # 15 of 25
    await refused(uow, r"90\.0%", editor.add_prize(uow, "videos", 6, "s6", weight=1, paid_weight=1))


@pytest.mark.parametrize(
    ("weight", "paid_weight", "whose"), [(0, 1, "купленные"), (1, 0, "попытки даром")]
)
async def test_tries_that_never_end_are_refused(
    uow: Uow, weight: int, paid_weight: int, whose: str
) -> None:
    await empty(uow, weight=1, paid_weight=1)
    action = editor.add_prize(uow, "tries", 2, "s3", weight=weight, paid_weight=paid_weight)
    await refused(uow, rf"1\.00 попытки \({whose}", action)


async def test_a_table_already_too_generous_may_only_come_down(uow: Uow) -> None:
    await empty(uow, paid_weight=1)
    prize = await stars(uow, 30)
    await uow.settings.set("game_try_price_stars", "5")  # changed in the wheel's editor
    await refused(uow, "76%", editor.edit_prize(uow, prize, amount=31))
    await refused(uow, "76%", editor.set_switch(uow, True))
    await editor.edit_prize(uow, prize, amount=20)
    assert prize.amount == 20


async def test_turning_on_needs_an_empty_prize_and_wins_for_both_tries(uow: Uow) -> None:
    await refused(uow, "Пусто", editor.set_switch(uow, True))
    await empty(uow)
    await refused(uow, "выигрыш", editor.set_switch(uow, True))
    win = await stars(uow, paid_weight=0)
    await refused(uow, "выигрыш", editor.set_switch(uow, True))
    await editor.edit_prize(uow, win, paid_weight=1)
    await editor.set_switch(uow, True)
    assert await uow.settings.get("reels_enabled") == "1"
    blank = (await uow.reels.prizes.all())[0]
    await refused(uow, "Пусто", editor.delete_prize(uow, blank))
    await refused(uow, "выигрыш", editor.delete_prize(uow, win))
    await refused(uow, "выигрыш", editor.edit_prize(uow, win, weight=0))
    await editor.set_switch(uow, False)
    await editor.delete_prize(uow, win)
    assert [p.kind for p in await uow.reels.prizes.all()] == ["empty"]


@pytest.mark.parametrize("key", list(editor.SETTINGS))
async def test_settings_keep_their_ranges(uow: Uow, key: str) -> None:
    low, high = editor.SETTINGS[key]
    for value in (low, high):
        await editor.set_setting(uow, key, value)
        assert await uow.settings.get_int(key) == value
    for value in (low - 1, high + 1):
        with pytest.raises(Notice, match="целое число"):
            await editor.set_setting(uow, key, value)
    assert await uow.settings.get_int(key) == high


async def test_an_unknown_setting_or_prize_is_refused(uow: Uow) -> None:
    with pytest.raises(Notice, match="Такой настройки нет"):
        await editor.set_setting(uow, "game_try_price_stars", 1)
    with pytest.raises(Notice, match="Приз не найден"):
        await editor.prize_of(uow, 5)


async def test_a_working_game_keeps_a_small_win_for_bought_tries(uow: Uow) -> None:
    """With nothing in the fund a big prize is closed: bought spins would all be refused."""
    await uow.settings.set("reels_big_stars", "500")
    await empty(uow, weight=10_000, paid_weight=10_000)
    big = await stars(uow, 500)
    await refused(uow, "некрупный", editor.set_switch(uow, True))
    small = await stars(uow, 400, symbol="s2")
    await editor.set_switch(uow, True)
    await refused(uow, "некрупный", editor.edit_prize(uow, small, amount=500))
    await refused(uow, "некрупный", editor.set_setting(uow, "reels_big_stars", 400))
    assert await uow.settings.get_int("reels_big_stars") == 500
    await editor.set_setting(uow, "reels_big_stars", 401)
    await editor.set_setting(uow, "reels_big_stars", 0)  # none is big
    await editor.delete_prize(uow, small)
    assert await uow.reels.prizes.all() != [] and big.amount == 500


async def _videos_game(uow: Uow, enabled: bool = True) -> None:
    """Each bought spin pays 4 videos in half of the cases: 10 stars of 25."""
    await empty(uow, weight=10, paid_weight=1)
    await editor.add_prize(uow, "videos", 4, "s2", weight=1, paid_weight=1)
    await editor.set_switch(uow, enabled)


async def test_a_price_that_makes_the_reels_too_generous_is_refused(uow: Uow) -> None:
    await _videos_game(uow)
    with pytest.raises(Notice, match=r"Барабанах.*100\.0%"):
        await games_editor.set_try_price(uow, stars=10)
    assert await uow.settings.get_int("game_try_price_stars") == PRICE
    await games_editor.set_try_price(uow, stars=17)  # 59%
    await editor.set_switch(uow, False)
    await games_editor.set_try_price(uow, stars=10)  # a game that is off is judged when turned on
    await uow.settings.set("reels_enabled", "1")
    await games_editor.set_try_price(uow, stars=11)  # still over, but coming down


async def test_a_room_wheel_that_makes_the_reels_too_generous_is_refused(uow: Uow) -> None:
    await _videos_game(uow)
    with pytest.raises(Notice, match="Барабанах"):
        await save_room_wheel(uow, [(0, 1), (30, 1)], None, None)
    assert [s.stars for s in await uow.wallet.sectors()] == [0, 10]
    await save_room_wheel(uow, [(0, 1), (14, 1)], None, None)
    assert [s.stars for s in await uow.wallet.sectors()] == [0, 14]
