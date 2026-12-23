"""A star win in «Барабаны» starts the withdrawal's window (its players may never have a key), and
what `withdraw_wager_max` lets a big win be taken out for."""

import asyncio
from datetime import timedelta
from typing import Any, cast

import pytest
from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services.games import withdraw as withdrawal
from shop_bot.services.games.antifraud import eligibility
from shop_bot.services.games.reels import spin as spin_module
from tests.reels_setup import NOW, USER, player, prize, run, setup, written
from tests.stored_setting import stored

LATER = NOW + timedelta(hours=1)


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _window(uow: Uow) -> tuple[object, bool, bool]:
    user = await player(uow)
    return user.withdraw_started_at, user.withdraw_seen, user.withdraw_notified


async def test_a_star_win_starts_the_window_and_the_next_one_leaves_it(uow: Uow) -> None:
    await setup(uow, prize("stars", 700), game_tries=1)
    user = await player(uow)
    user.withdraw_seen = user.withdraw_notified = True  # left from an earlier window
    await uow.commit()
    await run(uow, "a")
    assert await _window(uow) == (NOW, False, False)
    user = await player(uow)
    user.withdraw_seen = True
    await uow.commit()
    await run(uow, "b", now=LATER)
    assert await _window(uow) == (NOW, True, False)
    assert (await player(uow)).game_stars_out == 1400


@pytest.mark.parametrize("kind", ["tries", "coupon", "videos", "empty"])
async def test_other_prizes_start_no_window(uow: Uow, kind: str) -> None:
    await setup(uow, prize(kind, 0 if kind == "empty" else 2))
    await run(uow, "a")
    assert (await player(uow)).withdraw_started_at is None


async def test_a_failed_spin_leaves_no_window(uow: Uow, monkeypatch: pytest.MonkeyPatch) -> None:
    await setup(uow, prize("stars", 700))

    async def fail() -> None:
        await uow.flush()
        raise RuntimeError("the database is gone")

    monkeypatch.setattr(uow, "commit", fail)
    with pytest.raises(RuntimeError):
        await run(uow, "a")
    assert (await player(uow)).withdraw_started_at is None
    assert await written(uow) == (0, 0, 0, 0)


async def test_a_player_without_a_key_takes_his_win_out_and_the_next_win_starts_anew(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def nobody(*_: object) -> None:
        return None

    monkeypatch.setattr("shop_bot.services.admin_alerts.send", nobody)
    await setup(uow, prize("stars", 700), game_tries=1)
    await uow.settings.set("withdraw_require_deposit", "0")
    await uow.settings.set("withdraw_wager_x", "0")
    await uow.commit()
    await run(uow, "a")
    bot, config = cast(Bot, None), cast(Settings, None)
    then = NOW + timedelta(days=22)
    answer: dict[str, Any] = await withdrawal.withdraw(uow, bot, config, USER, "wd-1", then)
    assert (answer["amount"], answer["withdraw"]["state"]) == (700, "none")
    assert (await player(uow)).game_keys == 0
    await run(uow, "b", now=then)
    assert await _window(uow) == (then, False, False)


async def _history(uow: Uow, *payouts: int, wagered: int = 0) -> None:
    await setup(uow)
    for number, amount in enumerate(payouts):
        uow.add(Payout(user_id=USER, amount=amount, request_id=f"p{number}", status="sent"))
    uow.add(Payout(user_id=USER, amount=9999, request_id="no", status="rejected"))
    if wagered:
        uow.add(StarMove(user_id=USER, amount=-wagered, kind="spin", ref=1))
    await uow.settings.set("withdraw_require_deposit", "0")
    await uow.commit()


@pytest.mark.parametrize(
    ("cap", "left"),
    [
        (None, 11_000),  # the default: today's (5000 + 500) * 2
        ("0", 11_000),
        ("1000", 1000 + 1000 - 1000),  # each payout at most 1000, the earlier one too
        ("20000", 11_000),
        ("-5", 11_000),
        ("much", 11_000),
        ("999999999", 11_000),
    ],
)
async def test_the_bound_counts_for_each_payout(uow: Uow, cap: str | None, left: int) -> None:
    await _history(uow, 5000, wagered=1000 if cap == "1000" else 0)
    if cap is not None:
        await stored(uow, "withdraw_wager_max", cap)
    assert await eligibility(uow, USER, 500) == (False, left)


async def test_the_bound_lets_a_big_first_win_out(uow: Uow) -> None:
    await _history(uow)
    assert await eligibility(uow, USER, 5000) == (False, 10_000)
    await uow.settings.set("withdraw_wager_max", "1500")
    assert await eligibility(uow, USER, 5000) == (False, 1500)
    assert await eligibility(uow, USER, 500) == (False, 1000)  # under the bound: as before
