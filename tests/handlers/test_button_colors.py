from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import EditMessageText, SendMessage, SendRichMessage

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.video_helpers import give_links

EMOJI_ID = "5368324170671202286"


def _button(chatter: Chatter, label: str):
    for row in chatter.markup().inline_keyboard:
        for button in row:
            if button.text.startswith(label):
                return button
    raise AssertionError(f"{label} не найдена")


async def _open_archive(chatter: Chatter, sessionmaker, entries: int = 16) -> None:
    """The archive with `entries` links: more than one page of fifteen."""
    await chatter.say("/start")
    await give_links(
        sessionmaker, chatter.user_id, [f"https://mega.nz/file/{n}#key" for n in range(entries)]
    )
    await chatter.tap("📂 Мой архив")


async def test_screen_still_sent_when_telegram_rejects_icons(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:pager_next", EMOJI_ID)
        await uow.commit()
    original = client.session.make_request

    async def picky(bot, method, timeout=None):
        markup = getattr(method, "reply_markup", None)
        inline = getattr(markup, "inline_keyboard", [])
        has_icon = any(b.icon_custom_emoji_id for r in inline for b in r)
        if isinstance(method, SendMessage | SendRichMessage | EditMessageText) and has_icon:
            raise TelegramBadRequest(method=method, message="custom emoji not allowed")
        return await original(bot, method, timeout)

    client.session.make_request = picky  # type: ignore[method-assign]
    await _open_archive(client, sessionmaker)
    assert "1 / 2" in client.buttons()
    assert all(b.icon_custom_emoji_id is None for r in client.markup().inline_keyboard for b in r)


async def test_arrows_edited_separately(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Мой архив")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("⚙️ Стрелка вправо")
    await admin.press("✏️ Текст кнопки")
    await admin.say("Дальше ➡️")
    await admin.press("зелёная")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «Мой архив»")
    await _open_archive(client, sessionmaker)
    forward, back = _button(client, "Дальше ➡️"), _button(client, "◀️")
    assert forward.style == "success"
    assert back.style is None
    await client.press("Дальше ➡️")
    assert "2 / 2" in client.buttons()


async def test_old_pager_look_still_applies(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_style:pager", "primary")
        await uow.commit()
    await _open_archive(client, sessionmaker)
    assert _button(client, "◀️").style == "primary"
    assert _button(client, "1 / 2").style == "primary"


async def test_arrow_with_icon_hides_plain_arrow(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:pager_next", EMOJI_ID)
        await uow.commit()
    await _open_archive(client, sessionmaker)
    row = client.markup().inline_keyboard[0]  # the pager, the first row of the archive
    assert row[2].icon_custom_emoji_id == EMOJI_ID
    assert row[2].text == "ㅤ"
    assert row[0].text == "◀️"
