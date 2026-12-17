"""The three chests of a one-video win in «🍀 Зона удачи» (services/games/chests.py): the switch and the
price of «open all», picked from a short list."""

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.game_ask import game_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.games import chests
from shop_bot.services.render import Rendered, Rows

ACTIONS = ("chests", "chests_price", "chests_set")
ABOUT = (
    "🧰 Сундуки (в новой игре): выигрыш 1 видео приходит как 3 закрытых сундука. Один "
    "открывается бесплатно, все три — за звёзды с игрового счёта, или игрок продаёт их за 1 🔑."
)


async def chests_block(ctx: Ctx) -> tuple[str, Rows]:
    on = await ctx.uow.settings.get_bool(chests.SWITCH)
    price = await chests.price(ctx.uow)
    rows: Rows = [
        [cb(f"🧰 Сундуки за 1 видео: {'вкл' if on else 'выкл'}", game_cb("chests"))],
        [cb(f"🧰 Открыть все сундуки: ⭐ {price}", game_cb("chests_price"))],
    ]
    return ABOUT, rows


async def chests_action(ctx: Ctx, data: AdmCb) -> Rendered | None:
    """The price's list, or None once the switch or the price is changed: back to the list."""
    settings = ctx.uow.settings
    if data.action == "chests":
        await settings.set(chests.SWITCH, "0" if await settings.get_bool(chests.SWITCH) else "1")
    elif data.action == "chests_set" and data.value.isdigit() and int(data.value) in chests.PRICES:
        await settings.set(chests.PRICE_KEY, data.value)
    elif data.action == "chests_price":
        now = await chests.price(ctx.uow)
        rows: Rows = [
            [cb(f"{'✅ ' if p == now else ''}⭐ {p}", game_cb("chests_set", value=str(p)))]
            for p in chests.PRICES
        ]
        rows.append([cb("⬅️ К зоне удачи", game_cb("list"))])
        return panel(f"🧰 Цена «Открыть все» — звёзды с игрового счёта. Сейчас: ⭐ {now}", rows)
    return None
