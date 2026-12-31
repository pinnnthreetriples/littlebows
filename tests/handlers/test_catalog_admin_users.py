"""«👥 Пользователи»: the list, the card, the archive and the typed search, videos and tries."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.user_inputs import on_find, on_tries, on_videos
from shop_bot.handlers.admin.users import users_section
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed
from tests.handlers.video_helpers import give_links
from tests.video_stock import stock

GUEST = 5001


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _guest(panel: Panel, **fields: object) -> User:
    uow = panel.ctx.uow
    await uow.users.touch(GUEST, "guest", "Гость", None)
    user = await uow.users.get(GUEST)
    assert user is not None
    for name, value in fields.items():
        setattr(user, name, value)
    await uow.flush()
    return user


async def test_the_list_is_empty_until_someone_starts(panel: Panel) -> None:
    empty = await users_section(panel.ctx, packed("users", "list"))
    assert empty.text == "👥 Пользователей пока нет."
    assert labels(empty) == ["🔎 Найти по ID или @тегу", "🏠 Админка"]


async def test_the_list_pages_wrap_around_and_mark_blocked_users(panel: Panel) -> None:
    uow = panel.ctx.uow
    for n in range(12):
        await uow.users.touch(6000 + n, None, f"Гость {n}", None)
    banned = await uow.users.get(6011)
    assert banned is not None
    banned.banned = True
    await uow.flush()
    first = await users_section(panel.ctx, packed("users", "list"))
    assert first.text.startswith("👥 Пользователи: 12") and "Заблокировано вами: 1" in first.text
    assert "🚫 Гость 11" in labels(first) and "1 / 2" in labels(first)
    last = await users_section(panel.ctx, AdmCb(section="users", action="list", page=2))
    assert "2 / 2" in labels(last) and "Гость 0" in labels(last)


async def test_the_card_shows_status_and_the_note(panel: Panel) -> None:
    user = await _guest(panel, lang="ru", source="ads", blocked=True, bonus_tries=3)
    card = await users_section(panel.ctx, packed("users", "card", user.id))
    assert "👤 Гость · @guest" in card.text and f"ID: {GUEST}" in card.text
    assert (
        "пришёл: ads" in card.text and "✅ может пользоваться ботом (остановил бота)" in card.text
    )
    assert "🍀 Попыток на счёте: 3" in card.text
    assert {"🎬 Выдать видео", "🍀 Выдать попытки", "📂 Архив", "🚫 Заблокировать"} <= set(
        labels(card)
    )


async def test_ban_and_unban_change_the_card_and_the_user(panel: Panel) -> None:
    await _guest(panel)
    banned = await users_section(panel.ctx, packed("users", "ban", GUEST))
    assert "🚫 Заблокирован: бот и игры для него закрыты." in banned.text
    assert "Статус: 🚫 заблокирован вами" in banned.text and "✅ Разблокировать" in labels(banned)
    assert (await panel.ctx.uow.users.get(GUEST)).banned
    freed = await users_section(panel.ctx, packed("users", "unban", GUEST))
    assert "✅ Разблокирован." in freed.text and "🚫 Заблокировать" in labels(freed)


async def test_an_unknown_user_is_not_found(panel: Panel) -> None:
    with pytest.raises(Notice, match="Пользователь не найден."):
        await users_section(panel.ctx, packed("users", "card", 404))


async def test_the_archive_is_empty_then_lists_with_a_pager(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await _guest(panel)
    empty = await users_section(panel.ctx, packed("users", "archive", GUEST))
    assert empty.text.endswith("Пока пусто.") and "⬅️ К карточке" in labels(empty)
    await panel.ctx.uow.commit()
    await give_links(sessionmaker, GUEST, [f"https://mega.nz/file/v{n}#key" for n in range(17)])
    async with sessionmaker() as session:
        other = Panel(Uow(session), sessionmaker)
        full = await users_section(other.ctx, packed("users", "archive", GUEST))
        assert full.text.startswith("📂 Архив Гость: 17") and "1 / 2" in labels(full)
        await other.close()


async def test_the_search_opens_the_card_or_says_no(panel: Panel) -> None:
    await _guest(panel)
    ask = await users_section(panel.ctx, packed("users", "find"))
    assert ask.text.startswith("Пришлите ID пользователя")
    with pytest.raises(Notice, match="Не нашёл такого пользователя"):
        await on_find(panel.message("@nobody"), panel.ctx, await panel.input_payload())
    await on_find(panel.message(f"{GUEST}"), panel.ctx, await panel.input_payload())
    assert (await panel.state.get_data()).get("admin_input") is None


@pytest.mark.parametrize("raw", ["0", "много", "1001"])
async def test_wrong_tries_are_refused(panel: Panel, raw: str) -> None:
    await _guest(panel)
    await users_section(panel.ctx, packed("users", "tries", GUEST))
    with pytest.raises(Notice, match="Нужно целое число попыток от 1 до 1000"):
        await on_tries(panel.message(raw), panel.ctx, await panel.input_payload())


async def test_tries_are_given_and_the_user_is_told(panel: Panel) -> None:
    await _guest(panel)
    ask = await users_section(panel.ctx, packed("users", "tries", GUEST))
    assert ask.text.startswith("Гость: сколько попыток")
    await on_tries(panel.message("4"), panel.ctx, await panel.input_payload())
    assert (await panel.ctx.uow.users.get(GUEST)).tries_balance == 4
    told = [c for c in panel.bot.session.calls if getattr(c, "chat_id", None) == GUEST]
    assert told and "Попыток в подарок: 4" in str(told[0].text)


async def test_videos_are_given_and_sent_to_the_chat(panel: Panel) -> None:
    await _guest(panel)
    await stock(panel.ctx.uow, [f"https://mega.nz/file/g{n}#key" for n in range(3)])
    await panel.ctx.uow.commit()
    await users_section(panel.ctx, packed("users", "videos", GUEST))
    with pytest.raises(Notice, match="Нужно целое число видео"):
        await on_videos(panel.message("0"), panel.ctx, await panel.input_payload())
    await on_videos(panel.message("2"), panel.ctx, await panel.input_payload())
    assert await panel.ctx.uow.videos.issued_count(GUEST) == 2
    sent = [c for c in panel.bot.session.calls if getattr(c, "chat_id", None) == GUEST]
    assert sent
