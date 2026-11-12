"""The «Купить видео» card: what its widget asks the bot, `/buyvideos`, and the buttons under it.

The card itself is built and sent by services/widgets; here only the requests that need a screen
of the chat (back to the ordinary screen, to the menu, a new card) are acted upon."""

from aiogram import Bot, F
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.base import StorageKey
from aiogram.types import Message

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import finish_input
from shop_bot.handlers.context import Ctx, make_ctx, open_view, run, view
from shop_bot.handlers.ui import put_screen
from shop_bot.repos.uow import Uow
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.looks import apply_looks
from shop_bot.services.render import Rendered
from shop_bot.services.stars_bot import StarsBot
from shop_bot.services.video_starter import capacity
from shop_bot.services.widgets.actions import Env, Maker, handle, locate
from shop_bot.services.widgets.api import WidgetQuery
from shop_bot.services.widgets.entry import allowed, open_card
from shop_bot.services.widgets.intake import WidgetRouter
from shop_bot.services.widgets.protocol import Command as Request
from shop_bot.services.widgets.protocol import answer, parse, refuse

CLASSIC = "videos_classic"
NAVIGATION = ("o", "m", "n")


@view("widget_classic")
async def classic_view(ctx: Ctx) -> Rendered:
    """«Обычный экран» under the card: the ordinary screen, and the card is not offered again."""
    await ctx.uow.widgets.close_open(ctx.user_id)
    user = await ctx.uow.users.get(ctx.user_id)
    if user is not None:
        user.video_ui = "classic"
    screen = await open_view(ctx, CLASSIC)
    screen.fresh = True
    return screen


@view("widget_menu")
async def menu_view(ctx: Ctx) -> Rendered:
    await ctx.uow.widgets.close_open(ctx.user_id)
    screen = await open_view(ctx, "main")
    screen.fresh = True
    return screen


async def on_buyvideos(message: Message, **data: object) -> None:
    """`/buyvideos`: the ordinary purchase, whatever the settings say and wherever the user is."""
    ctx = make_ctx(message, data)
    await finish_input(ctx)
    await run(message, ctx, CLASSIC, fresh=True)


def _ctx(query: WidgetQuery, bot: Bot, uow: Uow, config: Settings, stars: StarsBot) -> Ctx:
    """A context for the views of a chat screen, built without a message or a button press."""
    user = query.from_user
    chat_id = query.chat.id if query.chat else user.id
    state = FSMContext(SLOTS.storage, StorageKey(bot_id=bot.id, chat_id=chat_id, user_id=user.id))
    return Ctx(
        bot=bot, uow=uow, state=state, config=config, user_id=user.id, edit_mode=False, stars=stars
    )


async def _navigate(command: Request, ctx: Ctx, chat_id: int, rev: int) -> str:
    """o: the ordinary screen, m: the menu, n: a new card. The card is closed by the screen that
    replaces it (handlers/ui.py), the widget gets the state «old»."""
    if command.action == "n":
        stock = await capacity(ctx.uow, ctx.user_id)
        if stock and await allowed(ctx.uow, ctx.user_id):
            if await open_card(ctx.bot, ctx.uow, ctx.config, ctx.stars_bot, ctx.user_id, chat_id):
                return answer({"r": rev, "s": "old"})
        await ctx.uow.widgets.close_open(ctx.user_id)
        command = Request("o")
    key = CLASSIC if command.action == "o" else "main"
    screen = await apply_looks(ctx.uow, await open_view(ctx, key))
    screen.fresh = True
    await put_screen(ctx.bot, chat_id, screen)
    return answer({"r": rev, "s": "old"})


async def on_widget_query(
    query: WidgetQuery, uow: Uow, config: Settings, stars: StarsBot, sessionmaker: Maker
) -> str:
    """Every request of the card's widget. The user is the one Telegram says (`from`), the card
    must be theirs, and whatever happens an answer text is returned (intake sends it)."""
    command, chat, bot, user_id = parse(query.data), query.chat, query.bot, query.from_user.id
    if command is None or query.type.type != "data" or query.message_id is None or bot is None:
        return refuse("invalid")
    if chat is None or chat.type != "private" or chat.id != user_id:
        return refuse("forbidden")
    card, code = await locate(uow, user_id, chat.id, query.message_id)
    if command.action in NAVIGATION:
        if card is None and (command.action != "n" or code == "forbidden"):
            return refuse(code)
        ctx = _ctx(query, bot, uow, config, stars)
        return await _navigate(command, ctx, chat.id, card.rev if card else 0)
    if card is None:
        return refuse(code)
    enabled = await uow.settings.get_bool("video_widgets_enabled")
    env = Env(uow, config, stars.bot, sessionmaker, user_id, enabled)
    return await handle(env, command, card)


def register(router: WidgetRouter) -> None:
    router.message.register(on_buyvideos, Command("buyvideos"))
    router.widget_query.register(on_widget_query, F.data.startswith("v1:"))
