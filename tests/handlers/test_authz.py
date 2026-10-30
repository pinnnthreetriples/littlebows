"""What a non-admin can and cannot reach with forged callback data, and refunds vs goods."""

from typing import get_args

import pytest
from sqlalchemy import select

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order, TopUp
from shop_bot.handlers.user.navigation import STALE_TOPUP
from shop_bot.keyboards.callbacks import AdmCb, EditCb, NavCb, OrderCb, SysCb, TopUpMethod
from shop_bot.repos.uow import Uow
from shop_bot.services.topup import METHODS
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

OTHER_ID = 3003
OUTDATED = "Эта кнопка устарела"


@pytest.fixture
def config() -> Settings:
    # CryptoBot is configured, so a refused invoice is refused for its owner, not for the setup.
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _buy_stock_item(chatter: Chatter, sessionmaker, user_id: int) -> None:
    await chatter.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_balance(user_id, 1000, kind="other", note="test funds")
        await uow.commit()
    await chatter.press("🛍 Каталог товаров")
    await chatter.press("Товар 3")
    await chatter.press("🛒 Купить")
    await chatter.press("✅ Оплатить с баланса")
    assert "DEMO-3-1" in chatter.text()


def test_callback_methods_are_the_topup_methods() -> None:
    assert set(get_args(TopUpMethod)) == set(METHODS)


@pytest.mark.parametrize(
    ("data", "alert"),
    [
        ("am:500:x", STALE_TOPUP),  # top-up buttons that no longer unpack get their own hint
        ("am:-5:cryptobot", STALE_TOPUP),
        ("am:-5:crypto", STALE_TOPUP),
        ("s:order:" + "9" * 40, OUTDATED),
        ("o:-1", OUTDATED),
        ("p:abc", OUTDATED),
        ("a:orders:x:1:1:", OUTDATED),
    ],
)
async def test_forged_values_get_the_outdated_alert(client: Chatter, data: str, alert: str) -> None:
    await client.say("/start")
    await client.press_data(data)  # no exception reaches the dispatcher
    assert client.alerts()[-1].startswith(alert)


@pytest.mark.parametrize(
    "data",
    [
        AdmCb(section="clients", action="balance", item_id=USER_ID).pack(),
        AdmCb(section="orders", action="refundok", item_id=1).pack(),
        AdmCb(section="backup", action="make").pack(),
        AdmCb(section="menu", action="edittoggle").pack(),
        AdmCb(section="crud", action="add", value="promo").pack(),
        EditCb(action="text", screen_id=1).pack(),
    ],
)
async def test_admin_callbacks_do_nothing_for_a_client(
    client: Chatter, sessionmaker, data: str
) -> None:
    await client.say("/start")
    before = len(client.session.calls)
    await client.press_data(data)
    assert not any(type(c).__name__ == "SendDocument" for c in client.session.calls[before:])
    assert client.alerts()[-1].startswith(OUTDATED)
    await client.say("5")  # would change a balance if the client had entered admin input
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 0


async def test_client_cannot_open_foreign_order_or_invoice(
    dp, bot, client: Chatter, sessionmaker
) -> None:
    other = Chatter(dp, bot, client.session, OTHER_ID)
    await _buy_stock_item(other, sessionmaker, OTHER_ID)
    async with sessionmaker() as session:
        session.add(
            TopUp(user_id=OTHER_ID, method="cryptobot", amount_cents=500, external_id="cb:x")
        )
        await session.commit()
        order = await session.scalar(select(Order))
        topup = await session.scalar(select(TopUp))
    assert order is not None and topup is not None
    await client.say("/start")
    for data in (
        OrderCb(order_id=order.id).pack(),
        SysCb(name="order", arg=order.id).pack(),
        SysCb(name="check_topup", arg=topup.id).pack(),
    ):
        await client.press_data(data)
        assert "DEMO-3-1" not in client.text()
    assert any("не найден" in a for a in client.alerts())


async def test_client_never_gets_edit_rows_via_nav(client: Chatter, admin: Chatter) -> None:
    await client.say("/start")
    await client.press_data(NavCb(key="catalog").pack())
    assert "✏️ Текст" not in client.buttons()


async def test_refund_warns_the_admin_and_hides_the_goods(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _buy_stock_item(client, sessionmaker, USER_ID)
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="orders", action="refund", item_id=1).pack())
    assert "Товар уже выдан покупателю, забрать его обратно нельзя" in admin.text()
    await admin.press("Да, вернуть деньги")
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 1000
    await client.press_data(OrderCb(order_id=1).pack())
    assert "отменён" in client.text() and "DEMO-3-1" not in client.text()
