from aiogram import Router

from shop_bot.handlers import admin
from shop_bot.handlers.user import (  # noqa: F401
    balance,
    buy,
    catalog,
    copier,
    games,
    language,
    navigation,
    profile,
    resume,
    start,
    topup,
    videos,
)


def build_router() -> Router:
    root = Router(name="root")
    admin.register(root)
    user = Router(name="user")
    for module in (start, language, catalog, profile, topup, resume, copier, videos, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
