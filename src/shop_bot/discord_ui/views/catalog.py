"""The catalog: «🎬 Купить видео», «💎 Полный доступ», «🎟 Купить попытки», the games and the
luck reminder. Same DB screens and services as handlers/user, without the Telegram objects.

Payment is a later package: every button that leads into it checks the goods (`at_payment`) and
stops at the boundary with the «soon» notice. The prices are dollars: Stars are Telegram's."""

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import SOON, ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views.registry import dmodal, dview
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services import tariffs, videos
from shop_bot.services.errors import Notice as Refusal
from shop_bot.services.games.reminder import REMINDER_OFF, REMINDER_ON
from shop_bot.services.games.tries import KEY as TRIES_KEY
from shop_bot.services.games.tries import terms as tries_terms
from shop_bot.services.i18n import mark, t
from shop_bot.services.pricing import usd
from shop_bot.services.purchases import quote_for
from shop_bot.services.render import Rows
from shop_bot.services.screens import compose
from shop_bot.services.tariff_texts import name_of

CONFIRM = "video_confirm"
CUSTOM = "video_count"  # the modal of «✍️ Своё количество»
OPEN_TARIFF = "full_access_tariff"
BUY_TRIES = "tries_buy"
COUNT_LABEL = mark("Количество видео")
NOT_A_NUMBER = mark("Отправьте количество числом, например 4.")
NOT_SET_UP = mark("Этот раздел пока не настроен.")
MAX_DIGITS = 6


async def at_payment(ctx: Ctx, kind_key: str, item: int) -> Reply:
    """The payment screen is not in Discord yet: say so, but only for goods that can be bought."""
    try:
        await quote_for(ctx.uow, ctx.user.id, kind_key, item)
    except Refusal as error:
        return Notice(str(error))
    return Notice(t(SOON))


def _pairs(buttons: list, size: int = 2) -> Rows:
    return [buttons[i : i + size] for i in range(0, len(buttons), size)]


@dview("videos")
async def videos_view(ctx: Ctx) -> Reply:
    starter, _ = await ctx.uow.video_starter.candidate(ctx.user.id)
    if not await ctx.uow.videos.count() and not starter:  # nothing to sell yet
        return await compose(ctx.uow, "videos_soon")
    options = (await videos.terms(ctx.uow)).options
    buttons = [
        cb(
            t("{count} видео", count=n),
            SysCb(name=CONFIRM, arg=n).pack(),
            look="video_options",
        )
        for n in options
    ]
    return await compose(ctx.uow, "videos", slots={"video_options": _pairs(buttons)})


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


@dview("games", "play")
async def games_view(ctx: Ctx) -> Reply:
    """The games are a Telegram Mini App: Discord opens them in a later package."""
    return Notice(t(SOON))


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
