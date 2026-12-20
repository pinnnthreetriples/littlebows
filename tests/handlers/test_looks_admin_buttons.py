"""«⚙️ Стрелка влево» and the other looks of the bot's own buttons: colour, icon, text."""

from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.common import adm
from shop_bot.keyboards.builder import cb
from shop_bot.repos.uow import Uow
from shop_bot.services.looks import apply_looks, icon_key, style_key, text_key
from shop_bot.services.render import Rendered
from tests.handlers.harness import Chatter

ICON = "5368324170671202286"
LOOK = "pager_prev"


async def _saved(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def _open(admin: Chatter) -> None:
    await admin.press_data(adm("looks", "item", 0, value=LOOK))


async def test_an_unknown_look_asks_to_open_a_screen(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press_data(adm("looks", "item", 0, value="nothing"))
    assert "Экраны и кнопки" in admin.alerts()[-1]


async def test_a_colour_is_set_and_plain_clears_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await _open(admin)
    assert "Цвет: обычная, иконка: нет" in admin.text()
    assert "Убрать иконку" not in admin.buttons()
    await admin.press_data(adm("looks", "set", 0, value=f"{LOOK}.success"))
    assert "Цвет: " in admin.text() and "обычная" not in admin.text()
    assert await _saved(sessionmaker, style_key(LOOK)) == "success"
    await admin.press_data(adm("looks", "set", 0, value=f"{LOOK}.plain"))
    assert "Цвет: обычная" in admin.text()


async def test_an_icon_is_set_from_a_premium_emoji_and_removed(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await _open(admin)
    await admin.press("😀 Иконка")
    assert "премиум-эмодзи" in admin.text()
    await admin.say("🙂")
    hints = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert "Это не премиум-эмодзи" in hints[-1]
    entity = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=ICON)
    await admin.say("🙂", entities=[entity])
    assert "иконка: есть" in admin.text() and "Убрать иконку" in admin.buttons()
    assert await _saved(sessionmaker, icon_key(LOOK)) == ICON
    await admin.press("Убрать иконку")
    assert "иконка: нет" in admin.text()
    assert await _saved(sessionmaker, icon_key(LOOK)) == ""


async def test_the_text_of_a_button_is_changed_and_dash_brings_the_default_back(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await _open(admin)
    await admin.press("✏️ Текст кнопки")
    assert "Пришлите новый текст кнопки" in admin.text()
    await admin.say("Назад ⬅️")
    assert await _saved(sessionmaker, text_key(LOOK)) == "Назад ⬅️"
    assert "Назад ⬅️" in admin.buttons()
    await admin.press("✏️ Текст кнопки")
    await admin.say("-")
    assert await _saved(sessionmaker, text_key(LOOK)) == ""
    assert "◀️" in admin.buttons()


async def test_a_text_button_cannot_be_too_long(admin: Chatter) -> None:
    await admin.say("/admin")
    await _open(admin)
    await admin.press("✏️ Текст кнопки")
    await admin.say("я" * 200)
    hints = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert "Попробуйте ещё раз" in hints[-1]


async def test_the_look_is_put_on_the_buttons_of_a_screen(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(style_key(LOOK), "danger")
        await uow.settings.set(icon_key(LOOK), ICON)
        plain = Rendered(text="t", rows=[[cb("x", "n:x")]])
        assert await apply_looks(uow, plain) is plain
        screen = await apply_looks(uow, Rendered(text="t", rows=[[cb("◀️", "n:x", look=LOOK)]]))
    button = screen.rows[0][0]
    assert (button.style, button.icon) == ("danger", ICON)
    assert button.text != "◀️"  # only the icon is left
