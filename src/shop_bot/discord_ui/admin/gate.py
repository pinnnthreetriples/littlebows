"""The one door of the panel: nothing of it answers anybody but an admin.

A button id or a modal id can be forged by anyone, so every view and every modal asks here
first (a test walks the registries to see that none forgets)."""

from shop_bot.config import Settings
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Notice
from shop_bot.handlers.user.navigation import CLIENT_HINT
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import t


async def allowed(uow: Uow, config: Settings | None, user_id: int) -> bool:
    return config is not None and await admins.is_admin(uow, config, user_id)


def refusal() -> Notice:
    """What a non-admin is told: what the Telegram bot answers to /admin from one."""
    return Notice(t(CLIENT_HINT))


async def check(ctx: Ctx) -> Settings | None:
    """The config when the user of `ctx` is an admin, else None (the caller answers `refusal()`)."""
    if ctx.config is not None and await allowed(ctx.uow, ctx.config, ctx.user.id):
        return ctx.config
    return None
