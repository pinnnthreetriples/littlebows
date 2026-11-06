from shop_bot.handlers.context import Ctx, view
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import BtnSpec, Rendered
from shop_bot.services.screens import compose

PLAY = mark("🎮 Играть")
SOON = mark("Игры скоро появятся")


async def _any_playable(ctx: Ctx) -> bool:
    for game in await ctx.uow.games.games(only_enabled=True):
        if await ctx.uow.games.has_prized_tier(game.id):
            return True
    return False


@view("games")
async def games(ctx: Ctx) -> Rendered:
    """The «Играть» button opens the Mini App; without its address or a game there is none."""
    url = ctx.config.webapp_url
    if not url or not await _any_playable(ctx):
        return await compose(ctx.uow, "games", tail=t(SOON), admin=ctx.edit_mode)
    play = [[BtnSpec(t(PLAY), web_app=url, style="success")]]
    return await compose(ctx.uow, "games", slots={"play": play}, admin=ctx.edit_mode)
