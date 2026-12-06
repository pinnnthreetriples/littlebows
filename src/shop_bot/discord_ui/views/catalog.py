"""The catalog: «🎬 Купить видео», «💎 Полный доступ», «🎟 Купить попытки», the games and the
luck reminder. Same DB screens and services as handlers/user, without the Telegram objects.

Every button that leads into payment opens the payment screen (views/pay.py). The prices are
dollars: Stars are Telegram's."""

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import GONE, ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views.core import MAIN
from shop_bot.discord_ui.views.pay import open_payment
from shop_bot.discord_ui.views.registry import dmodal, dview
from shop_bot.discord_ui.views.wheel import wheel_pool
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services import tariffs, videos
from shop_bot.services.games.buttons import PLAY, WHEEL_BUTTON
from shop_bot.services.games.pool import any_playable
from shop_bot.services.games.reminder import REMINDER_OFF, REMINDER_ON
from shop_bot.services.games.tries import KEY as TRIES_KEY
from shop_bot.services.games.tries import terms as tries_terms
from shop_bot.services.i18n import mark, t
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.screens import compose, rebind
from shop_bot.services.tariff_texts import name_of
from shop_bot.services.video_card import with_card
from shop_bot.services.video_counts import regular_body
from shop_bot.webapp.discord_login import login_url

CONFIRM = "video_confirm"
CUSTOM = "video_count"  # the modal of «✍️ Своё количество»
OPEN_TARIFF = "full_access_tariff"
BUY_TRIES = "tries_buy"
COUNT_LABEL = mark("Количество видео")
NOT_A_NUMBER = mark("Отправьте количество числом, например 4.")
NOT_SET_UP = mark("Этот раздел пока не настроен.")
GAMES_NOT_SET_UP = mark("Игры пока не настроены.")
GAMES_SOON = mark("Игры скоро появятся")
TRIES_BUTTON = "sys:tries"
MAX_DIGITS = 6


async def at_payment(ctx: Ctx, kind_key: str, item: int) -> Reply:
    """The payment screen of the goods (a Notice when they cannot be bought)."""
    return await open_payment(ctx, kind_key, item)


def _pairs(buttons: list, size: int = 2) -> Rows:
    return [buttons[i : i + size] for i in range(0, len(buttons), size)]


def _home(rendered: Rendered) -> Rendered:
    """Discord has no regular/premium chooser: the «Назад» of the catalog goes to the menu."""
    back = SysCb(name="videos").pack()
    rendered.rows = rebind(rendered.rows, back, callback=NavCb(key=MAIN).pack())
    return rendered


@dview("videos", "videos_regular")
async def videos_view(ctx: Ctx) -> Reply:
    starter, _ = await ctx.uow.video_starter.candidate(ctx.user.id)
    if not await ctx.uow.videos.count(ctx.user.id) and not starter:  # nothing to sell yet
        return _home(await compose(ctx.uow, "videos_soon"))
    options = (await videos.terms(ctx.uow)).options
    buttons = [
        cb(
            t("{count} видео", count=n),
            SysCb(name=CONFIRM, arg=n).pack(),
            look="video_options",
        )
        for n in options
    ]
    rendered = await compose(
        ctx.uow,
        "videos_regular",
        body=await regular_body(ctx.uow),
        slots={"video_options": _pairs(buttons)},
        hide=frozenset({"sys:samples"}),  # the samples are watched in the Telegram Mini App
    )
    return _home(await with_card(ctx.uow, rendered))


@dview("videos_premium", "premium_empty", "premium_list", "premium_card", "premium_buy")
async def premium_view(_ctx: Ctx) -> Reply:
    """Premium video is for Telegram only: a button that leads here (an owner's own) is refused."""
    return Notice(t(GONE))


@dview("video_custom")
async def custom_view(ctx: Ctx) -> Reply:
    """Discord has no «send a message» step: the count is typed in a form."""
    current = await videos.terms(ctx.uow)
    hint = t("От {min} до {max}.", min=current.minimum, max=current.maximum)
    field = ModalInput(
        "count", t(COUNT_LABEL), placeholder=hint, min_length=1, max_length=MAX_DIGITS
    )
    return ModalSpec(t(COUNT_LABEL), CUSTOM, (field,))


