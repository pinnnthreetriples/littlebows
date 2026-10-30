"""The expired, cancelled and open-invoice screens are DB screens: the admin's edits reach the
buyer and the buttons keep doing what they did."""

import respx
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import TopUp
from shop_bot.keyboards.callbacks import AmountCb, CancelOpenCb, SysCb
from shop_bot.repos.uow import Uow
from tests.handlers import test_open_invoices
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.test_cryptobot_expiry import _add, _mock_cryptobot
from tests.handlers.test_open_invoices import _full, _mock

PAY = AmountCb(cents=1250, method="cryptobot").pack()
config = test_open_invoices.config  # the fixture with the CryptoBot credentials


async def edit_screen(
    sessionmaker: async_sessionmaker, key: str, text: str | None = None, **labels: str
) -> None:
    """Sets the body of screen `key` and relabels its buttons by action: {action: new label}."""
    async with sessionmaker() as session:
        uow = Uow(session)
        screen = await uow.screens.get(key)
        assert screen is not None
        if text is not None:
            screen.text, screen.entities = text, []
        for button in screen.buttons:
            button.text = labels.get(button.action, button.text)
        await uow.commit()


@respx.mock
async def test_edited_expired_screen_still_renews_the_same_invoice(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock_cryptobot()
    await edit_screen(
        sessionmaker, "topup_expired", "Счёт сгорел.", **{"sys:topup_again": "Ещё раз"}
    )
    await client.say("/start")
    await client.press_data(PAY)
    fake.status = "expired"
    await client.press("🔄 Проверить оплату")
    assert client.text() == "Счёт сгорел."
    assert client.callback_for("Ещё раз") == PAY
    await client.press("Ещё раз")
    assert client.text().startswith("Счёт на $12.50")


@respx.mock
async def test_edited_limit_screen_keeps_the_list_and_its_buttons(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    await edit_screen(sessionmaker, "topup_limit", "Сначала оплатите старые счета:")
    await _full(client, sessionmaker)
    assert client.text().startswith("Сначала оплатите старые счета:\n\n• $5")
    assert client.buttons().count("💳 Продолжить оплату $5") == 3
    cancel = CancelOpenCb(cents=1000, method="cryptobot").pack()
    assert client.callback_for("✖️ Отменить все") == cancel
    assert client.buttons()[-1] == "Другой способ"


@respx.mock
async def test_admin_sees_the_edit_row_on_the_limit_screen(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    await admin.say("/start")
    for n in (1, 2, 3):
        topup_id = await _add(sessionmaker, 12, n)
        async with sessionmaker() as session:
            topup = await session.get(TopUp, topup_id)
            assert topup is not None
            topup.user_id = ADMIN_ID
            await session.commit()
    await admin.press_data(AmountCb(cents=1000, method="cryptobot").pack())
    assert "У вас есть неоплаченные счета:" in admin.text()
    assert {"✏️ Текст", "🔘 Кнопки"} <= set(admin.buttons())


async def test_invoice_only_buttons_say_so_elsewhere(client: Chatter) -> None:
    await client.say("/start")
    await client.press_data(SysCb(name="pay_go").pack())
    await client.press_data(SysCb(name="topup_again").pack())
    assert (
        client.alerts().count(
            "Эта кнопка работает только на экране счёта. Откройте пополнение заново."
        )
        == 2
    )
