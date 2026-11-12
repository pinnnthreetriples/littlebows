from aiogram import F, Router
from aiogram.filters import Command

from shop_bot.handlers.admin import (  # noqa: F401
    backup,
    broadcast,
    button_inputs,
    buttons,
    cloud_settings,
    common,
    delivery_list,
    game_inputs,
    game_prizes,
    games,
    looks,
    menu,
    notice_inputs,
    notices,
    order_card,
    promo_wizard,
    promos,
    repeat,
    repeat_inputs,
    screen_edit,
    screens,
    settings,
    stats,
    stats_games,
    stats_money,
    stats_people,
    stats_videos,
    support,
    support_albums,
    support_inputs,
    tariff_inputs,
    tariffs,
    team,
    translations,
    user_inputs,
    users,
    video_cloud,
    video_delivery,
    video_sources,
    video_starter,
    videos,
    widget_switch,
    widget_test,
)
from shop_bot.handlers.user.start import ADMIN_BUTTON
from shop_bot.services.widgets.intake import WidgetRouter


def register(root: Router) -> None:
    router = WidgetRouter(name="admin")
    router.message.filter(common.admin_only)
    router.callback_query.filter(common.admin_only)
    widget_test.register(router)
    widget_switch.register(router)
    router.message.register(menu.on_admin, Command("admin"))
    router.message.register(menu.on_admin, F.text == ADMIN_BUTTON)
    support_albums.register(router)
    router.message.register(common.handle_input, common.AdminInput.value, ~F.text.startswith("/"))
    screen_edit.register(router)
    buttons.register(router)
    menu.register(router)
    root.include_router(router)
