"""Nothing of the panel answers a non-admin: every registered section and every modal is walked."""

import pytest

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin import photo
from shop_bot.discord_ui.admin.forms import FORMS, PREFIX
from shop_bot.discord_ui.admin.gate import refusal
from shop_bot.discord_ui.admin.registry import ASECTIONS
from shop_bot.discord_ui.reply import Notice
from shop_bot.discord_ui.screens import modal_for, screen_for
from shop_bot.discord_ui.views import DMODALS, DVIEWS
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import using
from tests.unit.discord_ui.admin.helpers import (
    ADMIN,
    GUEST,
    OWNER,
    adm,
    config,
    edit,
    person,
    press,
)

ADMIN_MODALS = sorted(name for name in DMODALS if name.startswith(PREFIX))
SECTIONS = sorted(ASECTIONS)


def test_registries_are_not_empty() -> None:
    assert {"menu", "stats", "users", "promo", "promow", "admins"} <= set(SECTIONS)
    assert {"screens", "editlang", "looks", "translate", "settings", "cloud", "backup"} <= set(
        SECTIONS
    )
    assert {"videos", "video_archive", "video_sources", "video_prices", "video_starter"} <= set(
        SECTIONS
    )
    assert {"tariffs", "games", "gprize", "notices", "repeat", "broadcast"} <= set(SECTIONS)
    assert len(ADMIN_MODALS) == len(FORMS)
    assert "adm" in DVIEWS


def refused() -> Notice:
    with using("ru"):
        return refusal()


@pytest.mark.parametrize("section", SECTIONS)
async def test_a_non_admin_is_refused_by_every_section(uow: Uow, section: str) -> None:
    guest = await person(uow, GUEST)
    for action in ("list", "card", "ban", "delok", "create", "toggle"):
        reply = await press(uow, guest, config(), adm(section, action, 1))
        assert reply == refused()


@pytest.mark.parametrize("name", ADMIN_MODALS)
async def test_a_non_admin_is_refused_by_every_modal(uow: Uow, name: str) -> None:
    guest = await person(uow, GUEST)
    reply = await modal_for(uow, guest, name, GUEST, {"value": "1"}, config())
    assert reply == refused()


async def test_an_unknown_section_and_a_forged_id_are_refused_too(uow: Uow) -> None:
    guest = await person(uow, GUEST)
    assert await press(uow, guest, config(), adm("nope")) == refused()
    reply = await screen_for(uow, ("adm", "a:garbage", 0), guest, config())
    assert reply == refused()
    reply = await screen_for(uow, ("sys", "adm", 0), guest, config())
    assert reply == refused()  # `sys:adm` carries no payload: still the same door


async def test_without_a_config_nobody_gets_in(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    assert await screen_for(uow, ("adm", adm("menu"), 0), owner, None) == refused()


async def test_a_forged_press_changes_nothing(uow: Uow) -> None:
    uow.add(User(id=555, first_name="Bob"))
    await uow.flush()
    guest = await person(uow, GUEST)
    await press(uow, guest, config(), adm("users", "ban", 555))
    await modal_for(uow, guest, PREFIX + "user_tries", 555, {"value": "5"}, config())
    bob = await uow.users.get(555)
    assert bob is not None and not bob.banned and bob.tries_balance == 0


@pytest.mark.parametrize("who", [OWNER, ADMIN])
async def test_admins_pass_every_section(uow: Uow, who: int) -> None:
    admin = await person(uow, who)
    for section in SECTIONS:
        reply = await press(uow, admin, config(), adm(section))
        assert reply != refused(), section


async def test_an_admin_added_in_the_bot_passes(uow: Uow) -> None:
    helper = await person(uow, GUEST)
    await uow.admins.add(GUEST, OWNER)
    cfg = config()
    assert await press(uow, helper, cfg, adm("menu")) != refused()


EDITOR_ACTIONS = [
    "hub",
    "text",
    "photo",
    "save",
    "undo",
    "nophoto",
    "buttons",
    "add",
    "btn",
    "bcolor",
    "baction",
    "del",
    "delok",
    "btext",
    "burl",
    "bicon",
    "open",
    "setact",
    "hide",
]


@pytest.mark.parametrize("action", EDITOR_ACTIONS)
async def test_a_non_admin_is_refused_by_every_button_of_the_editor(uow: Uow, action: str) -> None:
    guest = await person(uow, GUEST)
    reply = await screen_for(uow, ("adm", edit(action, 1, 1), 0), guest, config())
    assert reply == refused()
    assert photo.waiting(GUEST) is None


async def test_a_forged_editor_press_changes_nothing(uow: Uow) -> None:
    main = await uow.screens.get("main")
    assert main is not None
    buttons = len(main.buttons)
    guest = await person(uow, GUEST)
    first = main.buttons[0].id
    await screen_for(uow, ("adm", edit("delok", main.id, first), 0), guest, config())
    await screen_for(uow, ("adm", edit("add", main.id), 0), guest, config())
    await screen_for(uow, ("adm", edit("hide", main.id, first), 0), guest, config())
    assert len(main.buttons) == buttons and main.buttons[0].visible
