"""«💎 Премиум видео» for the buyer: the way in (none, one, several offers), the card in each of
its states, and the common payment flow reached from it."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.premium.helpers import BUY, CHOOSER, EMPTY, edit_offer, open_premium
from tests.unit.premium_shop import hold, invoice, offer, pay, purchases

OTHER = 777
PAYING = "Все оставшиеся копии сейчас оплачивают."
HELD = "Копия зарезервирована за вами"
STARS = "⭐ Оплатить звёздами"


async def _sales(maker: async_sessionmaker, on: bool) -> None:
    async with maker() as session:
        await Uow(session).settings.set("premium_sales", "1" if on else "0")
        await session.commit()


async def _bought(maker: async_sessionmaker, offer_id: int, user_id: int) -> None:
    number = await invoice(maker, user_id, offer_id)
    assert await hold(maker, number) is None
    assert await pay(maker, number) is not None


async def test_nothing_on_sale_says_sold_out_for_drafts_hidden_offers_and_a_switched_off_shop(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, status="draft")
    await offer(sessionmaker, number=2, status="hidden")
    await open_premium(client)
    assert client.text() == EMPTY and client.buttons() == ["Назад"]
    await offer(sessionmaker, number=3)
    await client.press("Назад")
    premium = client.callback_for("Премиум видео")  # a chooser sent before the switch
    await _sales(sessionmaker, False)
    await client.press_data(premium)
    assert client.text() == EMPTY  # the emergency switch hides even an offer that is on sale
    await _sales(sessionmaker, True)
    await client.press("Назад")
    await client.press("Премиум видео")
    assert "Эксклюзив 3" in client.text()


async def test_one_offer_opens_its_card_at_once_and_back_returns_to_the_chooser(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=7, stock=10)
    await edit_offer(sessionmaker, 1, description="Закрытый показ")
    await open_premium(client)
    assert client.text() == (
        "Эксклюзив 7\n⭐ 160 · 💲 $2\nОсталось 10 из 10\n\n"
        "Эксклюзивное видео в ограниченном тираже.\n\nЗакрытый показ"
    )
    assert client.buttons() == [BUY, "Назад"]
    assert client.markup().inline_keyboard[0][0].style == "success"
    assert client.markup().inline_keyboard[1][0].style == "danger"
    await client.press("Назад")
    assert client.text() == CHOOSER  # the only offer has no list to go back to


async def test_several_offers_make_a_list_and_each_card_goes_back_to_it(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, stock=3)
    await offer(sessionmaker, number=2, stock=5, stars=300)
    await offer(sessionmaker, number=3, status="draft")
    await open_premium(client)
    assert client.text() == "💎 Премиум-видео\n\nВыберите выпуск:"
    assert client.buttons() == [
        "Эксклюзив 1 · ⭐ 160 · осталось 3",
        "Эксклюзив 2 · ⭐ 300 · осталось 5",
        "Назад",
    ]
    await client.press("Эксклюзив 2")
    assert client.text().startswith("Эксклюзив 2\n⭐ 300 · 💲 $2\nОсталось 5 из 5")
    await client.press("Назад")
    assert client.text().startswith("💎 Премиум-видео")
    await client.press("Назад")
    assert client.text() == CHOOSER


async def test_a_sold_out_offer_stays_in_the_list_without_a_buy_button(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    first = await offer(sessionmaker, number=1, stock=1)
    await offer(sessionmaker, number=2, stock=4)
    await _bought(sessionmaker, first, OTHER)
    await open_premium(client)
    assert "Эксклюзив 1 · распродано" in client.buttons()
    await client.press("Эксклюзив 1 · распродано")
    assert client.text().startswith("Эксклюзив 1\n\n🔥 Распродано.")
    assert client.buttons() == ["Назад"]
    await client.press_data("s:premium_buy:1")  # an old buy button gives an alert, no payment
    assert "недоступно" in client.alerts()[-1] or "Последнюю копию" in client.alerts()[-1]


async def test_a_manual_sold_out_is_shown_sold_out_and_cannot_be_bought(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, stock=5, status="sold_out_manual")
    await open_premium(client)
    assert client.text().startswith("Эксклюзив 1\n\n🔥 Распродано.")
    assert BUY not in client.buttons()
    await client.press_data("s:premium_buy:1")
    assert "недоступно" in client.alerts()[-1]


async def test_when_every_left_copy_is_being_paid_the_card_says_so(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    number = await invoice(sessionmaker, OTHER, offer_id)
    assert await hold(sessionmaker, number) is None
    await open_premium(client)
    assert PAYING in client.text() and "Осталось 0 из 1" in client.text()
    assert client.buttons() == ["Назад"]
    assert await purchases(sessionmaker, offer_id) == [(OTHER, "held")]


async def test_a_held_copy_stays_buyable_for_its_holder_and_says_so(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    number = await invoice(sessionmaker, USER_ID, offer_id)
    assert await hold(sessionmaker, number) is None
    await open_premium(client)
    assert HELD in client.text() and BUY in client.buttons()


async def test_a_buyer_who_owns_the_video_sees_it_is_theirs(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await _bought(sessionmaker, offer_id, USER_ID)
    await open_premium(client)
    assert client.text().startswith("Эксклюзив 1\n\n✅ Это видео уже у вас")
    assert client.buttons() == ["📂МОЙ АРХИВ📂", "Назад"]
    await client.press_data("s:premium_buy:1")
    assert "уже у вас" in client.alerts()[-1]


async def test_buying_goes_through_the_payment_screen_to_a_stars_invoice_and_back(
    client: Chatter, payer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_premium(client)
    await client.press(BUY)
    assert client.text().startswith("Эксклюзив 1\n⭐ 160 · 💲 $2\n\nВыберите способ оплаты.")
    assert client.buttons() == [STARS, "💲 Оплатить CryptoBot", "Назад"]  # no promo codes
    await client.press("Назад")
    assert client.text().startswith("Эксклюзив 1\n⭐ 160")  # back to the card
    await client.press(BUY)
    await client.press(STARS)
    assert client.text().startswith("Счёт: ⭐ 160.")
    await payer.pre_checkout("inv-1", 160)  # the first invoice of the test
    assert await purchases(sessionmaker, offer_id) == [(USER_ID, "held")]
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    await client.press("Премиум видео")
    assert HELD in client.text() and "Осталось 2 из 3" in client.text()


async def test_the_client_reads_the_card_in_their_own_language(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1, stock=3)
    client.auto_lang = "🇬🇧 English"
    await client.say("/start")
    await client.tap("🎬 Buy videos")
    await client.press("Premium video")
    assert "3 of 3 left" in client.text()
    assert client.buttons() == ["💎 Buy", "Back"]
