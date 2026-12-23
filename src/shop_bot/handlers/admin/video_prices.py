"""«🎬 Видео › Цены»: the price in dollars and in stars, the quantity buttons and the limits."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask, parse_price
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import parse_amounts, usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.videos import terms

COUNT_MAX = 10_000
STARS_MAX = 100_000
# Setting -> the question the admin answers with its new value.
ASKS = {
    "video_price_cents": "Цена одного видео в долларах (для оплаты CryptoBot), например 1, 0.5 или 2,50.",
    "video_price_stars": f"Цена одного видео в звёздах Telegram, целое число от 1 до {STARS_MAX}, например 80.",
    "video_options": "Количество на кнопках через запятую, например: 1, 5. Кнопки идут по две в ряд.",
    "video_min": f"Наименьшее «Своё количество», от 1 до {COUNT_MAX}.",
    "video_max": f"Наибольшее «Своё количество», от 1 до {COUNT_MAX}.",
}
TITLE = "🎬 Видео › Цены"
HINT = (
    f"{TITLE}\n\n"
    "Нажмите на значение, чтобы изменить его. Цена одного видео задаётся в долларах "
    "(оплата CryptoBot) и в звёздах Telegram. «Кнопки» — варианты количества в магазине, "
    "«Минимум» и «Максимум» — границы «Своего количества»."
)


def prices_cb(action: str = "list", value: str = "") -> str:
    return adm("video_prices", action, value=value)


async def prices_panel(ctx: Ctx) -> Rendered:
    current = await terms(ctx.uow)
    options = ", ".join(map(str, current.options)) or "нет"
    rows: Rows = [
        [
            cb(f"💲 {usd(current.price_cents)}", prices_cb("set", "video_price_cents")),
            cb(f"⭐ {current.price_stars}", prices_cb("set", "video_price_stars")),
        ],
        [cb(f"🔢 Кнопки: {options}", prices_cb("set", "video_options"))],
        [
            cb(f"⬇️ Минимум: {current.minimum}", prices_cb("set", "video_min")),
            cb(f"⬆️ Максимум: {current.maximum}", prices_cb("set", "video_max")),
        ],
    ]
    text = HINT
    if not admins.is_main(ctx.config, ctx.user_id):  # another admin reads the values
        lines = [button.text for row in rows for button in row]
        text = "\n".join([TITLE, "", *lines, "", main_only.PRICES])
        rows = []
    rows.append([cb("⬅️ Видео", adm("videos"))])
    return panel(text, rows)


@section("video_prices")
async def prices_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "set" and data.value in ASKS:
        return await ask(ctx, "video_setting", ASKS[data.value], prices_cb(), key=data.value)
    return await prices_panel(ctx)


def _count(raw: str) -> int:
    if not raw.isdigit() or not 1 <= int(raw) <= COUNT_MAX:
        raise Notice(f"Нужно целое число от 1 до {COUNT_MAX}.")
    return int(raw)


async def _parse(ctx: Ctx, key: str, raw: str) -> str:
    if key == "video_price_cents":
        return str(parse_price(raw))
    if key == "video_price_stars":
        if not raw.isdigit() or not 1 <= int(raw) <= STARS_MAX:
            raise Notice(f"Нужно целое число звёзд от 1 до {STARS_MAX}.")
        return str(int(raw))
    if key == "video_options":
        try:
            options = parse_amounts(raw)
        except ValueError as error:
            raise Notice(str(error)) from error
        return ",".join(str(_count(str(n))) for n in options)
    value = _count(raw)
    current = await terms(ctx.uow)
    if key == "video_min" and value > current.maximum:
        raise Notice(f"Минимум не может быть больше максимума ({current.maximum}).")
    if key == "video_max" and value < current.minimum:
        raise Notice(f"Максимум не может быть меньше минимума ({current.minimum}).")
    return str(value)


@on_input("video_setting")
async def on_setting(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["key"])
    if key not in ASKS:  # a question left over from an older version of the screen
        raise Notice("Откройте «Видео › Цены» заново.")
    await ctx.uow.settings.set(key, await _parse(ctx, key, (message.text or "").strip()))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await prices_panel(ctx), ctx)
