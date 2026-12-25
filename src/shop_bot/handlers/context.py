from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.handlers.ui import refuse, reply_hint, show
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, current, t
from shop_bot.services.looks import apply_looks
from shop_bot.services.menu_keys import menu_keyboard, missing
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.stars_bot import StarsBot
from shop_bot.services.web_scope import in_web


@dataclass
class Ctx:
    bot: Bot
    uow: Uow
    state: FSMContext
    config: Settings
    user_id: int
    edit_mode: bool
    is_admin: bool = False
    arg: int = 0
    maker: Any = None
    stars: StarsBot = field(default_factory=StarsBot)

    @property
    def stars_bot(self) -> Bot | None:
        return self.stars.bot

    def now(self) -> datetime:
        return datetime.now(self.config.tz).replace(tzinfo=None)

    def translate(self, kind: str, *ref: Any) -> bool:
        """Queues the translation of a Russian text just saved (see services/auto_translate.py).
        False when nothing was queued: the owner edits another language, or it is switched off."""
        if current() != BASE:
            return False
        return auto_translate.queue(self.uow, self.maker, self.config, kind, *ref)

    async def get(self, key: str, default: Any = None) -> Any:
        return (await self.state.get_data()).get(key, default)

    async def put(self, **values: Any) -> None:
        await self.state.update_data(**values)


View = Callable[[Ctx], Awaitable[Rendered]]
VIEWS: dict[str, View] = {}


def view(*keys: str) -> Callable[[View], View]:
    def register(func: View) -> View:
        for key in keys:
            VIEWS[key] = func
        return func

    return register


async def open_view(ctx: Ctx, key: str) -> Rendered:
    handler = VIEWS.get(key)
    if handler is not None:
        return await handler(ctx)
    if await ctx.uow.screens.get(key) is None:
        raise Notice(t("Этот раздел пока не настроен."))
    return await compose(ctx.uow, key, admin=ctx.edit_mode)


def make_ctx(event: Message | CallbackQuery, data: dict, arg: int = 0) -> Ctx:
    user = event.from_user
    return Ctx(
        bot=data["bot"],
        uow=data["uow"],
        state=data["state"],
        config=data["config"],
        user_id=user.id if user else 0,
        edit_mode=data["edit_mode"],
        is_admin=bool(data.get("is_admin")),
        arg=arg,
        maker=data.get("sessionmaker"),
        stars=data.get("stars") or StarsBot(),
    )


async def finish_input(ctx: Ctx) -> None:
    await ctx.state.set_state(None)
    copy_id = await ctx.get("copy_message_id")
    await ctx.put(admin_input=None, copy_message_id=None)
    if copy_id:
        with suppress(TelegramAPIError):
            await ctx.bot.delete_message(ctx.user_id, copy_id)


async def bring_back(event: Message | CallbackQuery, ctx: Ctx, key: str, screen: Rendered) -> None:
    """A client whose keys under the chat are gone (services/menu_keys.py) gets them with this
    screen, as a note under it. Not with the language picker: its answer brings the menu in the
    chosen language."""
    if ctx.is_admin or in_web() or key == "language" or not screen.rows or screen.reply_keyboard:
        return
    if isinstance(event, Message) and event.chat.id != ctx.user_id:  # a group
        return
    if await missing(ctx.uow, ctx.user_id):
        screen.reply_keyboard = await menu_keyboard(ctx.uow)


async def run(event: Message | CallbackQuery, ctx: Ctx, key: str, *, fresh: bool = False) -> None:
    try:
        screen = await open_view(ctx, key)
    except Notice as notice:
        if isinstance(event, CallbackQuery):
            await refuse(event, ctx, notice)
        else:
            await ctx.uow.commit()  # before Telegram is asked, as in `show`
            await reply_hint(event, str(notice))
        return
    if not ctx.is_admin:  # a screen of the bot a button or a command opened: the bot's own funnel
        analytics.on_commit(ctx.uow, ctx.user_id, "screen_view", {"screen": key})
    screen = await apply_looks(ctx.uow, screen)
    screen.fresh = screen.fresh or fresh
    await bring_back(event, ctx, key, screen)
    await show(event, screen, ctx)
