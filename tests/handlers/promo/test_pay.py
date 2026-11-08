"""Paying with a promo code: the invoice carries the discount, a use is counted only when the
purchase is paid, and a 100% code gives the goods free, once."""

import json

import respx
from aiogram import Bot
from aiogram.methods import AnswerPreCheckoutQuery, CreateInvoiceLink
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import FakeCryptoBot
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.promo.helpers import (
    CRYPTO,
    FREE,
    LINKS,
    OTHER_ID,
    REMOVE,
    STARS,
    apply_code,
    archive,
    invoices,
    make_code,
    notes,
    open_payment,
    stored,
    uses,
)


async def test_a_stars_invoice_carries_the_discount_and_the_use_counts_only_when_paid(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE", max_uses=5, per_user=1)
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press(STARS)
    assert client.text().startswith("Счёт: ⭐ 60.")
    link = [c for c in payer.session.calls if isinstance(c, CreateInvoiceLink)][-1]
    assert [p.amount for p in link.prices] == [60]
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.stars, invoice.cents, invoice.discount_pct) == (60, 75, 25)
    assert invoice.promo_code == "SALE"
    assert (await stored(sessionmaker)).uses == 0 and await uses(sessionmaker) == 0  # unpaid
    await payer.pre_checkout("inv-1", 60)
    await payer.pay_stars("inv-1", 60, "charge-1")
    await payer.pay_stars("inv-1", 60, "charge-1")  # Telegram re-sent the update
    promo = await stored(sessionmaker)
    assert promo.uses == 1 and await uses(sessionmaker) == 1
    async with sessionmaker() as session:
        order = await session.scalar(select(Order))
        user = await Uow(session).users.get(USER_ID)
    assert order is not None and order.promo_code == "SALE" and order.total_cents == 75
    assert user is not None and user.promo_code is None  # a code is for ONE purchase
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    await client.press("1 видео")
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1\n\n")  # full price again
    await apply_code(client, "SALE")
    assert "Вы уже использовали этот промокод." in notes(client)[-1]


