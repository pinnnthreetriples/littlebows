"""Withdrawal analytics use the authenticated player's balance and the committed payout."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot import analytics
from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games import withdraw
from shop_bot.services.lifetime import utc_now
from tests.analytics_capture import SALT, Recorder
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.withdraw_helpers import deposit, give, state, take, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")
OPEN = "/api/state?open=withdraw"


@pytest.mark.parametrize(
    ("stars", "paid", "reason", "left", "tries"),
    [
        (499, False, "below_min", 0, 0),
        (600, False, "deposit_required", 1000, 40),
        (1200, True, "wager_required", 400, 16),
    ],
)
async def test_only_explicit_open_and_refusal_count(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    analytics_events: Recorder,
    monkeypatch: pytest.MonkeyPatch,
    stars: int,
    paid: bool,
    reason: str,
    left: int,
    tries: int,
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=stars)
    if paid:
        await deposit(sessionmaker, wager=600)
    await state(web)
    await state(web)
    assert (await web.get("/api/withdraw?request_id=unknown-01", headers=auth())).status == 200
    assert not analytics_events.events
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 3.0)
    for _ in range(2):
        assert (await web.get(OPEN + "&stars_out=42&reason=other", headers=auth())).status == 200
    assert analytics_events.names() == ["withdraw_blocked"]
    response = await take(web)
    assert response.status == 400 and (await response.json())["error"] == reason
    assert analytics_events.names() == ["withdraw_blocked"] * 2
    for event in analytics_events.events:
        assert event["distinct_id"] == anon_id(SALT, PLAYER)
        assert event["properties"] == {
            "source": "server",
            "reason": reason,
            "stars_out": stars,
            "wager_left": left,
            "wager_tries": tries,
        }


@pytest.mark.parametrize(("stars", "tries", "gates"), [(1200, 4, True), (700, 0, False)])
async def test_new_request_only(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    analytics_events: Recorder,
    stars: int,
    tries: int,
    gates: bool,
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=stars + 20, out=stars, tries=(2, tries))
    await deposit(sessionmaker, stars=55, wager=1400)
    if not gates:
        async with sessionmaker() as session:
            uow = Uow(session)
            await uow.settings.set("withdraw_require_deposit", "0")
            await uow.settings.set("withdraw_wager_x", "0")
            await uow.commit()
    assert (await web.get(OPEN, headers=auth())).status == 200
    for _ in range(2):
        response = await take(web)
        assert response.status == 200 and (await response.json())["amount"] == 700
    if stars == 700:
        assert (await web.get(OPEN, headers=auth())).status == 200  # pending only
    assert "withdraw_blocked" not in analytics_events.names()
    [event] = [e for e in analytics_events.events if e["event"] == "withdraw_requested"]
    assert event["distinct_id"] == anon_id(SALT, PLAYER)
    assert event["properties"] == {
        "source": "server",
        "amount": 700,
        "remainder": stars - 700,
        "partial": stars > 700,
        "tries_left": tries,
        "deposited": 55,
    }


async def test_rollback_discards_request(
    sessionmaker: async_sessionmaker,
    analytics_events: Recorder,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fail(*args: object) -> None:
        raise RuntimeError("payout failed")

    await open_game(sessionmaker)
    await give(sessionmaker, stars=700)
    await deposit(sessionmaker, wager=1400)
    monkeypatch.setattr(withdraw, "pay_out", fail)
    async with sessionmaker() as session:
        uow = Uow(session)
        with pytest.raises(RuntimeError, match="payout failed"):
            await withdraw.withdraw(uow, bot, config, PLAYER, "rollback-01", utc_now())
        await uow.commit()
    assert not analytics_events.events
    assert (await user_row(sessionmaker)).game_stars_out == 700


async def test_admin_never_sends_withdrawal_events(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    analytics_events: Recorder,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(analytics.STATE, "config", config)
    config.admin_cache.ids = frozenset({PLAYER})
    await open_game(sessionmaker)
    assert (await take(web)).status == 400
    await give(sessionmaker, stars=700)
    await deposit(sessionmaker, wager=1400)
    assert (await take(web)).status == 200
    assert not analytics_events.events
