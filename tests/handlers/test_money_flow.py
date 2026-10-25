import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import AdmCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

API = "https://orb.test"
CB_API = "https://cb.test/api"
CB_TOKEN = "cb-token"  # noqa: S105 - fake test token
FRIEND_ID = 2002


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        orbchain_api_key="key",
        orbchain_api_base=API,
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


def _mock_invoice() -> respx.Route:
    respx.post(f"{API}/v1/payment/invoice").respond(
        json={"data": {"track_id": "t9", "payment_url": "https://pay/t9"}}
    )
    return respx.get(f"{API}/v1/payment/t9")


async def _open_amounts(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("💎 Криптовалюта")


@respx.mock
async def test_crypto_topup_credits_balance(client: Chatter, sessionmaker) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    status = _mock_invoice()
    status.respond(json={"data": {"status": "waiting"}})
    await _open_amounts(client)
    await client.press("$10 ")
    assert "Счёт на $10 (≈ 1 000 ₽)" in client.text()
    await client.press("🔄 Проверить оплату")
    assert any("ещё не поступила" in a for a in client.alerts())
    status.respond(json={"data": {"status": "paid"}})
    await client.press("🔄 Проверить оплату")
    assert "Баланс: $10 (≈ 1 000 ₽)" in client.text()
    assert any("Пополнение $10 (≈ 1 000 ₽)" in t for t in _sent_to(client, ADMIN_ID))
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 1000


@respx.mock
async def test_custom_amount_and_minimum(client: Chatter, sessionmaker) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    _mock_invoice().respond(json={"data": {"status": "waiting"}})
    await _open_amounts(client)
    await client.say("0.5")
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Минимальная сумма" in t for t in sent)
    await client.say("15")
    assert "Счёт на $15 (≈ 1 500 ₽)" in client.text()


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
    assert "Счёт на $12.50 (≈ 1 250 ₽)" in client.text()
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
    await client.press("$5 ")
    await tick(bot, sessionmaker, config)
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 1250 + 500


async def test_sbp_is_coming_soon(client: Chatter) -> None:
    await client.say("/start")
    await client.press("👤 Профиль")
    await client.press("💳 Пополнить баланс")
    await client.press("🏦 СБП")
    assert any("скоро" in a for a in client.alerts())


@respx.mock
async def test_referrer_earns_on_purchases_not_topups(
    dp, bot: Bot, admin: Chatter, client: Chatter, sessionmaker, config: Settings
) -> None:
    await _set(sessionmaker, usd_rate_manual="100")
    _mock_invoice().respond(json={"data": {"status": "paid"}})
    friend = Chatter(dp, bot, client.session, FRIEND_ID)
    await client.say("/start")
    await friend.say(f"/start ref{USER_ID}")
    await friend.press("👤 Профиль")
    await friend.press("💳 Пополнить баланс")
    await friend.press("💎 Криптовалюта")
    await friend.press("$20 ")
    await tick(bot, sessionmaker, config)
    assert (await _user(sessionmaker, FRIEND_ID)).balance_cents == 2000
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 0
    await friend.press_data(SysCb(name="catalog").pack())
    await friend.press("Товар 5")
    await friend.press("🛒 Купить")
    await friend.press("✅ Оплатить с баланса")
    referrer = await _user(sessionmaker, USER_ID)
    assert (referrer.balance_cents, referrer.ref_earned_cents) == (25, 25)
    assert any("покупку — вам начислено $0.25" in t for t in _sent_to(client, USER_ID))
    await client.press("👤 Профиль")
    await client.press("👥 Реферальная система")
    assert f"?start=ref{USER_ID}" in client.text() and "каждой покупки" in client.text()
    assert "Приглашено: 1" in client.text() and "Заработано: $0.25" in client.text()
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="orders", action="refundok", item_id=1).pack())
    referrer = await _user(sessionmaker, USER_ID)
    assert (referrer.balance_cents, referrer.ref_earned_cents) == (0, 0)


async def test_refund_takes_back_the_bonus_but_never_below_zero(
    dp, bot: Bot, admin: Chatter, client: Chatter, sessionmaker
) -> None:
    friend = Chatter(dp, bot, client.session, FRIEND_ID)
    await client.say("/start")
    await friend.say(f"/start ref{USER_ID}")
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_balance(FRIEND_ID, 1000)
        await uow.commit()
    await friend.press_data(SysCb(name="catalog").pack())
    await friend.press("Товар 4")
    await friend.press("🛒 Купить")
    await friend.press("✅ Оплатить с баланса")
    async with sessionmaker() as session:  # the referrer already spent the bonus
        uow = Uow(session)
        assert await uow.users.spend(USER_ID, 15)
        await uow.commit()
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="orders", action="refundok", item_id=1).pack())
    referrer = await _user(sessionmaker, USER_ID)
    assert (referrer.balance_cents, referrer.ref_earned_cents) == (0, 0)
    assert (await _user(sessionmaker, FRIEND_ID)).balance_cents == 1000


async def test_self_referral_is_ignored(client: Chatter, sessionmaker) -> None:
    await client.say(f"/start ref{USER_ID}")
    assert (await _user(sessionmaker, USER_ID)).referrer_id is None


async def test_promo_gives_discount_once(admin: Chatter, client: Chatter, sessionmaker) -> None:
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
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.balance_cents = 1000
        await uow.commit()
    await client.press("👤 Профиль")
    await client.press("🎟 Активация промокода")
    await client.say("vip20")
    assert "Промокод на следующую покупку: VIP20 (скидка 20%)" in client.text()
    await client.press("⬅️ Назад")
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 5")
    await client.press("🛒 Купить")
    assert "−$1 (≈ 100 ₽)" in client.text() and "К оплате: $4 (≈ 400 ₽)" in client.text()
    await client.press("✅ Оплатить с баланса")
    assert (await _user(sessionmaker, USER_ID)).balance_cents == 600
    await client.press("🏠 В главное меню")
    await client.press("👤 Профиль")
    await client.press("🎟 Активация промокода")
    await client.say("VIP20")
    sent = [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert any("уже использовали" in t for t in sent)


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
