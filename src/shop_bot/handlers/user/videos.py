"""«🎬 Купить видео»: the choice of regular or premium video, then for the regular one the count
(a button or a typed number) and the common payment screen (handlers/user/pay.py). While premium
sales are off there is nothing to choose: the regular catalog opens at once."""

from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, NavCb, SysCb
from shop_bot.services.game_discount_offer import discount_screen
from shop_bot.services.games.new_game import games_url
from shop_bot.services.i18n import t
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.samples import page_url
from shop_bot.services.screens import admin_row, compose, rebind
from shop_bot.services.video_counts import regular_parts
from shop_bot.services.videos import CONFIRM, SOURCE, terms

CHOOSER = SysCb(name="videos").pack()
MAIN = NavCb(key="main").pack()
SAMPLES = "sys:samples"


class VideoState(StatesGroup):
    count = State()


def _option(count: int) -> str:
    return SysCb(name=CONFIRM, arg=count).pack()


async def _chooser(ctx: Ctx) -> bool:
    """The chooser is shown while premium sales are on; the owner editing screens always sees it."""
    return ctx.edit_mode or await ctx.uow.settings.get_bool("premium_sales", fresh=True)


async def _no_samples(ctx: Ctx) -> frozenset[str]:
    """«🎞 Пробники» is hidden from a player while there is no Mini App or nothing to watch; an
    admin always sees it."""
    if ctx.is_admin or (ctx.config.webapp_url and await ctx.uow.samples.any_visible()):
        return frozenset()
    return frozenset({SAMPLES})


async def _samples_url(ctx: Ctx) -> str:
    """A player goes into the game, where «ВИДЕО БЕСПЛАТНО» calls them to the wheel (`?open=video`);
    while the game is closed to players, and for an admin (the samples' editor is there), the
    button opens the samples' page."""
    base = ctx.config.webapp_url
    game = "" if ctx.is_admin else await games_url(ctx.uow, base)
    return f"{game}?open=video" if game else page_url(base)


async def _open_samples(ctx: Ctx, rendered: Rendered) -> Rendered:
    """The button opens the Mini App: the game with its window, or the samples' page."""
    pressed = SysCb(name=SAMPLES.partition(":")[2]).pack()
    shown = any(b.callback == pressed for row in rendered.rows for b in row)
    if ctx.config.webapp_url and shown:  # a hidden button costs no reading of the game's switch
        url = await _samples_url(ctx)
        rendered.rows = rebind(rendered.rows, pressed, callback=None, web_app=url)
    return rendered


@view("videos")
async def videos_view(ctx: Ctx) -> Rendered:
    """The chooser: «Обычное видео» or «Премиум видео»; the regular catalog without premium."""
    await ctx.state.set_state(None)
    await ctx.uow.visits.mark(ctx.user_id, "videos")
    if not await _chooser(ctx):
        return await regular_view(ctx)
    hide = await _no_samples(ctx)
    return await _open_samples(
        ctx, await compose(ctx.uow, "videos", admin=ctx.edit_mode, hide=hide)
    )


@view("samples")
async def samples_view(ctx: Ctx) -> Rendered:
    """Only without a Mini App address (an admin's button is a plain one then): the catalog."""
    return await regular_view(ctx)


@view("videos_regular")
async def regular_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)
    rendered = await _regular(ctx)
    if not await _chooser(ctx):  # «Назад» to the skipped chooser would open this screen again
        rendered.rows = rebind(rendered.rows, CHOOSER, callback=MAIN)
    return rendered


async def _regular(ctx: Ctx) -> Rendered:
    starter, _ = await ctx.uow.video_starter.candidate(ctx.user_id)
    if not await ctx.uow.videos.count() and not starter:  # nothing to sell yet
        return await compose(ctx.uow, "videos_soon", admin=ctx.edit_mode)
    options = (await terms(ctx.uow)).options
    buttons = [
        cb(t("{count} видео", count=n), _option(n), style="success", look="video_options")
        for n in options
    ]
    rows = [buttons[i : i + 2] for i in range(0, len(buttons), 2)]
    parts = await regular_parts(ctx.uow, tz=ctx.config.tz)
    body, tail = parts if parts is not None else (None, ("", []))
    rendered = await compose(
        ctx.uow,
        "videos_regular",
        body=body,
        tail=tail[0],
        tail_entities=tail[1],
        slots={"video_options": rows},
        admin=ctx.edit_mode,
        hide=await _no_samples(ctx),
        admin_rows=await _admin_rows(ctx) if ctx.edit_mode else None,
    )
    return await _open_samples(ctx, rendered)


async def _admin_rows(ctx: Ctx) -> Rows:
    screen = await ctx.uow.screens.get("videos_regular")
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
    return await pay_screen(ctx, SOURCE, ctx.arg)


@view("game_discount")
async def discount_view(ctx: Ctx) -> Rendered:
    """The screen of a discount won in a game as the chat shows it (it is sent by
    services/game_discount_offer.py)."""
    return await discount_screen(ctx.uow, ctx.user_id, ctx.config.tz, admin=ctx.edit_mode)


def register(router: Router) -> None:
    router.message.register(on_count_text, VideoState.count, F.text)