@dmodal(CUSTOM)
async def custom_submit(ctx: Ctx, values: dict[str, str]) -> Reply:
    raw = values.get("count", "").strip()
    if not raw.isdecimal() or len(raw) > MAX_DIGITS:
        return Notice(t(NOT_A_NUMBER))
    ctx.arg = int(raw)
    return await confirm_view(ctx)


@dview(CONFIRM)
async def confirm_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the count: the payment screen for that many videos (soon)."""
    return await at_payment(ctx, videos.SOURCE, ctx.arg)


@dview("full_access")
async def full_access_view(ctx: Ctx) -> Reply:
    on_sale = await tariffs.on_sale(ctx.uow)
    if not on_sale:
        return await compose(ctx.uow, "full_access_soon")
    rows: Rows = [[cb(name_of(x), SysCb(name=OPEN_TARIFF, arg=x.id).pack())] for x in on_sale]
    return await compose(ctx.uow, "full_access", slots={"tariffs": rows})


@dview(OPEN_TARIFF)
async def tariff_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the tariff id. Bought: «уже куплено» with the link, instead of a payment."""
    bought = await ctx.uow.tariffs.bought(ctx.user.id, ctx.arg)
    if bought is not None:
        return await tariffs.link_screen(ctx.uow, "full_access_owned", bought, False)
    tariff = await ctx.uow.tariffs.get(ctx.arg)
    if tariff is None or not tariffs.for_sale(tariff):
        return Notice(t(tariffs.GONE))
    return await at_payment(ctx, tariffs.SOURCE, tariff.id)


@dview("tries")
async def tries_view(ctx: Ctx) -> Reply:
    """The packs, each a button with its price in dollars."""
    packs = (await tries_terms(ctx.uow))["packs"]
    buttons = [
        [cb(f"🎟 ×{p['count']} · {usd(p['cents'])}", SysCb(name=BUY_TRIES, arg=p["count"]).pack())]
        for p in packs
    ]
    user = await ctx.uow.users.get(ctx.user.id)
    tail = t("Попыток на счёте: {count}", count=user.tries_balance) if user else ""
    return await compose(ctx.uow, "tries", slots={"tries_packs": buttons}, tail=tail)


@dview(BUY_TRIES)
async def buy_tries_view(ctx: Ctx) -> Reply:
    return await at_payment(ctx, TRIES_KEY, ctx.arg)


async def _tries_line(ctx: Ctx) -> str:
    user = await ctx.uow.users.get(ctx.user.id)
    return t("Попыток на счёте: {count}", count=user.tries_balance) if user else ""


@dview("games", "play")
async def games_view(ctx: Ctx) -> Reply:
    """«🎡 Колесо фортуны» plays in Discord (views/wheel.py); «Играть» is a one-time login link to
    the web app (webapp/discord_login.py). Without a playable game there is neither button and
    nothing to buy tries for; without the app's address the wheel still plays."""
    config = ctx.config
    link_ready = config is not None and bool(config.webapp_url)
    wheel = config is not None and await wheel_pool(ctx.uow, ctx.user.id) is not None
    link = link_ready and await any_playable(ctx.uow, ctx.user.id)
    if not (wheel or link):
        tail = t(GAMES_SOON if link_ready else GAMES_NOT_SET_UP)
        return await compose(
            ctx.uow, "games", tail=tail, hide=frozenset({TRIES_BUTTON, WHEEL_BUTTON})
        )
    slots = {}
    if config is not None and link:
        token = config.bot_token.get_secret_value()
        slots["play"] = [
            [
                BtnSpec(
                    t(PLAY), url=login_url(config.webapp_url, token, ctx.user.id), style="success"
                )
            ]
        ]
    hide = frozenset() if wheel else frozenset({WHEEL_BUTTON})
    return await compose(ctx.uow, "games", slots=slots, tail=await _tries_line(ctx), hide=hide)


async def _switch(ctx: Ctx, wanted: bool) -> Reply:
    user = await ctx.uow.users.get(ctx.user.id)
    if user is None:
        return Notice(t(NOT_SET_UP))
    user.luck_reminder = wanted
    return Notice(t(REMINDER_ON if wanted else REMINDER_OFF))


@dview("luck_remind_on")
async def remind_on(ctx: Ctx) -> Reply:
    return await _switch(ctx, True)


@dview("luck_remind_off")
async def remind_off(ctx: Ctx) -> Reply:
    return await _switch(ctx, False)
