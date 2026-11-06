import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.handlers.video_helpers import LINK


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _german(client: Chatter) -> None:
    client.auto_lang = "🇩🇪 Deutsch"
    await client.say("/start")


async def _paid_invoice(maker: async_sessionmaker, user_id: int) -> int:
    async with maker() as session:
        uow = Uow(session)
        invoice = Invoice(
            user_id=user_id,
            kind="video",
            item=1,
            method="stars",
            status="paid",
            cents=100,
            stars=80,
        )
        await uow.invoices.add(invoice)
        await uow.commit()
        return invoice.id


def _sent(client: Chatter, chat_id: int) -> list[str]:
    return [
        getattr(c, "text", "") or ""
        for c in client.session.calls
        if getattr(c, "chat_id", None) == chat_id
    ]


async def test_profile_captions_follow_the_language_and_there_is_no_balance(
    client: Chatter,
) -> None:
    await _german(client)
    await client.press("👤 Profil")
    assert "Name: Тест" in client.text()
    assert "Guthaben" not in client.text() and "₽" not in client.text()


async def test_a_refusal_is_explained_in_the_language(client: Chatter) -> None:
    await _german(client)
    await client.press("🎬 Videos kaufen")
    await client.press("1 Videos")
    assert any("Noch keine Videos verfügbar" in alert for alert in client.alerts())


async def test_the_payment_screen_speaks_the_language(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _german(client)
    async with sessionmaker() as session:
        await Uow(session).videos.add_links([LINK])
        await session.commit()
    await client.press("🎬 Videos kaufen")
    await client.press("1 Videos")
    assert "Videos: 1" in client.text() and "⭐ 80 · 💲 $1" in client.text()
    assert "💲 Mit CryptoBot bezahlen" in client.buttons()


async def test_the_goods_reach_the_buyer_in_the_buyer_language(
    client: Chatter, sessionmaker: async_sessionmaker, bot, config
) -> None:
    await _german(client)
    async with sessionmaker() as session:
        await Uow(session).videos.add_links([LINK])
        await session.commit()
    invoice_id = await _paid_invoice(sessionmaker, client.user_id)
    async with sessionmaker() as session:
        assert await fulfil.complete(Uow(session), bot, config, invoice_id)
    assert any("Bestellung Nr. 1. Ihre Videos:" in text for text in _sent(client, client.user_id))


async def test_admin_notices_stay_russian_whatever_the_buyer_speaks(
    client: Chatter, sessionmaker: async_sessionmaker, bot, config
) -> None:
    fulfil._told.clear()
    fulfil._alerted.clear()
    await _german(client)
    invoice_id = await _paid_invoice(sessionmaker, client.user_id)  # nothing in the archive
    async with sessionmaker() as session:
        assert not await fulfil.complete(Uow(session), bot, config, invoice_id)
    assert any("Zahlung erhalten" in text for text in _sent(client, client.user_id))
    assert any("Оплаченный счёт" in text for text in _sent(client, ADMIN_ID))


async def test_a_caption_is_restyled_for_one_language_only(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    admin.auto_lang = "🇬🇧 English"
    await admin.say("/start")
    await admin.press("👤 Profile")
    await admin.press("🏷 «Тег:»")
    await admin.say("Handle:")
    assert "Handle:" in admin.text()
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("label_tag") == "Тег:"
        assert await settings.get("label_tag@en") == "Handle:"
