"""A banned buyer's stars refund still reaches the stars bot's handler and closes the invoice."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.main import build_stars_dispatcher
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession
from tests.unit.stars_fakes import invoice, row, saved, sent

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), stars_bot_token=STARS_TOKEN
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def payer(config: Settings, sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot) -> Chatter:
    assert isinstance(stars_bot.session, RecordingSession)
    return Chatter(
        build_stars_dispatcher(config, sessionmaker, bot), stars_bot, stars_bot.session, USER_ID
    )


async def test_a_banned_buyers_refund_closes_the_undelivered_invoice(
    payer: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    invoice_id = await invoice(sessionmaker, user_id=USER_ID)  # the archive is empty: not given
    await payer.pay_stars(f"inv-{invoice_id}", 160, "ch-1")
    assert (await row(sessionmaker, invoice_id)).status == "paid"
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.set_banned(USER_ID, True)
        await uow.commit()

    await payer.refund_stars(f"inv-{invoice_id}", 160, "ch-1")

    assert (await row(sessionmaker, invoice_id)).status == "refunded"
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and record.status == "refunded"
    replies = [c.text or "" for c in payer.session.calls if type(c).__name__ == "SendMessage"]
    assert not any("Доступ закрыт" in text for text in replies)
    report = sent(bot, ADMIN_ID)
    assert "Счёт №1 закрыт" in report[-1]  # after the one about the goods not given yet
