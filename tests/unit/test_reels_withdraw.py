"""A star win in «Барабаны» starts the withdrawal's window: its players may never have a key."""

import asyncio
from datetime import timedelta
from typing import Any, cast

import pytest
from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import withdraw as withdrawal
from shop_bot.services.games.reels import spin as spin_module
from tests.reels_setup import NOW, USER, player, prize, run, setup, written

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
