from shop_bot.handlers.context import Ctx, view
from shop_bot.services.games import new_game
from shop_bot.services.games.buttons import WHEEL_BUTTON, play_slot
from shop_bot.services.games.pool import any_playable
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

SOON = mark("Игры скоро появятся")
TRIES_BUTTON = "sys:tries"


async def tries_line(ctx: Ctx) -> str:
    """«Попыток на счёте: N» when the user has tries left (won or bought), else nothing."""
    user = await ctx.uow.users.get(ctx.user_id)
    return (
        t("Попыток на счёте: {count}", count=user.tries_balance)
        if user and user.tries_balance
        else ""
    )


async def soon_screen(ctx: Ctx) -> Rendered:
    """What a player sees while the owner keeps the game closed (services/games/new_game.py)."""
    return await compose(ctx.uow, "game_soon", admin=ctx.edit_mode)


@view("games")
async def games(ctx: Ctx) -> Rendered:
    """The «Играть» button opens the Mini App; without its address or a game there is none (and
    nothing to buy tries for). Closed to this person: «Идут технические работы»."""
    await ctx.uow.visits.mark(ctx.user_id, "games")
    url = ctx.config.webapp_url
    if not url or not await any_playable(ctx.uow, ctx.user_id):
        return await compose(
            ctx.uow,
            "games",
            tail=t(SOON),
            hide=frozenset({TRIES_BUTTON, WHEEL_BUTTON}),
            admin=ctx.edit_mode,
        )
    game = await new_game.games_url(ctx.uow, url, ctx.is_admin)
    if not game:
        return await soon_screen(ctx)
    return await compose(
        ctx.uow,
        "games",
        slots={"play": play_slot(game)},
        tail=await tries_line(ctx),
        hide=frozenset({WHEEL_BUTTON}),
        admin=ctx.edit_mode,
    )
