from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot.config import Settings
from shop_bot.handlers.ui import consume, reply_hint, show
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, current, mark, t
from shop_bot.services.looks import apply_looks
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.stars_bot import StarsBot

PRIVATE_SUPPORT = mark("Откройте поддержку в личном чате бота.")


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


async def run(event: Message | CallbackQuery, ctx: Ctx, key: str, *, fresh: bool = False) -> None:
    if key.startswith("support") and not await support_private(event):
        return
    if await ctx.state.get_state() == "SupportState:message" and key not in {
        "support_write",
        "support_confirm",
    }:
        await ctx.state.set_state(None)
    try:
        screen = await open_view(ctx, key)
    except Notice as notice:
        if isinstance(event, CallbackQuery):
            await event.answer(str(notice), show_alert=True)
        else:
            await reply_hint(event, str(notice))
        return
    if screen.shown:
        await consume(event)
        return
    screen = await apply_looks(ctx.uow, screen)
    screen.fresh = screen.fresh or fresh
    await show(event, screen, ctx.bot)


async def support_private(event: Message | CallbackQuery) -> bool:
    message = event if isinstance(event, Message) else event.message
    if isinstance(message, Message) and message.chat.type == "private":
        return True
    if isinstance(event, CallbackQuery):
        await event.answer(t(PRIVATE_SUPPORT), show_alert=True)
    else:
        await event.answer(t(PRIVATE_SUPPORT))
    return False
