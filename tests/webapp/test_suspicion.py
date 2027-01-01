"""Refused requests that look like an attack: what is counted and what the admins are told."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout, RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion, throttle
from shop_bot.services.errors import Notice
from shop_bot.services.suspicion import ENOUGH, FOREIGN, TOO_FAST, UNSIGNED
from tests.handlers.harness import RecordingSession
from tests.reels_setup import prize
from tests.webapp.conftest import PLAYER, auth, init_data, open_game
from tests.webapp.reels_helpers import shop, spin

OTHER = PLAYER + 1


async def _report(maker: async_sessionmaker, bot: Bot, config: Settings) -> str:
    """The text the admins got now; empty when there was no message."""
    assert isinstance(bot.session, RecordingSession)
    before = len(bot.session.calls)
    async with maker() as session:
        await suspicion.report(Uow(session), bot, config)
    return "".join(getattr(c, "text", "") or "" for c in bot.session.calls[before:])


@pytest.mark.usefixtures("new_game_on")
async def test_a_foreign_request_id_is_told_at_once_and_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    game_id, tier_id = await open_game(sessionmaker)
    async with sessionmaker() as session:
        session.add(User(id=OTHER, username="other"))
        await session.flush()
        session.add(RoomSpin(user_id=OTHER, request_id="other-spin-1", prize_id=1, stars=1))
        session.add(Payout(user_id=OTHER, amount=500, request_id="other-pay-01"))
        await session.commit()
    play = {"game_id": game_id, "tier_id": tier_id, "request_id": "other-play-1"}
    assert (await web.post("/api/play", headers=auth(OTHER), json=play)).status == 200
    assert suspicion._seen == {}
    for path, body in (
        ("/api/play", play),
        ("/api/room/spin", {"request_id": "other-spin-1"}),
        ("/api/withdraw", {"request_id": "other-pay-01"}),
    ):
        assert (await web.post(path, headers=auth(), json=body)).status == 400
    assert suspicion._seen[(FOREIGN, PLAYER)].count == 3
    text = await _report(sessionmaker, bot, config)
    assert f"id {PLAYER} прислал чужой номер запроса: 3" in text
    suspicion.record(FOREIGN, PLAYER)
    assert await _report(sessionmaker, bot, config) == ""


@pytest.mark.usefixtures("new_game_on")
async def test_a_foreign_spin_of_the_reels_is_counted_too(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await shop(sessionmaker, prize("stars", 5))
    assert (await spin(web, "his-spin-01"))[0] == 200
    assert (await spin(web, "his-spin-01"))[0] == 200  # his own again: an answer that was lost
    assert suspicion._seen == {}
    assert (await spin(web, "his-spin-01", OTHER))[0] == 400
    assert suspicion._seen[(FOREIGN, OTHER)].count == 1


async def test_forged_signatures_are_counted_and_expired_ones_are_not(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    async def ask(header: str) -> None:
        assert (await web.get("/api/state", headers={"Authorization": header})).status == 401

    await ask("")
    await ask(f"tma {init_data(auth_date=1)}")  # signed by Telegram, only too old
    await ask("dcs web.7001.9999999999.nonce.1.forged")  # site sessions are not accepted
    assert suspicion._seen == {}
    for _ in range(ENOUGH[UNSIGNED] - 1):
        await ask(f"tma {init_data()}0")
    assert await _report(sessionmaker, bot, config) == ""
    await ask(f"tma {init_data()}0")
    text = await _report(sessionmaker, bot, config)
    assert f"запросы с поддельной подписью Telegram: {ENOUGH[UNSIGNED]}" in text


async def test_only_many_too_fast_attempts_in_the_game_are_told(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)

    def tap(action: str, times: int) -> None:
        for _ in range(times):
            with pytest.raises(Notice):
                throttle.cooldown(action, PLAYER)

    throttle.cooldown("pay_check", PLAYER)
    tap("pay_check", ENOUGH[TOO_FAST])  # a button of the bot, not the game
    throttle.cooldown("web_reels", PLAYER)
    tap("web_reels", ENOUGH[TOO_FAST])  # the page itself repeats a quick row of spins
    throttle.cooldown("web_play", PLAYER)
    tap("web_play", ENOUGH[TOO_FAST] - 1)
    assert await _report(sessionmaker, bot, config) == ""
    tap("web_play", 1)
    assert "чаще, чем разрешено" in await _report(sessionmaker, bot, config)


def test_counts_are_forgotten_and_told_again_after_the_quiet_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = [0.0]
    monkeypatch.setattr(suspicion.time, "monotonic", lambda: now[0])
    suspicion.record(TOO_FAST, PLAYER)
    suspicion.record(FOREIGN, PLAYER)
    assert suspicion._take_new() == [(FOREIGN, PLAYER, 1)]
    now[0] = suspicion.WINDOW + 1
    suspicion.record(FOREIGN, PLAYER)
    assert suspicion._take_new() == []
    assert (TOO_FAST, PLAYER) not in suspicion._seen
    now[0] = suspicion.QUIET + 1
    suspicion.record(FOREIGN, PLAYER)
    assert suspicion._take_new() == [(FOREIGN, PLAYER, 1)]


async def test_a_long_report_is_cut(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    for user_id in range(1, suspicion.SHOWN + 4):
        suspicion.record(FOREIGN, user_id)
    assert "…и ещё 3" in await _report(sessionmaker, bot, config)
