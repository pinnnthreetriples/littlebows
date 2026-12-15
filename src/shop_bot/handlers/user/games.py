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


@view("games")
async def games(ctx: Ctx) -> Rendered:
    """The «Играть» button opens the Mini App; without its address or a game there is none (and
    nothing to buy tries for)."""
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
    # admins open it from «🍀 Зона удачи» until the owner turns it on for everyone
    if await new_game.is_open(ctx.uow, False) and await new_game.wheel_on(ctx.uow):
        url = new_game.url(url)
    return await compose(
        ctx.uow,
        "games",
        slots={"play": play_slot(url)},
        tail=await tries_line(ctx),
        hide=frozenset({WHEEL_BUTTON}),
        admin=ctx.edit_mode,
    )
