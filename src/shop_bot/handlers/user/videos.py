"""«🎬 Купить видео»: the count (a button or a typed number), then the common payment screen
(handlers/user/pay.py)."""

from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, SysCb
from shop_bot.services.i18n import t
from shop_bot.services.render import Rendered, Rows, already_shown
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.video_starter import capacity
from shop_bot.services.videos import SOURCE, terms
from shop_bot.services.widgets.entry import allowed, open_card

CONFIRM = "video_confirm"


class VideoState(StatesGroup):
    count = State()


def _option(count: int) -> str:
    return SysCb(name=CONFIRM, arg=count).pack()


@view("videos")
async def videos_view(ctx: Ctx) -> Rendered:
    """«🎬 Купить видео»: the card for those it is opened for, the ordinary screen for the rest
    (and for everyone when the card cannot be sent)."""
    await ctx.state.set_state(None)
    if await _card_sent(ctx):
        return already_shown()
    return await ordinary_view(ctx)


async def _card_sent(ctx: Ctx) -> bool:
    if ctx.edit_mode or not await capacity(ctx.uow, ctx.user_id):
        return False  # an admin editing screens, or nothing to sell, sees the ordinary screens
    if not await allowed(ctx.uow, ctx.user_id):
        return False
    return await open_card(ctx.bot, ctx.uow, ctx.config, ctx.stars_bot, ctx.user_id, ctx.user_id)


@view("videos_classic")
async def ordinary_view(ctx: Ctx) -> Rendered:
    """The ordinary «Купить видео» screen: the counts on buttons."""
    await ctx.state.set_state(None)
    starter, _ = await ctx.uow.video_starter.candidate(ctx.user_id)
    if not await ctx.uow.videos.count() and not starter:  # nothing to sell yet
        return await compose(ctx.uow, "videos_soon", admin=ctx.edit_mode)
    options = (await terms(ctx.uow)).options
    buttons = [cb(t("{count} видео", count=n), _option(n), look="video_options") for n in options]
    rows = [buttons[i : i + 2] for i in range(0, len(buttons), 2)]
    return await compose(
        ctx.uow,
        "videos",
        slots={"video_options": rows},
        admin=ctx.edit_mode,
        admin_rows=await _admin_rows(ctx) if ctx.edit_mode else None,
    )


async def _admin_rows(ctx: Ctx) -> Rows:
    screen = await ctx.uow.screens.get("videos")
    settings = AdmCb(section="videos").pack()
    return [admin_row(screen.id if screen else 0), [cb("⚙️ Видео: цены и архив", settings)]]


@view("video_custom")
async def custom_view(ctx: Ctx) -> Rendered:
    current = await terms(ctx.uow)
    await ctx.state.set_state(VideoState.count)
    tail = t("От {min} до {max}.", min=current.minimum, max=current.maximum)
    return await compose(ctx.uow, "video_count", tail=tail, admin=ctx.edit_mode)


async def on_count_text(message: Message, **data: object) -> None:
    raw = (message.text or "").strip()
    if not raw.isdecimal() or len(raw) > 6:
        await reply_hint(message, t("Отправьте количество числом, например 4."))
        return
    await run(message, make_ctx(message, data, int(raw)), CONFIRM)


@view(CONFIRM)
async def confirm_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the count: the common payment screen for that many videos."""
    await ctx.state.set_state(None)
    return await pay_screen(ctx, SOURCE, ctx.arg)


def register(router: Router) -> None:
    router.message.register(on_count_text, VideoState.count, F.text)
