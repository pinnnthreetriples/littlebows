"""A promo code works for tariffs (the scope «full_access»), and a 100% one gives the link free."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from tests.handlers.harness import Chatter
from tests.handlers.promo.helpers import apply_code, make_code, notes, struck, uses
from tests.handlers.tariffs.helpers import (
    CRYPTO,
    ENTER,
    FREE,
    LINK,
    OPEN,
    STARS,
    invoices,
    know_user,
    purchases,
    sell,
)


async def _tariff(client: Chatter) -> None:
    await client.say("/start")
    await client.tap(OPEN)
    await client.press("Тариф 1")


async def test_a_code_for_full_access_takes_a_percent_off_both_prices(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await make_code(sessionmaker, "HALF", percent=50, scopes=["full_access"])
    await _tariff(client)
    await apply_code(client, "HALF")
    assert client.text().startswith("Тариф 1\n⭐ 100 50 · 💲 $5 $2.50\n🏷 Промокод HALF: −50%")
    assert struck(client) == ["100", "$5"]
    assert "Всё включено" in client.text()
    await client.press(STARS)
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.stars, invoice.cents, invoice.promo_code) == (50, 250, "HALF")
    await payer.pre_checkout("inv-1", 50)
    await payer.pay_stars("inv-1", 50, "charge-1")
    (bought,) = await purchases(sessionmaker)
    assert (bought.stars, bought.cents, bought.promo_code) == (50, 250, "HALF")
    assert await uses(sessionmaker) == 1


async def test_a_code_for_videos_only_is_refused_for_a_tariff(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await make_code(sessionmaker, "VIDEOS", scopes=["video"])
    await _tariff(client)
    await apply_code(client, "VIDEOS")
    assert "Этот промокод не действует для этого раздела." in notes(client)[-1]
    await _tariff(client)
    assert client.text().startswith("Тариф 1\n⭐ 100 · 💲 $5\n")  # nothing was applied


async def test_a_hundred_percent_code_gives_the_link_free_once(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker)
    await make_code(sessionmaker, "FREE", percent=100, scopes=["full_access"], max_uses=2)
    await _tariff(client)
    await apply_code(client, "FREE")
    assert STARS not in client.buttons() and CRYPTO not in client.buttons()
    assert ENTER not in client.buttons() and FREE in client.buttons()
    free = client.callback_for(FREE)
    await client.press_data(free)
    assert LINK in client.text() and client.text().startswith("Тариф 1\n\n✅ Спасибо")
    await client.press_data(free)  # a second tap on the old button gives nothing
    assert "не бесплатный" in client.alerts()[-1]
    (bought,) = await purchases(sessionmaker)
    assert (bought.method, bought.stars, bought.cents, bought.promo_code) == (
        "promo",
        0,
        0,
        "FREE",
    )
    assert await uses(sessionmaker) == 1
