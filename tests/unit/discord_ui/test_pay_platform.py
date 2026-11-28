"""The payment screen per platform: Telegram never shows Heleket, Discord only Heleket."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.discord_ui.layout import parse_custom_id
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from shop_bot.services.pay_screen import payment_screen
from shop_bot.services.render import Rendered
from tests.handlers.harness import TEST_TOKEN
from tests.unit.discord_ui.pay_fakes import BUYER, CONFIG, FakeProvider, press, stock
from tests.unit.discord_ui.test_pay import CONFIRM, open_invoice_screen
from tests.unit.stars_fakes import OWNER, archive, orders, recording_bot, row

BOTH = Settings(
    bot_token=TEST_TOKEN,
    cryptobot_token="cb",  # noqa: S106 - fake test token
    cryptobot_api_base="https://cb.test/api",
    heleket_merchant_id="m",
    heleket_api_key="k",
)


def names(screen: Rendered) -> list[str]:
    found = (parse_custom_id(b.callback) for r in screen.rows for b in r if b.callback)
    return [a[1] for a in found if a]


async def test_telegram_shows_stars_and_cryptobot_but_never_heleket(
    sessionmaker: async_sessionmaker,
) -> None:
    await stock(sessionmaker)
    await archive(sessionmaker, ["https://mega.nz/file/a#k"])  # what a Telegram buyer is sold
    async with sessionmaker() as session:
        uow = Uow(session)
        screen = await payment_screen(uow, BOTH, recording_bot(), OWNER, "video", 1, False)
    assert names(screen) == ["pay_stars", "pay_crypto", "promo_enter", "pay_back"]
    assert "⭐" in screen.text  # the Stars line is still there


async def test_discord_shows_only_heleket_promo_and_back(
    sessionmaker: async_sessionmaker,
) -> None:
    await stock(sessionmaker)
    screen = await press(sessionmaker, CONFIRM, BOTH)
    assert isinstance(screen, Rendered)
    assert names(screen) == ["pay_heleket", "promo_enter", "pay_back"]


async def test_nothing_is_given_before_the_provider_says_paid(
    sessionmaker: async_sessionmaker, provider: FakeProvider
) -> None:
    from tests.unit.discord_ui.pay_fakes import button

    await stock(sessionmaker)
    invoice, _ = await open_invoice_screen(sessionmaker)
    await press(sessionmaker, button(invoice, "pay_check"))
    await tick(recording_bot(), sessionmaker, CONFIG)
    stored = await row(sessionmaker, 1)
    assert (stored.status, stored.order_id, stored.paid_at) == ("pending", None, None)
    assert await orders(sessionmaker, BUYER) == []
