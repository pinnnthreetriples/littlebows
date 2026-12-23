"""The payment flow called straight: a free purchase, a closed invoice, the invoice screen and the
second tap on the same invoice."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.user import pay
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.pay_screen import invoice_screen
from shop_bot.services.payables import pay_arg
from shop_bot.services.purchases import KINDS
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.direct_ctx import direct
from tests.handlers.harness import ADMIN_ID, INVOICE_LINK, TEST_TOKEN, USER_ID
from tests.stored_setting import stored
from tests.unit.promo_fakes import make_code
from tests.unit.stars_fakes import archive, invoice, orders, row

VIDEO = KINDS["video"]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), auto_translate=False)


def _labels(rendered) -> list[str]:
    return [spec.text for line in rendered.rows for spec in line]


async def test_a_hundred_percent_code_gives_the_video_at_once(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, None, "Buyer", None)
        uow.add(make_code(code="FREE", percent=100))
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.promo_code = "FREE"
        await uow.commit()
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        ctx.arg = pay_arg(VIDEO, 1)
        goods = await pay.free_view(ctx)
    assert "mega.nz" in goods.text
    assert len(await orders(sessionmaker, USER_ID)) == 1
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.promo_code is None


async def test_an_expired_invoice_sends_the_buyer_back_to_the_payment_screen(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker, user_id=USER_ID, status="expired", method="cryptobot")
    async with direct(sessionmaker, config, bot, USER_ID, StarsBot(bot=bot)) as ctx:
        ctx.arg = invoice_id
        screen = await pay.check_view(ctx)
    assert screen.toast is not None and "Срок счёта" in screen.toast
    assert "⭐" in screen.text or "$" in screen.text


async def test_the_invoice_screen_shows_the_price_the_minutes_and_the_payment_link(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    invoice_id = await invoice(sessionmaker, user_id=USER_ID, count=2)
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        found = await ctx.uow.invoices.get(invoice_id)
        assert found is not None
        screen = await invoice_screen(ctx.uow, found)
    assert screen.text.startswith("Счёт: ⭐ 160.\nСчёт действует ")
    urls = [spec.url for line in screen.rows for spec in line if spec.url]
    assert urls == ["https://pay.test/link"]
    assert not any("Проверить оплату" in label for label in _labels(screen))


async def test_a_second_tap_shows_the_same_invoice(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).users.touch(USER_ID, None, "Buyer", None)
        await Uow(session).commit()
    async with direct(sessionmaker, config, bot, USER_ID, StarsBot(bot=bot)) as ctx:
        first = await open_invoice(ctx.uow, config, USER_ID, "video", 1, "stars", bot)
        again = await open_invoice(ctx.uow, config, USER_ID, "video", 1, "stars", bot)
    assert first.pay_url == INVOICE_LINK and again.id == first.id
    assert (await row(sessionmaker, first.id)).status == "pending"


async def test_goods_without_a_price_cannot_be_invoiced(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, None, "Buyer", None)
        await stored(uow, "video_price_stars", "0")
        await uow.commit()
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        with pytest.raises(Notice, match="цена не задана"):
            await open_invoice(ctx.uow, config, USER_ID, "video", 1, "stars", bot)
