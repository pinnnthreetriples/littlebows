from aiogram import Router

from shop_bot.handlers import admin, channel, staff
from shop_bot.handlers.user import (  # noqa: F401
    archive,
    chat_member,
    full_access,
    games,
    language,
    menu,
    navigation,
    pay,
    pay_account,
    premium,
    promo,
    start,
    tries,
    videos,
    web,
    welcome,
)


def build_router() -> Router:
    root = Router(name="root")
    channel.register(root)
    menu.register(root)  # a tap on the menu wins over whatever the user is in the middle of
    admin.register(root)
    staff.register(root)
    user = Router(name="user")
    for module in (start, chat_member, language, promo, videos, web, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
