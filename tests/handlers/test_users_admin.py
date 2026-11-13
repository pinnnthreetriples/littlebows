"""«👥 Пользователи»: the list, the search, the card and what an admin does from it."""

from sqlalchemy import select

from shop_bot.db.models.shop import User
from shop_bot.db.models.support import SupportDraft, SupportMessage
from shop_bot.handlers.admin.support_panels import support_cb
from shop_bot.keyboards.callbacks import AdmCb, NavCb
from shop_bot.repos.uow import Uow
from shop_bot.services.support_dispatch import dispatch_once
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.video_helpers import LINK, buy_video, give_links

CARD = "👤 Тест · @tester"


async def _open_card(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say(f"{USER_ID}")


async def _sent_to(chatter: Chatter, user_id: int, method: str = "SendMessage") -> list[str]:
    return [
        getattr(c, "text", "") or ""
        for c in chatter.session.calls
        if type(c).__name__ == method and getattr(c, "chat_id", None) == user_id
    ]


async def test_the_list_shows_everyone_newest_first_with_a_pager(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in range(12):
            await uow.users.touch(5000 + n, None, f"Гость {n}", None)
        await uow.commit()
    await admin.say("/admin")
    assert "👥 Пользователей: 13" in admin.text()
    await admin.press("👥 Пользователи")
    assert admin.text().startswith("👥 Пользователи: 13") and "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert "Тест · @tester" in admin.buttons()
    await admin.press("Тест · @tester")
    assert admin.text().startswith(CARD)
    await admin.press("⬅️ К пользователям")
    assert admin.text().startswith("👥 Пользователи: 13")


async def test_search_by_id_and_by_tag_and_a_miss(admin: Chatter, client: Chatter) -> None:
    await _open_card(admin, client)
    assert admin.text().startswith(CARD)
    await admin.press("⬅️ К пользователям")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@Tester")
    assert admin.text().startswith(CARD)
    await admin.press("⬅️ К пользователям")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@nobody")
    assert "Не нашёл такого пользователя" in admin.text()
    await admin.press_data(AdmCb(section="users").pack())  # «Отмена» of the question
    assert admin.text().startswith("👥 Пользователи")


async def test_the_card_shows_language_purchases_videos_tries_and_reminder(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await buy_video(sessionmaker, USER_ID)
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None
        user.game_tries, user.bonus_tries = 3, 2
        user.luck_reminder = False
        await session.commit()
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("Тест · @tester")
    text = admin.text()
    assert "ID: 1001" in text and "Язык: 🇷🇺 Русский" in text and "С нами с " in text
    assert "🛒 Покупок: 1 · ⭐ 80 · $0" in text
    assert "🎬 Видео в архиве: 1" in text and "🍀 Попыток на счёте: 5" in text
    assert "(выиграно и подарено: 2, куплено: 3)" in text
    assert "🔔 Напоминание об играх: выкл" in text and "✅ может пользоваться ботом" in text
    assert {"🎬 Выдать видео", "🍀 Выдать попытки", "💬 Написать", "📂 Архив"} <= set(
        admin.buttons()
    )
    assert "🚫 Заблокировать" in admin.buttons()


async def test_give_videos_hands_them_over_and_sends_them(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await give_links(sessionmaker, 777, [LINK])  # the archive has one video, user 777 had it
    await _open_card(admin, client)
    await admin.press("🎬 Выдать видео")
    await admin.say("0")
    assert "Нужно целое число видео" in admin.text()
    await admin.say("1")
    assert "🎬 Выдано видео: 1" in admin.text() and "🎬 Видео в архиве: 1" in admin.text()
    assert any(LINK in text for text in await _sent_to(admin, USER_ID))


async def test_give_videos_needs_videos_in_the_archive(admin: Chatter, client: Chatter) -> None:
    await _open_card(admin, client)
    await admin.press("🎬 Выдать видео")
    await admin.say("2")
    assert "В архиве нет видео" in admin.text()
    await admin.press_data(AdmCb(section="users", action="card", item_id=USER_ID).pack())
    assert admin.text().startswith(CARD) and "🎬 Видео в архиве: 0" in admin.text()


async def test_give_tries_adds_them_and_tells_the_user(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _open_card(admin, client)
    await admin.press("🍀 Выдать попытки")
    await admin.say("abc")
    assert "Нужно целое число попыток" in admin.text()
    await admin.say("5")
    assert "🍀 Выдано попыток: 5. Теперь на счёте: 5." in admin.text()
    assert "🍀 Попыток на счёте: 5" in admin.text()
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and (user.bonus_tries, user.game_tries) == (5, 0)  # a gift: won
    assert "🍀 Попыток в подарок: 5" in await _sent_to(admin, USER_ID)


async def test_send_a_message_to_the_user(
    admin: Chatter, client: Chatter, sessionmaker, bot, config
) -> None:
    await _open_card(admin, client)
    await admin.press("💬 Написать")
    await admin.say("Спасибо, что с нами!", message_id=900)
    async with sessionmaker() as session:
        draft = await session.scalar(select(SupportDraft))
        assert draft is not None and draft.content["text"] == "Спасибо, что с нами!"
        assert await session.scalar(select(SupportMessage)) is None
        draft_id = draft.id
    await admin.press_data(support_cb("send", draft_id))
    assert "В очереди" in admin.buttons()
    async with sessionmaker() as session:
        entry = await session.scalar(select(SupportMessage))
        assert entry is not None and entry.direction == "out"
        assert entry.text == "Спасибо, что с нами!" and not entry.visible
    copies = [c for c in admin.session.calls if type(c).__name__ == "CopyMessage"]
    assert not copies
    assert await dispatch_once(bot, sessionmaker, config)
    assert await dispatch_once(bot, sessionmaker, config)
    delivered = [
        call
        for call in admin.session.calls
        if type(call).__name__ == "SendMessage"
        and call.chat_id == USER_ID
        and call.text == "Спасибо, что с нами!"
    ]
    assert len(delivered) == 1
    async with sessionmaker() as session:
        entry = await session.scalar(select(SupportMessage))
        assert entry is not None and entry.visible


async def test_the_archive_of_the_user_is_listed(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await buy_video(sessionmaker, USER_ID)
    await _open_card(admin, client)
    await admin.press("📂 Архив")
    assert admin.text().startswith("📂 Архив Тест: 1") and LINK in admin.text()
    await admin.press("⬅️ К карточке")
    assert admin.text().startswith(CARD)


async def test_a_blocked_user_cannot_use_the_bot_until_unblocked(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _open_card(admin, client)
    await admin.press("🚫 Заблокировать")
    assert "🚫 заблокирован вами" in admin.text() and "✅ Разблокировать" in admin.buttons()
    await client.say("/start")
    assert client.text() == "Доступ закрыт."
    await client.press_data(NavCb(key="main").pack())
    assert client.alerts()[-1] == "Доступ закрыт."
    assert USER_ID not in await _audience(sessionmaker)
    await admin.press("✅ Разблокировать")
    assert "✅ может пользоваться ботом" in admin.text() and "🚫 Заблокировать" in admin.buttons()
    await client.say("/start")
    assert client.text() != "Доступ закрыт."
    assert USER_ID in await _audience(sessionmaker)


async def _audience(maker) -> list[int]:
    async with maker() as session:
        return await Uow(session).users.audience()


async def test_an_admin_cannot_be_blocked(admin: Chatter, sessionmaker) -> None:
    await admin.say("/start")  # the admin is a user too
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("Тест · @tester")
    await admin.press("🚫 Заблокировать")
    assert "Админа заблокировать нельзя." in admin.alerts()[-1]
    async with sessionmaker() as session:
        user = await session.scalar(select(User).where(User.id == ADMIN_ID))
        assert user is not None and not user.banned


async def test_the_card_actions_do_nothing_for_a_client(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    for action in ("ban", "videos", "tries", "msg", "archive", "card"):
        await client.press_data(AdmCb(section="users", action=action, item_id=USER_ID).pack())
        assert client.alerts()[-1].startswith("Эта кнопка устарела")
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and not user.banned
