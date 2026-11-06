from aiogram import Router

from shop_bot.handlers import admin
from shop_bot.handlers.user import (  # noqa: F401
    games,
    language,
    navigation,
    pay,
    profile,
    promo,
    start,
    tries,
    videos,
)


def build_router() -> Router:
    root = Router(name="root")
    admin.register(root)
    user = Router(name="user")
    for module in (start, language, profile, promo, videos, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
