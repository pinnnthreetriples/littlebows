from aiogram import F, Router
from aiogram.filters import Command

from shop_bot.handlers.admin import (  # noqa: F401
    backup,
    broadcast,
    button_inputs,
    buttons,
    clients,
    common,
    game_inputs,
    game_prizes,
    games,
    labels,
    looks,
    menu,
    notice_inputs,
    notices,
    orders,
    promo_wizard,
    promos,
    screen_edit,
    settings,
    stats,
    tariff_inputs,
    tariffs,
    translations,
    videos,
)
from shop_bot.handlers.user.start import ADMIN_BUTTON


def register(root: Router) -> None:
    router = Router(name="admin")
    router.message.filter(common.admin_only)
    router.callback_query.filter(common.admin_only)
    router.message.register(menu.on_admin, Command("admin"))
    router.message.register(menu.on_admin, F.text == ADMIN_BUTTON)
    router.message.register(common.handle_input, common.AdminInput.value, ~F.text.startswith("/"))
    screen_edit.register(router)
    buttons.register(router)
    menu.register(router)
    root.include_router(router)
