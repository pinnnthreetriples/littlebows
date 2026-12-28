"""The games' services behind «🍀 Зона удачи»: the refusals and the races that no screen reaches
by pressing a button."""

import asyncio
import re
from datetime import UTC, datetime, timedelta
from typing import Any, cast

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import deck, deliver
from shop_bot.services.games import play as play_module
from shop_bot.services.games import withdraw as withdraw_module
from shop_bot.services.games.chest_rest import GONE_NOW, choose
from shop_bot.services.games.economics import check_rtp, paid_rtp
from shop_bot.services.games.play import play
from shop_bot.services.games.spend import NoStars, NoTries
from shop_bot.services.i18n import t
from tests.limits_off import set_enabled
from tests.unit.test_games_play import LINKS, NOW, USER, _setup
from tests.unit.test_games_roll import seeded
from tests.unit.test_scenarios_play import setup as scenario_setup


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _spent_free_try(uow: Uow, game_id: int) -> None:
    await play(uow, USER, game_id, "free", NOW, seeded(11), tz=UTC)


async def test_a_request_id_of_another_player_is_refused(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    uow.add(User(id=USER + 1))
    await uow.commit()
    await play(uow, USER, game_id, "mine", NOW, seeded(11), tz=UTC)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER + 1, game_id, "mine", NOW, seeded(11), tz=UTC)


async def test_stars_taken_by_a_parallel_play_leave_no_stars_for_this_one(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, _ = await _setup(uow)
    await _spent_free_try(uow, game_id)
    user = await uow.users.get(USER)
    assert user is not None
    user.game_stars = 1000
    await uow.commit()

    async def taken(*_args: Any, **_kwargs: Any) -> None:
        return None

    monkeypatch.setattr(uow.wallet, "change", taken)
    with pytest.raises(NoStars):
        await play(uow, USER, game_id, "paid", NOW, seeded(11), tz=UTC, pay="stars")


async def test_a_try_taken_by_a_parallel_play_leaves_none_for_this_one(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, _ = await _setup(uow, tries=1)
    await _spent_free_try(uow, game_id)

    async def taken(*_args: Any, **_kwargs: Any) -> None:
        return None

    monkeypatch.setattr(uow.users, "take_try", taken)
    with pytest.raises(NoTries):
        await play(uow, USER, game_id, "second", NOW, seeded(11), tz=UTC)


async def test_the_newbies_scenario_stops_when_the_owner_switches_it_off(uow: Uow) -> None:
    await scenario_setup(uow)
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    await play(uow, USER, wheel.id, "a", NOW, seeded(1), tz=UTC)
    run = await uow.scenarios.run_of(USER)
    assert run is not None and run.step == 1
    for scenario in await uow.scenarios.scenarios():
        await set_enabled(uow, scenario.id, False)
    await uow.commit()
    await play(uow, USER, wheel.id, "b", NOW + timedelta(days=1), seeded(2), tz=UTC)
    run = await uow.scenarios.run_of(USER)
    assert run is not None and run.step == 1


async def test_the_chest_of_a_missing_play_is_gone(uow: Uow) -> None:
    uow.add(User(id=USER))
    await uow.commit()
    with pytest.raises(Notice, match=re.escape(t(GONE_NOW))):
        await choose(uow, USER, 999_999, "rest", [], 6, NOW)


async def test_a_deck_settled_meanwhile_is_left_alone(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    row = GamePlay(
        user_id=USER, game_id=game_id, tier_id=tier_id, videos_count=1, request_id="sold",
        free=True, source="free", deck_sold=0, deck_kept=1,
    )  # fmt: skip
    uow.add(row)
    await uow.commit()
    assert await deck._settle_one(uow, row.id, datetime.now(UTC).replace(tzinfo=None)) is None


async def test_a_prize_that_cannot_be_sent_is_logged_not_raised(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*_args: Any) -> None:
        raise OSError("disk")

    monkeypatch.setattr(deliver, "_send", broken)
    await deliver.send_prize(cast("Bot", None), sessionmaker, 1)


async def test_the_rtp_of_a_free_spin_price_is_unknown_and_no_sectors_means_no_check(
    uow: Uow,
) -> None:
    tier = await uow.games.main_tier()
    prizes = await uow.games.prizes(tier.id)
    assert paid_rtp(prizes, [(1, 1)], 0) is None
    check_rtp(prizes, [], 10)


async def test_stars_that_cannot_be_taken_out_any_more_are_below_the_minimum(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    uow.add(User(id=USER, game_stars=5, game_stars_out=5))
    await uow.settings.set("withdraw_require_deposit", "0")
    await uow.settings.set("withdraw_wager_x", "0")
    await uow.commit()

    async def ready(*_args: Any) -> dict[str, Any]:
        return {"state": "ready", "min": 1}

    async def taken(*_args: Any, **_kwargs: Any) -> None:
        return None

    monkeypatch.setattr(withdraw_module, "withdraw_json", ready)
    monkeypatch.setattr(uow.wallet, "change", taken)
    with pytest.raises(withdraw_module.BelowMin):
        await withdraw_module.withdraw(
            uow, cast("Bot", None), cast("Settings", None), USER, "w1", NOW
        )


__all__ = ["LINKS"]
