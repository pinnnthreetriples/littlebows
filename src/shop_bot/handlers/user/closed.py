"""While the owner keeps the game closed (services/games/new_game.py) nothing that is spent in it is sold in the bot,
an old message's button included. A payment already on its way is honoured all the same."""

from shop_bot.handlers.context import Ctx
from shop_bot.services.games import new_game, tries, wallet
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

SPENT_IN_THE_GAME = frozenset({tries.KEY, wallet.KEY})


async def soon_screen(ctx: Ctx) -> Rendered:
    """What a player sees while the game is closed to him."""
    return await compose(ctx.uow, "game_soon", admin=ctx.edit_mode)


async def closed_screen(ctx: Ctx, kind_key: str) -> Rendered | None:
    """The screen shown instead of selling `kind_key`; None: it can be sold."""
    url = ctx.config.webapp_url
    if kind_key not in SPENT_IN_THE_GAME or not url:
        return None
    if await new_game.games_url(ctx.uow, url, ctx.is_admin):
        return None
    return await soon_screen(ctx)
