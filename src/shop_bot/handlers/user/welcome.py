"""The welcome of a new account: shown once, right after the first language pick.

«🎁 Крутить бесплатно» opens the games Mini App; without it (no address, nothing to win, the game
closed to the players) only «В меню» is left. The menu under the chat rides along, so it is there if the user never taps it."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.entities import name_marks
from shop_bot.services.games import new_game
from shop_bot.services.games.pool import any_playable
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import shown_name
from shop_bot.services.menu_keys import menu_keyboard
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

GREETING = mark("👋 Привет, {name}!")
GREETING_ANON = mark("👋 Привет!")
PLAY_BUTTON = "sys:welcome_play"


@view("welcome")
async def welcome_view(ctx: Ctx) -> Rendered:
    user = await ctx.uow.users.get(ctx.user_id)
    name = shown_name(user.first_name) if user else ""
    head = t(GREETING, name=name) if name else t(GREETING_ANON)
    game = await new_game.games_url(ctx.uow, ctx.config.webapp_url, ctx.is_admin)
    playable = bool(game) and await any_playable(ctx.uow, ctx.user_id)
    rendered = await compose(
        ctx.uow,
        "welcome",
        head=f"{head}\n\n",
        head_entities=name_marks(head, name),
        hide=frozenset() if playable else frozenset({PLAY_BUTTON}),
        admin=ctx.edit_mode,
    )
    if playable:
        play = SysCb(name=PLAY_BUTTON.partition(":")[2]).pack()
        rendered.rows = rebind(rendered.rows, play, callback=None, web_app=game)
    rendered.reply_keyboard = await menu_keyboard(ctx.uow, ctx.is_admin)
    return rendered
