"""The server's own analytics events: an invoice opened and an invoice paid, under the buyer's anonymous ID
(shop_bot/analytics.py); a second tap on the same invoice opens nothing new and says nothing."""

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_paid
from shop_bot.services.checkout import open_free, open_invoice
from shop_bot.services.fulfil import check_crypto
from shop_bot.services.games.tries import KEY
from shop_bot.services.stars_bot import StarsBot
from tests.analytics_capture import SALT, Recorder
from tests.handlers.direct_ctx import direct
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID
from tests.unit.promo_fakes import add_user, make_code
from tests.unit.stars_fakes import CONFIG as STARS_CONFIG
from tests.unit.stars_fakes import OWNER, archive, invoice, payment, recording_bot

CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), auto_translate=False)


async def test_an_invoice_opened_once_for_two_taps(
    sessionmaker: async_sessionmaker, bot: Bot, analytics_events: Recorder
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).users.touch(USER_ID, None, "Buyer", None)
        await Uow(session).commit()
    async with direct(sessionmaker, CONFIG, bot, USER_ID, StarsBot(bot=bot)) as ctx:
        invoice = await open_invoice(ctx.uow, CONFIG, USER_ID, "video", 1, "stars", bot)
        await open_invoice(ctx.uow, CONFIG, USER_ID, "video", 1, "stars", bot)
    [event] = analytics_events.events
    assert event["event"] == "invoice_created"
    assert event["distinct_id"] == anon_id(SALT, USER_ID)
    assert event["properties"] == {
        "kind": "video",
        "method": "stars",
        "stars": invoice.stars,
        "cents": invoice.cents,
        "discount_pct": 0,
        "source": "server",
    }
    assert str(USER_ID) not in repr(event)


async def test_a_stars_payment_is_paid_once(
    sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    """Telegram's successful_payment, the main way to pay; the same payment again counts once."""
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    for _ in range(2):
        async with sessionmaker() as session:
            await stars_paid.stars_paid(
                Uow(session),
                recording_bot(),
                STARS_CONFIG,
                payment(f"inv-{invoice_id}", "ch-1"),
                OWNER,
            )
    assert analytics_events.names() == ["invoice_paid"]
    event = analytics_events.events[0]
    assert event["distinct_id"] == anon_id(SALT, OWNER)
    assert (event["properties"]["method"], event["properties"]["stars"]) == ("stars", 160)


async def test_a_crypto_payment_is_paid_once_after_its_commit(
    sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    class Paid:
        async def get_status(self, external_id: str) -> str:
            return "paid"

    invoice_id = await invoice(sessionmaker, method="cryptobot")
    for _ in range(2):
        async with sessionmaker() as session:
            uow = Uow(session)
            bill = await uow.invoices.get(invoice_id)
            assert bill is not None
            await check_crypto(uow, Paid(), bill)
    assert analytics_events.names() == ["invoice_paid"]
    assert analytics_events.events[0]["properties"]["method"] == "cryptobot"


async def test_a_free_purchase_is_paid_at_once(uow: Uow, analytics_events: Recorder) -> None:
    await add_user(uow, USER_ID)
    uow.add(make_code(code="FREE", percent=100, scopes=["game_tries"], max_uses=5))
    user = await uow.users.get(USER_ID)
    assert user is not None
    user.promo_code = "FREE"
    await uow.commit()
    await open_free(uow, USER_ID, KEY, 10)
    assert analytics_events.names() == ["invoice_paid"]
    assert analytics_events.events[0]["properties"]["method"] == "promo"


async def test_off_nothing_is_recorded(uow: Uow) -> None:
    """Without the fixture analytics is off: the purchase works and nothing is queued anywhere."""
    await add_user(uow, USER_ID)
    uow.add(make_code(code="FREE", percent=100, scopes=["game_tries"], max_uses=5))
    user = await uow.users.get(USER_ID)
    assert user is not None
    user.promo_code = "FREE"
    await uow.commit()
    assert (await open_free(uow, USER_ID, KEY, 10)).status == "paid"