async def test_an_applied_but_unpaid_code_uses_nothing_and_can_be_dropped(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE", max_uses=1)
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press(STARS)
    await client.press("Другой способ")
    await client.press(REMOVE)
    assert (await stored(sessionmaker)).uses == 0 and await uses(sessionmaker) == 0
    assert (await invoices(sessionmaker))[0].status == "pending"


@respx.mock
async def test_a_cryptobot_invoice_asks_for_the_discounted_dollars(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press(CRYPTO)
    assert client.text().startswith("Счёт: $0.75.")
    assert json.loads(fake.create.calls.last.request.content)["amount"] == "0.75"
    fake.statuses["1"] = "paid"
    await client.press("🔄 Проверить оплату")
    assert any(link in client.text() for link in LINKS)
    assert (await stored(sessionmaker)).uses == 1


async def test_a_code_used_up_by_another_buyer_is_refused_before_paying_stars(
    dp, bot: Bot, client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "ONE", max_uses=1)
    other = Chatter(dp, bot, client.session, OTHER_ID)
    other_payer = Chatter(payer.dp, payer.bot, payer.session, OTHER_ID)
    for who in (client, other):
        await open_payment(who)
        await apply_code(who, "ONE")
        await who.press(STARS)
    await payer.pay_stars("inv-1", 60, "charge-1")  # the first buyer pays: the code is used up
    assert (await stored(sessionmaker, "ONE")).uses == 1
    await other_payer.pre_checkout("inv-2", 60)
    answer = [c for c in payer.session.calls if isinstance(c, AnswerPreCheckoutQuery)][-1]
    assert answer.ok is False and "Промокод закончился." in (answer.error_message or "")


async def test_a_hundred_percent_code_gives_the_goods_free_once(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "FREE", percent=100, max_uses=2)
    await open_payment(client)
    await apply_code(client, "FREE")
    assert client.text().startswith("Видео: 1\n⭐ 80 0 · 💲 $1 $0\n🏷 Промокод FREE: −100%")
    assert client.buttons() == [FREE, REMOVE, "Назад"]  # nothing to pay
    free = client.callback_for(FREE)
    await client.press_data(free)
    assert "Ваши видео" in client.text() and any(link in client.text() for link in LINKS)
    await client.press_data(free)  # a second tap on the old button gives nothing
    assert "не бесплатный" in client.alerts()[-1]
    assert not [c for c in payer.session.calls if isinstance(c, CreateInvoiceLink)]
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.method, invoice.status, invoice.stars, invoice.cents) == (
        "promo",
        "delivered",
        0,
        0,
    )
    assert invoice.discount_pct == 100 and invoice.promo_code == "FREE" and invoice.order_id
    async with sessionmaker() as session:
        orders = list((await session.scalars(select(Order))).all())
    assert [(o.total_cents, o.promo_code) for o in orders] == [(0, "FREE")]
    assert (await stored(sessionmaker, "FREE")).uses == 1 and await uses(sessionmaker) == 1


async def test_a_free_order_after_the_limit_is_refused(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    promo_id = await make_code(sessionmaker, "FREE", percent=100, max_uses=1)
    await open_payment(client)
    await apply_code(client, "FREE")
    async with sessionmaker() as session:  # another buyer takes the last use meanwhile
        promo = await Uow(session).promos.get(promo_id)
        assert promo is not None
        promo.uses = 1
        await session.commit()
    await client.press(FREE)
    assert not await invoices(sessionmaker) and await uses(sessionmaker) == 0
    assert "не бесплатный" in client.alerts()[-1]


async def _two_crypto_invoices_with_one_code(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """SALE (50%, one use in all): the buyer opens a CryptoBot invoice for 1 video, then goes back
    and opens another one for 2."""
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE", percent=50, max_uses=1)
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press(CRYPTO)
    await client.press("Другой способ")
    await client.press("Назад")
    await client.press("✍️ Своё количество")
    await client.say("2")
    await client.press(CRYPTO)


@respx.mock
async def test_a_second_discounted_cryptobot_invoice_closes_the_first(
    client: Chatter, bot: Bot, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await _two_crypto_invoices_with_one_code(client, sessionmaker)
    assert client.text().startswith("Счёт: $1.")  # 2 videos at 50%
    assert fake.deleted == ["1"]  # the first one cannot be paid any more
    assert [i.status for i in await invoices(sessionmaker)] == ["expired", "pending"]
    fake.statuses["1"] = "paid"  # a payment of the first one is impossible at the provider
    fake.statuses["2"] = "paid"
    await tick(bot, sessionmaker, config)
    assert (await stored(sessionmaker)).uses == 1
    assert [i.status for i in await invoices(sessionmaker)] == ["expired", "delivered"]
    assert len(await _orders(sessionmaker)) == 1


@respx.mock
async def test_a_first_invoice_the_provider_keeps_blocks_a_second_discounted_one(
    client: Chatter, bot: Bot, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    fake.delete_fails = True
    await _two_crypto_invoices_with_one_code(client, sessionmaker)
    assert client.alerts()[-1] == "Не удалось создать счёт. Попробуйте через минуту."
    assert fake.create.call_count == 1  # no second invoice at the discount
    assert [i.status for i in await invoices(sessionmaker)] == ["cancelled"]
    fake.statuses["1"] = "paid"  # it is still payable at the provider, so a payment is honoured
    await tick(bot, sessionmaker, config)
    assert [i.status for i in await invoices(sessionmaker)] == ["delivered"]
    assert (await stored(sessionmaker)).uses == 1
    assert len(await _orders(sessionmaker)) == 1


async def _orders(maker: async_sessionmaker) -> list[Order]:
    async with maker() as session:
        return list((await session.scalars(select(Order))).all())


@respx.mock
async def test_a_stars_invoice_with_the_code_is_closed_by_a_cryptobot_one(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE", percent=50, max_uses=1)
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press(STARS)
    await client.press("Другой способ")
    await client.press(CRYPTO)
    assert [(i.method, i.status) for i in await invoices(sessionmaker)] == [
        ("stars", "cancelled"),
        ("cryptobot", "pending"),
    ]
    await payer.pre_checkout("inv-1", 40)  # the closed Stars invoice is refused at pre-checkout
    answer = [c for c in payer.session.calls if isinstance(c, AnswerPreCheckoutQuery)][-1]
    assert answer.ok is False and fake.deleted == []
