from aiogram import Router

from shop_bot.handlers import admin
from shop_bot.handlers.user import (  # noqa: F401
    buy,
    catalog,
    copier,
    navigation,
    profile,
    start,
    topup,
)


def build_router() -> Router:
    root = Router(name="root")
    admin.register(root)
    user = Router(name="user")
    # balance and resume might only exist on some versions, import safely if present
    extra_modules = []
    try:
        from shop_bot.handlers.user import resume  # type: ignore

        extra_modules.append(resume)
    except ImportError:
        pass

    for module in (start, catalog, profile, topup, *extra_modules, copier, navigation):
        module.register(user)
    fallback = Router(name="fallback")
    navigation.register_fallback(fallback)
    root.include_routers(user, fallback)
    return root
