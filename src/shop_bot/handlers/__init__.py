from aiogram import Router

from shop_bot.handlers import admin, channel
from shop_bot.handlers.user import (  # noqa: F401
    archive,
    full_access,
    games,
    language,
    menu,
    navigation,
    pay,
    promo,
    start,
    support,
    tries,
    videos,
    widget,
)
from shop_bot.services.widgets.intake import WidgetRouter


def build_router() -> Router:
    root = Router(name="root")
    channel.register(root)
    menu.register(root)  # a tap on the menu wins over whatever the user is in the middle of
    support.register_reply(root)
    admin.register(root)
    user = WidgetRouter(name="user")
    for module in (widget, start, language, promo, support, videos, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
