"""«📦 Заказ»: the card shared by the delivery and statistics lists, with every fallback."""

from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.shop import Order, StarsPayment
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.handlers.admin.common import adm
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_links,
    add_order,
    add_play,
    add_user,
    ago,
    assert_short,
    enforce_foreign_keys,
)


async def card(admin: Chatter, order_id: int) -> str:
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, "st_vid|today.a"))
    assert_short(admin)
    return admin.text()


async def test_a_purchase_shows_who_how_much_and_every_video_with_its_link(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        links = await add_links(s, 2)
        order = await add_order(s, 1, "video", links, ago(minutes=5), delivery=["sent", "pending"])
        await add_invoice(s, 1, ago(minutes=5), stars=160, order=order, promo_code="SALE")
        await s.commit()
    text = await card(admin, order.id)
    assert f"📦 Заказ №{order.id}\n👤 @buyer 🕐 " in text and "(1)" not in text
    assert "\n💵 ⭐ 160 Stars 🏷 SALE\n" in text and "🎬 Видео: 2" in text
    assert f"№{links[0].id} ✅ 🕐 " in text and f"🔗 {links[0].url}" in text
    assert f"№{links[1].id} ⏳\n🔗 {links[1].url}" in text
    assert "Время отправки приблизительное" in text
    assert "✅ отправлено ⏳ ожидает\n" in text  # one line says what the signs mean
    assert " · " not in text and admin.buttons()[0] == "⬅️ Назад"


async def test_the_way_of_paying_is_told_for_cryptobot_a_free_promo_and_a_refund(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        made = []
        for method, extra in (
            ("cryptobot", {"cents": 250}),
            ("promo", {}),
            ("stars", {"stars": 80, "stars_charge_id": "ch-1"}),
        ):
            order = await add_order(s, 1, "video", await add_links(s, 1), ago(minutes=1))
            await add_invoice(s, 1, ago(minutes=1), method=method, order=order, **extra)
            made.append(order)
        s.add(
            StarsPayment(
                charge_id="ch-1", payload="x", currency="XTR", total_amount=80, status="refunded"
            )
        )
        await s.commit()
    assert "\n💵 $2.50 CryptoBot\n" in await card(admin, made[0].id)
    assert "\n💵 бесплатно промокод\n" in await card(admin, made[1].id)
    assert "\n💵 ⭐ 80 Stars ↩️ возвращено\n" in await card(admin, made[2].id)


async def test_a_game_prize_says_the_game_the_try_and_the_prize(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "player")
        prize = GamePrize(tier_id=1, videos_count=2, title="Джекпот")
        s.add(prize)
        await s.flush()
        free = await add_order(s, 1, "game", await add_links(s, 2), ago(minutes=2))
        await add_play(
            s,
            1,
            ago(minutes=2),
            game_id=1,
            videos=2,
            order=free,
            prize_id=prize.id,
            title="Джекпот",
        )
        paid = await add_order(s, 1, "game", await add_links(s, 1), ago(minutes=1))
        await add_play(s, 1, ago(minutes=1), game_id=2, free=False, videos=1, order=paid)
        await s.commit()
    assert "\n🎮 Колесо фортуны 🆓 2 видео («Джекпот»)\n" in await card(admin, free.id)
    text = await card(admin, paid.id)
    assert "\n🎮 Кости 🎟 1 видео\n" in text and "(«" not in text  # no title: none shown


async def test_a_gift_a_manual_order_and_an_unknown_reason_are_named(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "who")
        links = await add_links(s, 1)
        gift = await add_order(s, 1, "gift", links, ago(minutes=3))
        shop = await add_order(s, 1, "shop", await add_links(s, 1), ago(minutes=2))
        odd = await add_order(s, 1, "zzz", await add_links(s, 1), ago(minutes=1))
        await s.commit()
    text = await card(admin, gift.id)
    # A gift has no delivery rows: the videos come from the issues, with no state.
    assert "\n🎁\n" in text and f"№{links[0].id}\n🔗 {links[0].url}" in text
    assert "Время отправки" not in text and "отправлено" not in text  # no state, no legend
    assert "\n🧾 ручной заказ\n" in await card(admin, shop.id)
    assert "\n❔ причина неизвестна\n" in await card(admin, odd.id)


async def test_what_is_gone_is_said_so_instead_of_failing(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await enforce_foreign_keys(sessionmaker)
    async with sessionmaker() as s:
        add_user(s, 1, "who")
        links = await add_links(s, 2)
        bought = await add_order(s, 1, "video", links, ago(minutes=3), delivery="sent")
        # The video left the archive: its delivery keeps the address, not the link.
        await s.execute(
            update(VideoDelivery).where(VideoDelivery.link_id == links[0].id).values(link_id=None)
        )
        won = await add_order(s, 1, "game", await add_links(s, 1), ago(minutes=2))
        await add_play(s, 1, ago(minutes=2), game_id=1, videos=1)  # the play lost its order
        await s.commit()
    text = await card(admin, bought.id)
    assert "оплата не найдена" in text  # the purchase has no invoice any more
    assert "🗑 удалено ✅" in text and f"🔗 {links[0].url}" in text
    assert f"№{links[1].id} ✅" in text
    assert "запись об игре не найдена" in await card(admin, won.id)


async def test_signs_of_the_states_and_the_tries_and_the_error_of_a_video(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "who")
        links = await add_links(s, 5)
        states = ["sent", "pending", "sending", "uncertain", "cancelled"]
        order = await add_order(s, 1, "video", links, ago(minutes=1), delivery=states)
        await s.execute(
            update(VideoDelivery)
            .where(VideoDelivery.link_id == links[3].id)
            .values(attempts=3, last_error="response lost")
        )
        await s.commit()
    text = await card(admin, order.id)
    for link, sign in zip(links, ("✅", "⏳", "📤", "⚠️", "🚫"), strict=True):
        assert f"№{link.id} {sign}" in text
    assert f"№{links[3].id} ⚠️ 🔁 3\n🔗 {links[3].url}\n❗ response lost" in text
    legend = "✅ отправлено ⏳ ожидает 📤 отправляется ⚠️ нужна проверка 🚫 отменено"
    assert legend in text


async def test_an_order_with_no_rows_shows_the_links_it_holds(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "who")
        order = Order(
            user_id=1,
            product_name="x",
            price_cents=0,
            total_cents=0,
            source="video",
            content="https://mega.nz/old1\nhttps://mega.nz/old2",
        )
        s.add(order)
        await s.commit()
    text = await card(admin, order.id)
    assert (
        "🎬 Видео: 2" in text and "https://mega.nz/old1" in text and "https://mega.nz/old2" in text
    )


async def test_an_order_that_does_not_exist_is_an_alert(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", 4040, 1, "st_vid|today.a"))
    assert "Заказ не найден." in admin.alerts()


async def test_a_huge_order_still_fits_a_message_and_shows_the_problems_first(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "u" * 64, "н" * 128)
        links = await add_links(s, 60)
        for link in links:
            link.url = link.url + "x" * (512 - len(link.url))
        states = ["sent"] * 58 + ["uncertain", "pending"]
        order = await add_order(
            s, 1, "game", links, ago(minutes=1), delivery=states, title="т" * 64
        )
        await add_play(s, 1, ago(minutes=1), game_id=1, videos=60, order=order)
        await s.execute(update(VideoDelivery).values(last_error="e" * 512))
        await s.commit()
    text = await card(admin, order.id)
    assert len(text) <= 4096 and "…ещё" in text and "🎬 Видео: 60" in text
    assert text.index("⚠️") < text.index("⏳") < text.index("✅")  # the problems first
    assert "❗ " + "e" * 180 in text and "e" * 181 not in text  # the error is cut as before
