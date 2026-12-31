"""«🔄 Проверить оплату» on a CryptoBot invoice: odd provider answers and goods screens."""

from dataclasses import replace

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from shop_bot.services.purchases import KINDS
from shop_bot.services.render import Rendered
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.unit.stars_fakes import row
from tests.video_stock import stock

LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 4)]
CRYPTO = "💲 Оплатить CryptoBot"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _buy_one_video(client: Chatter, maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, LINKS)
        await uow.users.touch(client.user_id, "tester", "Тест", None)
        await uow.commit()
    await client.say("/start")
    await client.open_videos()
    await client.press("1 видео")
    await client.press(CRYPTO)


@respx.mock
async def test_a_goods_screen_that_cannot_be_built_is_not_marked_as_announced(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeCryptoBot()
    await _buy_one_video(client, sessionmaker)
    check = client.callback_for("🔄 Проверить оплату")
    fake.statuses["1"] = "paid"
    real = KINDS["video"]

    async def broken(*_args: object) -> Rendered:
        raise RuntimeError("the screen is broken")

    monkeypatch.setitem(KINDS, "video", replace(real, screen=broken))
    with pytest.raises(RuntimeError):
        await client.press_data(check)
    stored = await row(sessionmaker, 1)
    assert stored.status == "delivered" and stored.notified_at is None  # the job still owes it
    monkeypatch.setitem(KINDS, "video", real)
    await tick(bot, sessionmaker, config)
    assert (await row(sessionmaker, 1)).notified_at is not None


@respx.mock
async def test_an_invoice_the_provider_does_not_know_is_just_not_paid_yet(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await _buy_one_video(client, sessionmaker)
    fake.broken["1"] = httpx.Response(200, json={"ok": True, "result": {"items": []}})
    await client.press("🔄 Проверить оплату")
    assert "ещё не поступила" in client.alerts()[-1]
    assert (await row(sessionmaker, 1)).status == "pending"
