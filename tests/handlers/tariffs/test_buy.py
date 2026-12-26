"""«💎 Полный доступ» for the buyer: the list, a tariff, paying with Stars or CryptoBot."""

import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.user import pay
from shop_bot.services.jobs import tick
from tests.handlers.cryptobot_fake import FakeCryptoBot
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.tariffs.helpers import (
    CRYPTO,
    LINK,
    OPEN,
    STARS,
    invoices,
    know_user,
    purchases,
    sell,
)


def _replies(client: Chatter) -> list[str]:
    return [c.text or "" for c in client.session.calls if type(c).__name__ == "SendMessage"]


async def _open(client: Chatter) -> None:
    await client.say("/start")
    await client.tap(OPEN)


async def test_no_tariff_on_sale_shows_coming_soon(client: Chatter) -> None:
    await _open(client)
    assert client.text() == "💎 Полный доступ\n\nСкоро здесь появятся тарифы."
    assert client.buttons() == ["Назад"]
    await client.press("Назад")
    assert client.menu()[1][1] == OPEN


async def test_the_list_hides_paused_and_incomplete_tariffs(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await sell(sessionmaker, 2, enabled=False)  # paused by the owner
    await sell(sessionmaker, 3, url=None)  # no link
    await sell(sessionmaker, 4, price_stars=0)  # no price in Stars
    await sell(sessionmaker, 5, price_cents=0)  # no price in dollars
    await _open(client)
    assert client.text().startswith("💎 Полный доступ\n\nВыбери тариф:")
    assert client.buttons() == ["Тариф 1", "Назад"]
    await sell(sessionmaker, 2)  # back on sale: listed in its place
    await client.say("/start")
    await client.tap(OPEN)
    assert client.buttons() == ["Тариф 1", "Тариф 2", "Назад"]


async def test_a_tariff_screen_shows_its_text_prices_and_ways_to_pay(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await _open(client)
    await client.press("Тариф 1")
    assert client.text().startswith(
        "Тариф 1\n⭐ 100 · 💲 $5\n\nВсё включено\n\nВыбери способ оплаты."
    )
    assert client.buttons() == [STARS, CRYPTO, "🏷 Ввести промокод", "Назад"]
    assert LINK not in client.text()
    await client.press("Назад")
    assert client.buttons() == ["Тариф 1", "Назад"]


async def test_a_tariff_that_is_not_on_sale_cannot_be_bought_by_an_old_button(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1, url=None)
    await client.say("/start")
    await client.press_data("s:full_access_tariff:1")
    assert "Этот тариф сейчас недоступен." in client.alerts()[-1]
    await client.press_data("s:pay_stars:2000000000001")
    assert "Этот тариф сейчас недоступен." in client.alerts()[-1]
    assert await invoices(sessionmaker) == []


async def test_stars_payment_sends_the_link_once_and_the_tariff_is_marked_bought(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await _open(client)
    await client.press("Тариф 1")
    await client.press(STARS)
    assert client.text().startswith("Счёт: ⭐ 100.")
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.kind, invoice.item, invoice.stars, invoice.cents) == (
        "full_access",
        1,
        100,
        500,
    )
    await payer.pre_checkout("inv-1", 100)
    await payer.pay_stars("inv-1", 100, "charge-1")
    await payer.pay_stars("inv-1", 100, "charge-1")  # Telegram re-sent the update
    sent = [text for text in _replies(client) if LINK in text]
    assert len(sent) == 1
    assert sent[0].startswith("Тариф 1\n\n✅ Спасибо за покупку! Твоя ссылка на архив:\n\n")
    (bought,) = await purchases(sessionmaker)
    assert (bought.user_id, bought.tariff_id, bought.url, bought.method) == (
        USER_ID,
        1,
        LINK,
        "stars",
    )
    assert (bought.stars, bought.invoice_id) == (100, 1)
    # the tariff now says so instead of asking for money, and shows the link again
    await client.say("/start")
    await client.tap(OPEN)
    await client.press("Тариф 1")
    assert client.text() == f"Тариф 1\n\n✅ Уже куплено. Твоя ссылка на архив:\n\n{LINK}"
    assert client.buttons() == ["📂 Мой архив", "Назад"]
    await client.press("📂 Мой архив")
    assert client.text().endswith(f"1. 💎 Тариф 1: {LINK}")
    assert len(await purchases(sessionmaker)) == 1


@respx.mock
async def test_cryptobot_payment_is_checked_and_delivers_once(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    fake = FakeCryptoBot()
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await _open(client)
    await client.press("Тариф 1")
    await client.press(CRYPTO)
    assert client.text().startswith("Счёт: $5.")
    await client.press("🔄 Проверить оплату")
    assert "ещё не поступила" in client.alerts()[-1] and await purchases(sessionmaker) == []
    fake.statuses["1"] = "paid"
    check = client.callback_for("🔄 Проверить оплату")
    await client.press_data(check)
    assert LINK in client.text() and client.text().startswith("Тариф 1\n\n✅ Спасибо за покупку!")
    await client.press_data(check)  # an old button pressed again gives nothing twice
    await tick(bot, sessionmaker, config)
    assert len(await purchases(sessionmaker)) == 1
    assert not [text for text in _replies(client) if LINK in text]  # shown, never sent twice


@respx.mock
async def test_the_job_delivers_a_cryptobot_payment_nobody_checked(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    fake = FakeCryptoBot()
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await _open(client)
    await client.press("Тариф 1")
    await client.press(CRYPTO)
    fake.statuses["1"] = "paid"
    await tick(bot, sessionmaker, config)
    await tick(bot, sessionmaker, config)
    assert len([text for text in _replies(client) if LINK in text]) == 1
    assert len(await purchases(sessionmaker)) == 1


async def test_a_tariff_paused_after_the_invoice_was_opened_is_still_given(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await _open(client)
    await client.press("Тариф 1")
    await client.press(STARS)
    await sell(sessionmaker, 1, enabled=False)  # the owner pauses it meanwhile
    await payer.pre_checkout("inv-1", 100)
    await payer.pay_stars("inv-1", 100, "charge-1")
    assert len([text for text in _replies(client) if LINK in text]) == 1


@pytest.mark.parametrize("site", [False, True])
async def test_an_invoice_of_a_chat_knows_the_bot_from_the_site(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    site: bool,
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await _open(client)
    await client.press("Тариф 1")
    monkeypatch.setattr(pay, "in_web", lambda: site)
    await client.press(STARS)
    assert [row.place for row in await invoices(sessionmaker)] == ["site" if site else "bot"]
