"""«🎨 Тексты и кнопки» in Discord: the screens, their texts and buttons, the looks."""

from shop_bot.db.models.content import Screen
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import screen_body
from shop_bot.services.render import BLANK, Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    adm,
    calls,
    config,
    edit,
    fits_discord,
    labels,
    person,
    press,
    submit,
    text_of,
)


async def screen_of(uow: Uow, key: str = "main") -> Screen:
    screen = await uow.screens.get(key)
    assert screen is not None
    return screen


async def modal(uow: Uow, user, packed: str) -> ModalSpec:
    reply = await press(uow, user, config(), packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


async def test_the_list_numbers_the_screens_and_hides_the_notices(uow: Uow) -> None:
    uow.add(Screen(key="notice:ab12", title="Скрытое уведомление", text="x", entities=[]))
    await uow.flush()
    owner = await person(uow, OWNER)
    listing = await press(uow, owner, config(), adm("screens"))
    assert isinstance(listing, Rendered)
    assert "1. " in listing.text and "Скрытое уведомление" not in listing.text
    assert "🌐 Перевести всё заново" in labels(listing) and "1" in labels(listing)
    assert not any("Правка прямо на экранах" in label for label in labels(listing))
    fits_discord(listing)
    main = await screen_of(uow)
    assert edit("hub", main.id) in calls(listing)


async def test_the_pages_of_the_list_move(uow: Uow) -> None:
    for n in range(25):
        uow.add(Screen(key=f"extra{n}", title=f"Экран {n}", text="x", entities=[]))
    await uow.flush()
    owner = await person(uow, OWNER)
    second = await press(uow, owner, config(), adm("screens", page=2))
    assert isinstance(second, Rendered) and "11. " in second.text
    fits_discord(second)


async def test_a_text_is_edited_in_a_modal_previewed_and_saved(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    old = screen_body(main)[0]
    spec = await modal(uow, owner, edit("text", main.id))
    assert spec.name == PREFIX + "screen_text" and spec.arg == main.id
    assert spec.inputs[0].paragraph and spec.inputs[0].default == old
    preview = await submit(uow, owner, config(), spec, "Новое приветствие")
    assert text_of(preview).startswith("Предпросмотр") and "Новое приветствие" in text_of(preview)
    assert {edit("save", main.id), edit("cancel", main.id)} <= set(calls(preview))
    assert screen_body(main)[0] == old  # nothing is stored before «Сохранить»
    done = await press(uow, owner, config(), edit("save", main.id))
    assert text_of(done).startswith("Сохранено")
    assert screen_body(main)[0] == "Новое приветствие"
    fits_discord(done)


async def test_cancel_drops_the_draft_and_undo_brings_the_old_text_back(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    old = screen_body(main)[0]
    spec = await modal(uow, owner, edit("text", main.id))
    await submit(uow, owner, config(), spec, "Черновик")
    await press(uow, owner, config(), edit("cancel", main.id))
    assert screen_body(main)[0] == old
    await submit(uow, owner, config(), spec, "Другое")
    await press(uow, owner, config(), edit("save", main.id))
    hub = await press(uow, owner, config(), edit("hub", main.id))
    assert "↩️ Вернуть прошлую версию (1)" in labels(hub)
    back = await press(uow, owner, config(), edit("undo", main.id))
    assert text_of(back).startswith("Вернул предыдущую версию") and screen_body(main)[0] == old


async def test_formatting_stays_only_while_the_text_is_untouched(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    screen = Screen(
        key="styled",
        title="Со стилем",
        text="Жирный текст",
        entities=[{"type": "bold", "offset": 0, "length": 6}],
    )
    uow.add(screen)
    await uow.flush()
    spec = await modal(uow, owner, edit("text", screen.id))
    await submit(uow, owner, config(), spec, "Жирный текст")
    await press(uow, owner, config(), edit("save", screen.id))
    assert screen_body(screen)[1]
    await submit(uow, owner, config(), spec, "Обычный текст")
    await press(uow, owner, config(), edit("save", screen.id))
    assert screen_body(screen) == ("Обычный текст", [])


async def test_a_dash_clears_the_text_and_a_too_long_text_is_refused(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    spec = await modal(uow, owner, edit("text", main.id))
    await submit(uow, owner, config(), spec, "-")
    await press(uow, owner, config(), edit("save", main.id))
    assert screen_body(main)[0] == ""
    refused = await submit(uow, owner, config(), spec, "я" * 4050 + "яяяяя" * 100)
    assert isinstance(refused, Notice) and "Попробуйте ещё раз" in refused.text


async def test_a_text_too_long_for_a_modal_is_left_to_telegram(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    screen = Screen(key="long", title="Длинный", text="я" * 4050, entities=[])
    uow.add(screen)
    await uow.flush()
    reply = await press(uow, owner, config(), edit("text", screen.id))
    assert isinstance(reply, Notice) and "Telegram" in reply.text


async def test_a_missing_screen_is_a_notice(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    for action in ("hub", "text", "buttons", "open", "btn"):
        reply = await press(uow, owner, config(), edit(action, 99999))
        assert isinstance(reply, Notice) and "не найден" in reply.text


async def test_the_screen_opens_as_a_client_with_a_way_back(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    shown = await press(uow, owner, config(), edit("open", main.id))
    assert isinstance(shown, Rendered)
    assert shown.rows[0][0].callback == edit("hub", main.id)
    fits_discord(shown)


async def test_buttons_are_a_numbered_list_with_a_way_to_add_one(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    listing = await press(uow, owner, config(), edit("buttons", main.id))
    assert isinstance(listing, Rendered) and "1. " in listing.text
    assert "➕ Добавить кнопку" in labels(listing)
    fits_discord(listing)
    added = await press(uow, owner, config(), edit("add", main.id))
    assert "Новая кнопка" in text_of(added)
    button = max(main.buttons, key=lambda b: b.id)
    assert edit("btext", main.id, button.id) in calls(added)
    fits_discord(added)


async def test_a_button_label_and_link_come_from_modals(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    await press(uow, owner, config(), edit("add", main.id))
    button = max(main.buttons, key=lambda b: b.id)
    spec = await modal(uow, owner, edit("btext", main.id, button.id))
    assert spec.name == PREFIX + "button_text" and spec.arg == button.id
    assert spec.inputs[0].default == "Новая кнопка"
    card = await submit(uow, owner, config(), spec, "Купить")
    assert "Кнопка «Купить»" in text_of(card) and button.text == "Купить"
    dash = await submit(uow, owner, config(), spec, "-")
    assert button.text == BLANK and isinstance(dash, Rendered)
    assert isinstance(await submit(uow, owner, config(), spec, "я" * 70), Notice)
    link = await modal(uow, owner, edit("burl", main.id, button.id))
    assert link.name == PREFIX + "button_url"
    await submit(uow, owner, config(), link, "t.me/example")
    assert button.action.startswith("url:") and "t.me/example" in button.action
    bad = await submit(uow, owner, config(), link, "не ссылка")
    assert isinstance(bad, Notice) and "ссылка" in bad.text


async def test_a_button_moves_hides_changes_colour_and_is_deleted(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    await press(uow, owner, config(), edit("add", main.id))
    button = max(main.buttons, key=lambda b: b.id)
    for action in ("up", "down", "left", "right", "join", "split"):
        assert isinstance(
            await press(uow, owner, config(), edit(action, main.id, button.id)), Rendered
        )
    colours = await press(uow, owner, config(), edit("bcolor", main.id, button.id))
    fits_discord(colours)
    await press(uow, owner, config(), edit("setcolor", main.id, button.id, "success"))
    assert button.style == "success"
    await press(uow, owner, config(), edit("hide", main.id, button.id))
    assert not button.visible
    kinds = await press(uow, owner, config(), edit("baction", main.id, button.id))
    assert "Что делает кнопка?" in text_of(kinds)
    screens = await press(uow, owner, config(), edit("baction", main.id, button.id, "screen"))
    fits_discord(screens)
    sure = await press(uow, owner, config(), edit("del", main.id, button.id))
    assert "Да, удалить" in labels(sure)
    gone = await press(uow, owner, config(), edit("delok", main.id, button.id))
    assert isinstance(gone, Rendered) and button not in main.buttons


async def test_a_premium_icon_cannot_be_chosen_here_but_can_be_removed(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    button = main.buttons[0]
    button.icon_emoji_id = "5249324237650414347"
    panel = await press(uow, owner, config(), edit("bicon", main.id, button.id))
    assert "Telegram" in text_of(panel)
    await press(uow, owner, config(), edit("noicon", main.id, button.id))
    assert button.icon_emoji_id is None


async def test_the_edit_language_is_kept_per_admin(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    picker = await press(uow, owner, config(), adm("editlang"))
    assert isinstance(picker, Rendered)
    fits_discord(picker)
    shown = await press(uow, owner, config(), adm("editlang", "set", value="en"))
    assert "English" in text_of(shown)
    assert await uow.settings.get(f"edit_lang:{OWNER}") == "en"


async def test_the_looks_of_the_bots_own_buttons(uow: Uow) -> None:
    owner, archive = await person(uow, OWNER), await screen_of(uow, "archive")
    listing = await press(uow, owner, config(), edit("buttons", archive.id))
    assert "⚙️ Стрелка влево" in labels(listing)
    look = adm("looks", "item", archive.id, value="pager_prev")
    item = await press(uow, owner, config(), look)
    assert isinstance(item, Rendered) and "образец" not in item.text
    fits_discord(item)
    await press(uow, owner, config(), adm("looks", "set", archive.id, value="pager_prev.success"))
    assert await uow.settings.get("look_style:pager_prev") == "success"
    spec = await modal(uow, owner, adm("looks", "text", archive.id, value="pager_prev"))
    assert spec.name == PREFIX + "look_text"
    done = await submit(uow, owner, config(), spec, "Назад")
    assert isinstance(done, Rendered)
    assert await uow.settings.get("look_text:pager_prev") == "Назад"
    icon = await press(uow, owner, config(), adm("looks", "icon", archive.id, value="pager_prev"))
    assert "Telegram" in text_of(icon)
    reset = await submit(uow, owner, config(), spec, "-")
    assert isinstance(reset, Rendered) and await uow.settings.get("look_text:pager_prev") == ""


async def test_a_buttons_action_is_picked_from_numbered_pages(uow: Uow) -> None:
    owner, main = await person(uow, OWNER), await screen_of(uow)
    await press(uow, owner, config(), edit("add", main.id))
    button = max(main.buttons, key=lambda b: b.id)
    bot_actions = await press(uow, owner, config(), edit("baction", main.id, button.id, "sys"))
    assert isinstance(bot_actions, Rendered) and "1. " in bot_actions.text
    fits_discord(bot_actions)
    first = next(c for c in calls(bot_actions) if c.startswith("e:setact"))
    await press(uow, owner, config(), first)
    assert button.action.startswith("sys:")
    later = await press(uow, owner, config(), edit("baction", main.id, button.id, "screen~2"))
    assert isinstance(later, Rendered) and "11. " in later.text
    await press(uow, owner, config(), edit("newscr", main.id, button.id))
    assert button.action.startswith("screen:custom")
