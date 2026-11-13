"""A promo code on the payment screen: the new prices and each refusal."""

from datetime import timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoUse
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.promo.helpers import (
    CRYPTO,
    ENTER,
    OTHER_ID,
    REMOVE,
    STARS,
    apply_code,
    archive,
    make_code,
    notes,
    open_payment,
    struck,
)


async def test_the_screen_offers_a_code_and_a_code_shows_both_new_prices(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    assert ENTER in client.buttons() and REMOVE not in client.buttons()
    await apply_code(client, " sale ")  # a code does not care about case or spaces
    assert client.text().startswith("Видео: 1\n⭐ 80 60 · 💲 $1 $0.75\n🏷 Промокод SALE: −25%")
    assert struck(client) == ["80", "$1"]  # the old prices are struck out, the new ones plain
    assert client.buttons() == [STARS, CRYPTO, REMOVE, "Назад"]
    await client.press(REMOVE)
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1\n\n")
    assert struck(client) == [] and ENTER in client.buttons()


async def test_the_discount_is_taken_off_both_prices_of_a_bigger_order(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker, count=5)
    await make_code(sessionmaker, "HALF", percent=50)
    await open_payment(client, "5 видео")
    await apply_code(client, "HALF")
    assert client.text().startswith("Видео: 5\n⭐ 400 200 · 💲 $5 $2.50\n🏷 Промокод HALF: −50%")


async def test_a_code_stays_when_the_buyer_goes_back_and_forth(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker, count=5)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await apply_code(client, "SALE")
    await client.press("Назад")
    await client.press("5 видео")
    assert client.text().startswith("Видео: 5\n⭐ 400 300 · 💲 $5 $3.75")


async def test_the_input_can_be_left_without_a_code(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await open_payment(client)
    await client.press(ENTER)
    assert client.buttons() == ["Назад"]
    await client.press("Назад")
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1")


@pytest.mark.parametrize(
    ("code", "changes", "refusal"),
    [
        ("NOPE", {}, "Такого промокода нет."),
        ("SALE", {"active": False}, "Промокод выключен."),
        ("SALE", {"expires_at": utc_now() - timedelta(minutes=1)}, "Срок действия промокода"),
        ("SALE", {"max_uses": 1, "uses": 1}, "Промокод закончился."),
        ("SALE", {"scopes": ["full_access"]}, "Этот промокод не действует для этого раздела."),
        ("SALE", {"owner_id": OTHER_ID}, "Такого промокода нет."),  # somebody else's personal code
    ],
)
async def test_each_refusal_says_why_and_the_price_stays(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    code: str,
    changes: dict[str, object],
    refusal: str,
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE", **changes)
    await open_payment(client)
    await client.press(ENTER)
    back = client.callback_for("Назад")
    await client.say(code)
    assert refusal in notes(client)[-1]
    await client.press_data(back)  # no code was taken: the price is the full one
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1\n\n")


async def test_a_person_who_already_used_the_code_is_told_so(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    promo_id = await make_code(sessionmaker, "SALE", per_user=1, uses=1)
    async with sessionmaker() as session:
        session.add(PromoUse(promo_id=promo_id, user_id=USER_ID))
        await session.commit()
    await open_payment(client)
    await apply_code(client, "SALE")
    assert "Вы уже использовали этот промокод." in notes(client)[-1]


async def test_after_a_wrong_code_a_right_one_still_works(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await apply_code(client, "NOPE")
    await client.say("SALE")
    assert "🏷 Промокод SALE: −25%" in client.text()


async def test_wrong_codes_in_a_row_lock_the_input_for_a_while(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await client.press(ENTER)
    for n in range(5):
        await client.say(f"WRONG{n}")
    await client.say("SALE")  # even the right one waits
    assert "Слишком много неверных попыток. Попробуйте через 10 мин." in notes(client)[-1]


async def test_a_switched_off_code_stops_giving_its_discount(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    promo_id = await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await apply_code(client, "SALE")
    async with sessionmaker() as session:
        promo = await Uow(session).promos.get(promo_id)
        assert promo is not None
        promo.active = False
        await session.commit()
    await client.press("Назад")
    await client.press("1 видео")
    assert client.text().startswith("Видео: 1\n⭐ 80 · 💲 $1\n\n")


async def test_a_menu_key_in_the_middle_of_entering_a_code_leaves_the_step(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await archive(sessionmaker)
    await make_code(sessionmaker, "SALE")
    await open_payment(client)
    await client.press(ENTER)  # the next message would be a promo code
    await client.tap("💎 Полный доступ")
    assert client.text().startswith("💎 Полный доступ")
    await client.say("SALE")
    # the text was not taken for the code: the bot only points at the buttons
    assert notes(client)[-1] == "Пользуйтесь кнопками под сообщениями или нажмите /start."
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(PromoUse)) == 0
