"""The card of an offer: typed name, description, prices, edition, and the media (a photo, a GIF, a
video, a file, the spoiler and the text position)."""

import pytest
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.premium_offer_card import premium_cb
from shop_bot.services.entities import utf16_len
from tests.handlers.harness import Chatter
from tests.handlers.harness_calls import as_plain
from tests.handlers.premium.helpers import offer_row, open_card, open_premium
from tests.unit.premium_shop import hold, invoice, offer, pay

CARD = "✅ Эксклюзив 1"
SCREEN_TEXT = {"SendMessage", "SendRichMessage", "EditMessageText"}


async def _sell(maker: async_sessionmaker, offer_id: int, *buyers: int) -> None:
    for user_id in buyers:
        number = await invoice(maker, user_id, offer_id)
        assert await hold(maker, number) is None
        assert await pay(maker, number) is not None


async def test_the_name_the_description_and_both_prices_are_typed_and_shown_to_buyers(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, CARD)
    await admin.press("✏️ Название")
    await admin.say("Ночной показ")
    assert "💎 Ночной показ" in admin.text()
    await admin.press("✏️ Цена ⭐")
    await admin.say("300")
    assert "⭐ Цена: 300" in admin.text()
    assert "открытые счета держат прежнюю" in admin.text()
    await admin.press("✏️ Цена $")
    await admin.say("$4,5")
    assert "💲 Цена: $4.50" in admin.text()
    await admin.press("✏️ Описание")
    bold = MessageEntity(type="bold", offset=0, length=5)
    await admin.say("Жирный текст", entities=[bold])
    assert "Жирный текст" in admin.text()
    saved = await offer_row(sessionmaker, offer_id)
    assert (saved.name, saved.price_stars, saved.price_cents) == ("Ночной показ", 300, 450)
    assert saved.description == "Жирный текст" and saved.entities[0]["type"] == "bold"
    await open_premium(client)
    assert client.text().startswith("Ночной показ\n⭐ 300 · 💲 $4.50\nОсталось 3 из 3")
    assert client.text().endswith("Жирный текст")
    shown = [c for c in client.session.calls if type(c).__name__ in SCREEN_TEXT]
    entities = as_plain(shown[-1]).entities
    assert [(e.type, e.offset, e.length) for e in entities if e.type == "bold"][-2:] == [
        ("bold", 0, 12),
        ("bold", utf16_len(client.text().split("Жирный текст")[0]), 5),  # 💲 is two units
    ]


WRONG = [
    ("✏️ Цена ⭐", "много", "Нужно целое число звёзд"),
    ("✏️ Цена $", "0", "не меньше 1 цента"),
    ("📦 Тираж", "0", "Тираж: целое число от 1 до 10000"),
    ("➕ Догрузить", "-5", "Сколько добавить: целое число от 1 до 10000"),
    ("✏️ Название", "н" * 65, "от 1 до 64 символов"),
    ("✏️ Описание", "я" * 701, "сократите на 1"),
]


@pytest.mark.parametrize(("button", "wrong", "hint"), WRONG)
async def test_a_wrong_value_is_asked_again_and_changes_nothing(
    admin: Chatter, sessionmaker: async_sessionmaker, button: str, wrong: str, hint: str
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, CARD)
    await admin.press(button)
    await admin.say(wrong)
    assert hint in admin.text() and "Попробуйте ещё раз" in admin.text()
    saved = await offer_row(sessionmaker, offer_id)
    assert (saved.name, saved.price_stars, saved.price_cents, saved.stock_total) == (
        "Эксклюзив 1",
        160,
        200,
        3,
    )
    assert not saved.description


async def test_the_edition_cannot_go_below_what_is_sold_and_copies_are_added_atomically(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await _sell(sessionmaker, offer_id, 701, 702)
    await open_card(admin, CARD)
    assert "📦 Тираж: 3 · продано 2 · в резерве 0 · осталось 1" in admin.text()
    await admin.press("📦 Тираж")
    await admin.say("1")
    assert "не может быть меньше 2" in admin.text()
    assert (await offer_row(sessionmaker, offer_id)).stock_total == 3
    await admin.say("2")
    assert "осталось 0" in admin.text()
    await admin.press("➕ Догрузить")
    await admin.say("5")
    assert "➕ Добавлено копий: 5." in admin.text() and "Тираж: 7 · продано 2" in admin.text()
    await admin.press("➕ Догрузить")
    await admin.say("10000")
    assert "не может быть больше 10000" in admin.text()
    assert (await offer_row(sessionmaker, offer_id)).stock_total == 7


async def test_a_held_copy_counts_against_the_lowest_edition(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await _sell(sessionmaker, offer_id, 701)
    number = await invoice(sessionmaker, 702, offer_id)
    assert await hold(sessionmaker, number) is None
    await open_card(admin, CARD)
    assert "продано 1 · в резерве 1 · осталось 1" in admin.text()
    await admin.press("📦 Тираж")
    await admin.say("1")
    assert "не может быть меньше 2" in admin.text()


async def test_the_media_is_a_photo_a_gif_a_video_or_a_file_with_its_flags_kept(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, CARD)
    assert "🖼 Медиа: нет" in admin.text()
    await admin.press("🖼 Медиа")
    assert "Медиа: нет." in admin.text() and "Спойлер" not in "".join(admin.buttons())
    await admin.send_photo("PHOTO")
    assert "🖼 Медиа сохранено." in admin.text() and "🖼 Медиа: фото" in admin.text()
    await admin.press("🖼 Медиа")
    await admin.press("🙈 Спойлер: выкл")
    assert "Спойлер: вкл" in "".join(admin.buttons()) and "Медиа: фото, спойлер." in admin.text()
    await admin.press("⬆️ Текст над медиа")
    assert "Текст над медиа." in admin.text()
    await admin.send_animation("GIF")
    assert "🖼 Медиа: GIF, спойлер, текст над медиа" in admin.text()
    await open_premium(client)
    call = [c for c in client.session.calls if type(c).__name__ == "SendAnimation"][-1]
    assert (call.animation, call.has_spoiler, call.show_caption_above_media) == ("GIF", True, True)
    await admin.press("🖼 Медиа")
    await admin.send_video("VIDEO")
    assert (await offer_row(sessionmaker, offer_id)).media_kind == "video"
    await admin.press("🖼 Медиа")
    await admin.press("🗑 Убрать медиа")
    assert "🗑 Медиа убрано." in admin.text() and "🖼 Медиа: нет" in admin.text()
    saved = await offer_row(sessionmaker, offer_id)
    assert (saved.media_file_id, saved.media_spoiler, saved.media_caption_above) == (
        None,
        False,
        False,
    )


async def test_a_video_sent_as_a_file_is_uploaded_and_a_big_or_foreign_file_is_refused(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    await open_card(admin, CARD)
    await admin.press("🖼 Медиа")
    await admin.send_video("BIG", size=11 * 1024 * 1024)
    assert "Файл больше 10 МБ." in admin.text()
    await admin.send_document("notes.pdf", "application/pdf", size=10)
    assert "Нужно фото, GIF или видео" in admin.text()
    assert (await offer_row(sessionmaker, offer_id)).media_file_id is None
    await admin.send_document("clip.mp4", "video/mp4", size=10)
    saved = await offer_row(sessionmaker, offer_id)
    assert saved.media_kind == "video" and saved.media_file_id
    await admin.press_data(premium_cb("mspoiler", offer_id))
    assert (await offer_row(sessionmaker, offer_id)).media_spoiler is True
