from aiogram import Router

from shop_bot.handlers import admin
from shop_bot.handlers.user import (  # noqa: F401
    balance,
    buy,
    catalog,
    copier,
    navigation,
    profile,
    resume,
    start,
    topup,
)


def build_router() -> Router:
    root = Router(name="root")
    admin.register(root)
    user = Router(name="user")
    for module in (start, catalog, profile, topup, resume, copier, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
