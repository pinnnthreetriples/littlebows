"""«🎬 Купить видео»: the count (a button or a typed number), payment and «Мои видео»."""

from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.invoice import PAY_GO
from shop_bot.handlers.user.profile import user_or_fail
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb, SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import admin_row, compose, rebind
from shop_bot.services.topup import new_topup
from shop_bot.services.videos import announce, buy_videos, check_count, terms, video_screen

PER_PAGE = 20
CONFIRM = "video_confirm"


class VideoState(StatesGroup):
    count = State()


def _option(count: int) -> str:
    return SysCb(name=CONFIRM, arg=count).pack()


@view("videos")
async def videos_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)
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
    if not raw.isdigit() or len(raw) > 6:
        await reply_hint(message, t("Отправьте количество числом, например 4."))
        return
    await run(message, make_ctx(message, data, int(raw)), CONFIRM)


@view(CONFIRM)
async def confirm_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the count; the balance button shows only when the balance covers it."""
    count = ctx.arg
    total = (await check_count(ctx.uow, count)).total(count)
    await ctx.state.set_state(None)
    user = await user_or_fail(ctx)
    head = t("🎬 Видео: {count}\n💰 Сумма: {total}", count=count, total=usd(total))
    hide = frozenset() if user.balance_cents >= total else frozenset({"sys:video_balance"})
    return await compose(
        ctx.uow, "video_confirm", arg=count, head=f"{head}\n\n", hide=hide, admin=ctx.edit_mode
    )


@view("video_balance")
async def pay_balance(ctx: Ctx) -> Rendered:
    count = ctx.arg
    total = (await check_count(ctx.uow, count)).total(count)
    order = await buy_videos(ctx.uow, ctx.user_id, count, total)
    await announce(ctx.bot, ctx.config, ctx.uow, order)
    return await video_screen(ctx.uow, ctx.bot, order, ctx.edit_mode)


@view("video_stars")
async def pay_stars(ctx: Ctx) -> Rendered:
    """A stars invoice for the videos; once it is paid they arrive by themselves."""
    count = ctx.arg
    total = (await check_count(ctx.uow, count)).total(count)
    if total <= 0:
        raise Notice(t("Эти видео бесплатны — нажмите «Оплатить с баланса»."))
    topup = await new_topup(
        ctx.uow, ctx.config, ctx.user_id, total, "stars", ctx.stars_bot, videos=count
    )
    stars = f"{topup.stars or 0:,}".replace(",", " ")
    head = t("Счёт на {amount} — {stars} ⭐.", amount=usd(total), stars=stars)
    rendered = await compose(ctx.uow, "video_invoice", head=f"{head}\n\n", admin=ctx.edit_mode)
    pay = SysCb(name=PAY_GO).pack()
    rendered.rows = rebind(rendered.rows, pay, callback=None, url=topup.pay_url)
    return rendered


@view("my_videos")
async def my_videos(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the page from the pager buttons."""
    pages = page_count(await ctx.uow.videos.bought_count(ctx.user_id), PER_PAGE)
    page = min(max(ctx.arg, 1), pages)
    bought = await ctx.uow.videos.bought(ctx.user_id, PER_PAGE, (page - 1) * PER_PAGE)
    rows: Rows = []
    if pages > 1:
        prev_cb = SysCb(name="my_videos", arg=max(1, page - 1)).pack()
        next_cb = SysCb(name="my_videos", arg=min(pages, page + 1)).pack()
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    tail = "\n".join(bought) if bought else t("Вы ещё не покупали видео.")
    return await compose(
        ctx.uow, "my_videos", slots={"video_pages": rows}, tail=tail, admin=ctx.edit_mode
    )


def register(router: Router) -> None:
    router.message.register(on_count_text, VideoState.count, F.text)
