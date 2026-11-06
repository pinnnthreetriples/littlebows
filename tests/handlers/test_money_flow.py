import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _user(maker: async_sessionmaker, user_id: int):
    async with maker() as session:
        user = await Uow(session).users.get(user_id)
        assert user is not None
        return user


def _sent_to(chatter: Chatter, chat_id: int) -> list[str]:
    return [
        c.text or ""
        for c in chatter.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def _open_amounts(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("🤖 CryptoBot")


@respx.mock
async def test_crypto_topup_credits_balance(client: Chatter, sessionmaker) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    fake = FakeCryptoBot()
    await _open_amounts(client)
    await client.press("$10")
    assert "Счёт на $10" in client.text()
    await client.press("🔄 Проверить оплату")
    assert any("ещё не поступила" in a for a in client.alerts())
    fake.status = "paid"
    await client.press("🔄 Проверить оплату")
    assert "Баланс: $10" in client.text()
    assert any("Пополнение $10" in t for t in _sent_to(client, ADMIN_ID))
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 1000


@respx.mock
async def test_custom_amount_and_minimum(client: Chatter, sessionmaker) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    FakeCryptoBot()
    await _open_amounts(client)
    await client.say("0.5")
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Минимальная сумма" in t for t in sent)
    await client.say("15")
    assert "Счёт на $15" in client.text()


def _cb_invoices(status: str) -> dict:
    items = [{"invoice_id": n, "status": status} for n in (77, 78)]
    return {"ok": True, "result": {"items": items}}


def _cb_created(invoice_id: int) -> httpx.Response:
    url = f"https://t.me/CryptoBot?start=IV{invoice_id}"
    return httpx.Response(
        200, json={"ok": True, "result": {"invoice_id": invoice_id, "bot_invoice_url": url}}
    )


@respx.mock
async def test_cryptobot_topup_credits_balance(
    bot: Bot, client: Chatter, sessionmaker, config: Settings
) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    created = respx.post(f"{CB_API}/createInvoice").mock(
        side_effect=[_cb_created(77), _cb_created(78)]
    )
    status = respx.post(f"{CB_API}/getInvoices")
    status.respond(json=_cb_invoices("active"))
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("🤖 CryptoBot")
    await client.say("12.5")
    assert "Счёт на $12.50" in client.text()
    request = created.calls[0].request
    assert request.headers["Crypto-Pay-API-Token"] == CB_TOKEN
    sent = request.content.replace(b" ", b"")
    assert b'"currency_type":"fiat"' in sent and b'"amount":"12.50"' in sent
    await client.press("🔄 Проверить оплату")
    assert any("ещё не поступила" in a for a in client.alerts())
    status.respond(json=_cb_invoices("paid"))
    await client.press("🔄 Проверить оплату")
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 1250
    await client.press("💳 Пополнить баланс")
    await client.press("🤖 CryptoBot")
    await client.press("$5")
    await tick(bot, sessionmaker, config)
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 1250 + 500


async def test_sbp_is_coming_soon(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("🏦 СБП")
    assert any("скоро" in a for a in client.alerts())


async def test_promo_is_activated_by_its_code(admin: Chatter, client: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎟 Промокоды")
    await admin.press("➕ Добавить")
    await admin.press("✏️ Код")
    await admin.say("VIP20")
    await admin.press("✏️ Размер скидки")
    await admin.say("20")
    assert "⏸ Выключен" in admin.text()
    await admin.press("✅ Включить")
    assert "✅ Включён" in admin.text()
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("🎟 Активация промокода")
    await client.say("vip20")
    assert "Промокод VIP20 (скидка 20%) активирован" in client.text()  # the note under the screen
    screens = [c.text or "" for c in client.session.calls if type(c).__name__ == "EditMessageText"]
    assert "Промокод на следующую покупку: VIP20 (скидка 20%)" in screens[-1]


async def test_admin_changes_minimum_from_amount_screen(admin: Chatter, client: Chatter) -> None:
    await admin.say("/start")
    await admin.press("👤 Профиль")
    await admin.press("💳 Пополнить баланс")
    await admin.press("🤖 CryptoBot")
    await admin.press("✏️ Минимум: $1")
    await admin.say("2")
    assert "Минимальное пополнение, $: 2" in admin.buttons()
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("🤖 CryptoBot")
    assert "Минимум $2" in client.text()
    assert not any(b.startswith("✏️") for b in client.buttons())
