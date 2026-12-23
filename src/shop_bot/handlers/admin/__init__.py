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
    payouts,
    premium_inputs,
    premium_offers,
    promo_wizard,
    promos,
    repeat,
    repeat_inputs,
    samples,
    scenario_card,
    screen_edit,
    screen_media,
    screens,
    settings,
    stars_pool,
    stats,
    stats_came,
    stats_card,
    stats_funnel,
    stats_funnel_card,
    stats_funnel_people,
    stats_games,
    stats_money,
    stats_people,
    stats_report,
    stats_scenarios,
    stats_scenarios_card,
    stats_site,
    stats_videos,
    tariff_inputs,
    tariffs,
    team,
    translations,
    user_inputs,
    users,
    video_archive,
    video_cloud,
    video_counts,
    video_delivery,
    video_link,
    video_prices,
    video_sources,
    video_starter,
    video_starter_gifts,
    videos,
    widget_test,
)
from shop_bot.services.menu_keys import ADMIN_BUTTON


def register(root: Router) -> None:
    router = Router(name="admin")
    router.message.filter(common.admin_only)
    router.callback_query.filter(common.admin_only)
    router.widget_query.filter(common.admin_only)
    widget_test.register(router)
    router.message.register(menu.on_admin, Command("admin"))
    router.message.register(menu.on_admin, F.text == ADMIN_BUTTON)
    samples.register(router)  # a file the Mini App waits for wins over any other admin input
    router.message.register(common.handle_input, common.AdminInput.value, ~F.text.startswith("/"))
    screen_edit.register(router)
    screen_media.register(router)
    buttons.register(router)
    menu.register(router)
    video_link.register(router)
    root.include_router(router)
