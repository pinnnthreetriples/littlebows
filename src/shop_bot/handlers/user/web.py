"""«🌐 Веб-версия» (/web, the admins only): the one-time link into the web version of the bot and a code to sign
in with when Telegram does not open (services/web_access.py, webchat/)."""

from aiogram import Router
from aiogram.filters import Command
from aiogram.types import Message, MessageEntity

from shop_bot.handlers.context import Ctx, make_ctx, open_view, run, view
from shop_bot.handlers.ui import send
from shop_bot.handlers.user.videos import no_samples, open_samples
from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import BtnSpec, Rendered
from shop_bot.services.screens import compose
from shop_bot.services.web_access import login_link, new_code

SCREEN = "web"
MOVED = "web_moved"  # after a guest of the site moved into this account (start.py)
NOT_MOVED = "web_not_moved"  # a guest refused: the account took web_guests.MAX_GUESTS already
OPEN = mark("🌐 Открыть веб-версию")
CODE = mark(
    "🔑 Код для входа: {code}\n\nСохрани его. Прежний код больше не действует, а этот "
    "открывает веб-версию на любом устройстве."
)
NOT_SET_UP = mark("Этот раздел пока не настроен.")


async def _screen(
    ctx: Ctx, tail: str = "", entities: list[MessageEntity] | None = None
) -> Rendered:
    await ctx.state.set_state(None)
    if not ctx.is_admin:  # people come from the site into the bot, not back
        return await open_view(ctx, "main")
    if not ctx.config.webapp_url:
        raise Notice(t(NOT_SET_UP))
    token = ctx.config.bot_token.get_secret_value()
    site = ctx.config.site_url or ctx.config.webapp_url
    link = await login_link(ctx.uow, token, site, ctx.user_id)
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


async def send_moved(ctx: Ctx) -> None:
    """After a guest of the site moved into this account (start.py): a rich message whose button
    opens the game with «ВИДЕО БЕСПЛАТНО», like «🎞 Пробники». A message of its own under the menu:
    the menu stays the chat's screen."""
    hide = await no_samples(ctx)
    screen = await compose(ctx.uow, MOVED, admin=ctx.edit_mode, hide=hide, as_rich=True)
    screen = await open_samples(ctx, screen)
    await ctx.uow.commit()  # no SQLite lock is held while Telegram answers
    await send(ctx.bot, ctx.user_id, screen)


async def on_web(message: Message, **data: object) -> None:
    await run(message, make_ctx(message, data), SCREEN, fresh=True)


def register(router: Router) -> None:
    router.message.register(on_web, Command("web"))
