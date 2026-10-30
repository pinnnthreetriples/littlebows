"""OrbChain is gone: no button for it, and the old "crypto" top-up rows are harmless history."""

import pytest
import respx
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Button
from shop_bot.db.models.shop import TopUp, User
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.user.invoice import expired_screen
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _add_legacy(maker: async_sessionmaker, status: str) -> int:
    async with maker() as session:
        session.add(User(id=USER_ID, balance_cents=0))
        topup = TopUp(
            user_id=USER_ID, method="crypto", amount_cents=500, status=status, external_id="orb:t1"
        )
        session.add(topup)
        await session.commit()
        return topup.id


async def test_fresh_topup_screen_has_no_crypto_button(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    assert not any("Криптовалюта" in b for b in client.buttons())
    assert {"🤖 CryptoBot", "⭐ Звёзды", "🏦 СБП"} <= set(client.buttons())
    async with sessionmaker() as session:
        actions = (await session.scalars(select(Button.action))).all()
    assert "sys:topup_crypto" not in actions


@respx.mock
async def test_poller_ignores_legacy_crypto_rows(bot: Bot, sessionmaker, config: Settings) -> None:
    fake = FakeCryptoBot()
    topup_ids = [await _add_legacy(sessionmaker, "failed")]
    async with sessionmaker() as session:  # even an unfinished one is left alone, not polled
        pending = TopUp(user_id=USER_ID, method="crypto", amount_cents=500, external_id="orb:t2")
        session.add(pending)
        await session.commit()
        topup_ids.append(pending.id)
    await tick(bot, sessionmaker, config)
    assert not fake.poll.called and respx.calls.call_count == 0
    async with sessionmaker() as session:
        rows = [await Uow(session).topups.get(n) for n in topup_ids]
    assert [r.status for r in rows if r] == ["failed", "pending"]


@respx.mock
async def test_legacy_row_does_not_break_buyer_screens(
    client: Chatter, sessionmaker, config: Settings
) -> None:
    topup_id = await _add_legacy(sessionmaker, "failed")
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press_data(SysCb(name="check_topup", arg=topup_id).pack())
    assert any("Счёт не найден" in a for a in client.alerts())
    await client.press("💳 Пополнить баланс")
    await client.press("🤖 CryptoBot")
    assert "Минимум" in client.text()


async def test_expired_screen_renews_a_legacy_row_as_cryptobot(
    bot: Bot, sessionmaker, config: Settings
) -> None:
    topup_id = await _add_legacy(sessionmaker, "failed")
    async with sessionmaker() as session:
        uow = Uow(session)
        topup = await uow.topups.get(topup_id)
        assert topup is not None
        ctx = Ctx(bot, uow, None, config, USER_ID, False)  # type: ignore[arg-type]
        rendered = await expired_screen(ctx, topup)
    data = [b.callback or "" for row in rendered.rows for b in row]
    assert any(d.startswith("am:") and d.endswith(":cryptobot") for d in data), data
