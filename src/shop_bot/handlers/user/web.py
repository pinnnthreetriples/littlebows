"""«🌐 Веб-версия» (/web): the one-time link into the web version of the bot and a code to sign
in with when Telegram does not open (services/web_access.py, webchat/)."""

from aiogram import Router
from aiogram.filters import Command
from aiogram.types import Message, MessageEntity

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import BtnSpec, Rendered
from shop_bot.services.screens import compose
from shop_bot.services.web_access import login_link, new_code

SCREEN = "web"
OPEN = mark("🌐 Открыть веб-версию")
CODE = mark(
    "🔑 Код для входа: {code}\n\nСохраните его. Прежний код больше не действует, а этот "
    "открывает веб-версию на любом устройстве."
)
NOT_SET_UP = mark("Этот раздел пока не настроен.")


async def _screen(
    ctx: Ctx, tail: str = "", entities: list[MessageEntity] | None = None
) -> Rendered:
    await ctx.state.set_state(None)
    if not ctx.config.webapp_url:
        raise Notice(t(NOT_SET_UP))
    token = ctx.config.bot_token.get_secret_value()
    link = await login_link(ctx.uow, token, ctx.config.webapp_url, ctx.user_id)
    button = BtnSpec(t(OPEN), url=link, style="success")
    return await compose(
        ctx.uow,
        SCREEN,
        slots={"web_open": [[button]]},
        tail=tail,
        tail_entities=entities,
        admin=ctx.edit_mode,
    )


@view(SCREEN)
async def web_view(ctx: Ctx) -> Rendered:
    return await _screen(ctx)


@view("web_code")
async def code_view(ctx: Ctx) -> Rendered:
    """A new code under the screen's text; the previous code stops working."""
    code = await new_code(ctx.uow, ctx.user_id)
    text = t(CODE, code=code)
    start = text.find(code)
    mono = [MessageEntity(type="code", offset=utf16_len(text[:start]), length=len(code))]
    return await _screen(ctx, text, mono)


async def on_web(message: Message, **data: object) -> None:
    await run(message, make_ctx(message, data), SCREEN, fresh=True)


def register(router: Router) -> None:
    router.message.register(on_web, Command("web"))
