"""The way into the panel: its menu, the button on the shop menu, the ids."""

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.discord_ui.screens import screen_for, start_screen
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    ADMIN,
    GUEST,
    OWNER,
    adm,
    calls,
    config,
    edit,
    labels,
    person,
    press,
    text_of,
)


async def modal(uow: Uow, user, cfg, packed: str) -> ModalSpec:
    reply = await press(uow, user, cfg, packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


def fits_discord(screen: Rendered) -> None:
    assert len(screen.rows) <= MAX_ROWS
    assert all(0 < len(row) <= ROW_WIDTH for row in screen.rows)
    ids = calls(screen)
    assert len(ids) == len(set(ids))
    assert all(parse_custom_id(i) is not None for i in ids)


async def add_telegram_user(uow: Uow, user_id: int = 555, name: str = "Bob") -> User:
    user = User(id=user_id, first_name=name, username=name.lower())
    uow.add(user)
    await uow.flush()
    return user


async def test_every_section_of_the_menu_opens_and_an_unknown_one_is_soon(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    menu = await press(uow, owner, config(), adm("menu"))
    assert text_of(menu).startswith("⚙️ Админка магазина · вы — главный админ")
    assert {
        "📊 Статистика",
        "🎬 Видео",
        "💎 Полный доступ",
        "🍀 Зона удачи",
        "🏷 Промокоды",
        "🎨 Тексты и кнопки",
        "📣 Рассылка",
        "👥 Пользователи",
        "⚙️ Настройки",
    } <= set(labels(menu))
    assert "🏠 Открыть магазин" in labels(menu)
    assert isinstance(menu, Rendered)
    fits_discord(menu)
    for section in ("videos", "tariffs", "games", "broadcast"):
        assert isinstance(await press(uow, owner, config(), adm(section)), Rendered)
    soon = await press(uow, owner, config(), adm("no_such_section"))
    assert isinstance(soon, Notice) and "скоро" in soon.text


async def test_a_second_admin_is_not_main(uow: Uow) -> None:
    other = await person(uow, ADMIN)
    menu = await press(uow, other, config(), adm("menu"))
    assert "вы — админ" in text_of(menu)
    assert isinstance(await press(uow, other, config(), adm("admins")), Notice)


async def test_the_shop_menu_has_the_panel_button_for_admins_only(uow: Uow) -> None:
    cfg = config()
    owner, guest = await person(uow, OWNER), await person(uow, GUEST)
    mine = await start_screen(uow, owner, cfg)
    assert "⚙️ Админка" in labels(mine)
    assert adm("menu") in calls(mine)
    assert "⚙️ Админка" not in labels(await start_screen(uow, guest, cfg))
    assert "⚙️ Админка" not in labels(await start_screen(uow, owner, None))
    clicked = await screen_for(uow, parse_custom_id(adm("menu")) or ("", "", 0), owner, cfg)
    assert isinstance(clicked, Rendered) and clicked.text.startswith("⚙️ Админка магазина")


def test_the_panel_ids_are_routed_and_the_repeat_suffix_is_cut() -> None:
    packed = adm("users", "card", 7, 2, "x")
    assert parse_custom_id(packed) == ("adm", packed, 0)
    assert parse_custom_id(packed + "#2") == ("adm", packed, 0)
    editor = edit("setact", 3, 4, "screen~main")
    assert parse_custom_id(editor) == ("adm", editor, 0)
    assert parse_custom_id(editor + "#2") == ("adm", editor, 0)
    assert parse_custom_id("e:garbage") is None
    assert parse_custom_id("a:garbage") is None
    assert len(packed) < 100
