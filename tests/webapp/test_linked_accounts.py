"""New accounts from one IP and device: one message to the admins, its answers, the withdrawal's card."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.methods import GetMe
from aiohttp.test_utils import TestClient
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.antifraud import UserSignal
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.linked import DIFFERENT, FRAUD
from shop_bot.repos.uow import Uow
from shop_bot.services.games import linked
from shop_bot.services.games.pay_out import pay_out
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp import middleware
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import ADMIN, auth, open_game

HOME = ("ip-home", "phone-a")


async def _accounts(
    maker: async_sessionmaker, ids: range | list[int], pair: tuple[str, str], days: float = 0
) -> None:
    async with maker() as session:
        for user_id in ids:
            if await session.get(User, user_id) is None:
                made = utc_now() - timedelta(days=days)
                session.add(User(id=user_id, username=f"u{user_id}", created_at=made))
                await session.flush()
            session.add(UserSignal(user_id=user_id, ip_hash=pair[0], ua_hash=pair[1]))
        await session.commit()


async def _announce(maker: async_sessionmaker, bot: Bot, config: Settings) -> int:
    async with maker() as session:
        return await linked.announce(Uow(session), bot, config)


async def _decide(maker: async_sessionmaker, group_id: int, verdict: str) -> bool:
    async with maker() as session:
        uow = Uow(session)
        done = await uow.linked.decide(group_id, verdict)
        await uow.commit()
        return done


def _sent(bot: Bot) -> list:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if type(c).__name__ == "SendMessage"]


async def test_a_group_is_told_once_with_what_it_got(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _accounts(sessionmaker, [1, 2, 3], HOME)
    async with sessionmaker() as session:
        session.add(StarMove(user_id=2, amount=70, kind="win", ref=1))
        session.add(StarMove(user_id=2, amount=-20, kind="spin", ref=1))
        await session.commit()
    assert await _announce(sessionmaker, bot, config) == 1
    [message] = _sent(bot)
    assert message.chat_id == ADMIN
    assert "Аккаунтов: 3 · видео: 0 · выиграно ⭐ 70" in message.text
    assert "@u2 (id 2) — видео: 0, выиграл ⭐ 70" in message.text
    labels = [b.text for row in message.reply_markup.inline_keyboard for b in row]
    assert labels == ["👥 Это разные люди", "⛔ Накрутка — заблокировать всех"]
    assert await _announce(sessionmaker, bot, config) == 0
    # the same accounts seen through another address are the same group
    await _accounts(sessionmaker, [1, 2, 3], ("ip-mobile", "phone-a"))
    assert await _announce(sessionmaker, bot, config) == 0
    async with sessionmaker() as session:
        assert not any(u.banned for u in [await session.get(User, i) for i in (1, 2, 3)] if u)


async def test_a_farm_seen_through_two_addresses_at_once_is_one_message(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _accounts(sessionmaker, [1, 2, 3, 4], HOME)
    await _accounts(sessionmaker, [1, 2, 3], ("ip-mobile", "phone-a"))
    assert await _announce(sessionmaker, bot, config) == 1
    assert "Аккаунтов: 4" in _sent(bot)[0].text


async def test_who_does_not_make_a_group(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _accounts(sessionmaker, [1, 2], HOME)
    await _accounts(sessionmaker, [3], ("ip-home", "phone-b"))  # only the address is the same
    await _accounts(sessionmaker, [4], ("ip-other", "phone-a"))  # only the device is
    await _accounts(sessionmaker, [5], HOME, days=2)  # not new
    await _accounts(sessionmaker, [ADMIN], HOME)
    await _accounts(sessionmaker, [6], HOME)
    await _accounts(sessionmaker, [11, 12, 13], ("", "phone-a"))  # the address is not known
    async with sessionmaker() as session:
        await Uow(session).users.set_banned(6, True)
        await session.commit()
    assert await _announce(sessionmaker, bot, config) == 0
    assert _sent(bot) == []


async def test_different_people_are_not_told_about_again_but_a_new_wave_of_fraud_is(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    cafe = ("ip-cafe", "phone-c")
    await _accounts(sessionmaker, [1, 2, 3], HOME)
    assert await _announce(sessionmaker, bot, config) == 1
    await _accounts(sessionmaker, [21, 22, 23], cafe)
    assert await _announce(sessionmaker, bot, config) == 1
    assert await _decide(sessionmaker, 1, FRAUD) and await _decide(sessionmaker, 2, DIFFERENT)
    assert not await _decide(sessionmaker, 2, FRAUD)  # answered already
    await _accounts(sessionmaker, [4, 5, 6], HOME)
    await _accounts(sessionmaker, [24, 25, 26], cafe)
    assert await _announce(sessionmaker, bot, config) == 1
    assert "@u4" in _sent(bot)[-1].text and "@u1 " not in _sent(bot)[-1].text


async def test_a_message_nobody_got_is_sent_at_the_next_tick(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _accounts(sessionmaker, [1, 2, 3], HOME)

    async def down(*_args: object, **_kwargs: object) -> None:
        raise TelegramAPIError(method=GetMe(), message="down")

    with monkeypatch.context() as patch:
        patch.setattr(Bot, "send_message", down)
        assert await _announce(sessionmaker, bot, config) == 0
    assert await _announce(sessionmaker, bot, config) == 1


async def test_a_long_group_fits_one_message(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _accounts(sessionmaker, range(1, 61), HOME)
    assert await _announce(sessionmaker, bot, config) == 1
    [message] = _sent(bot)
    assert "Аккаунтов: 60" in message.text and "…и ещё 40" in message.text
    assert len(message.text) < 4096


@pytest.mark.usefixtures("new_game_on")
async def test_the_signals_the_game_records_make_the_group(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    middleware._SIGNAL_SEEN.clear()
    await open_game(sessionmaker)
    phone = {"CF-Connecting-IP": "203.0.113.42", "User-Agent": "TelegramAndroid/11.0"}
    for user_id in (31, 32, 33):
        assert (await web.get("/api/state", headers={**auth(user_id), **phone})).status == 200
    assert await _announce(sessionmaker, bot, config) == 1
    assert all(f"id {i}" in _sent(bot)[0].text for i in (31, 32, 33))


async def test_the_withdrawal_card_lists_the_linked_accounts(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _accounts(sessionmaker, [1, 2], HOME)
    await _accounts(sessionmaker, [3], HOME, days=90)  # the card shows the old ones too
    await _accounts(sessionmaker, [4], ("ip-other", "phone-z"))
    async with sessionmaker() as session:
        session.add(Payout(user_id=3, amount=500, status="sent", request_id="linked-pay-1"))
        await session.commit()
        await pay_out(Uow(session), bot, config, 1, 600, "linked-pay-2")
        await pay_out(Uow(session), bot, config, 4, 600, "linked-pay-3")
    with_links, alone = (m.text for m in _sent(bot))
    listed = with_links.split("👥 Связанные аккаунты:\n")[1].splitlines()
    assert listed == [
        "• @u3 (id 3) — видео: 0, выиграл ⭐ 0 · уже выводил",
        "• @u2 (id 2) — видео: 0, выиграл ⭐ 0",
    ]
    assert "Связанные аккаунты" not in alone


async def test_the_migration_adds_and_drops_the_tables(tmp_path: Path) -> None:
    db = tmp_path / "linked.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")

    def tables() -> set[str]:
        with closing(sqlite3.connect(db)) as conn:
            rows = conn.execute("SELECT name FROM sqlite_master WHERE name LIKE 'linked_%'")
            return {name for (name,) in rows}

    await asyncio.to_thread(command.upgrade, config, "zr1linked")
    assert tables() == {"linked_groups", "linked_members"}
    await asyncio.to_thread(command.downgrade, config, "zq1giftstarsout")
    assert tables() == set()


async def test_only_the_main_admin_gets_the_buttons(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=ADMIN + 1, username="helper"))
        await uow.flush()
        await uow.admins.add(ADMIN + 1, ADMIN)
        await uow.commit()
    await _accounts(sessionmaker, [1, 2, 3], HOME)
    assert await _announce(sessionmaker, bot, config) == 1
    main, helper = _sent(bot)
    assert main.chat_id == ADMIN and main.reply_markup is not None
    assert helper.chat_id == ADMIN + 1 and helper.reply_markup is None
    assert linked.OTHERS in helper.text and linked.OTHERS not in main.text
