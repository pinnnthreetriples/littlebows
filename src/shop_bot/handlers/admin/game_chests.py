"""The three chests of a one-video win in «🍀 Зона удачи» (services/games/chests.py; always on since
2026-12-20): the price of a video in tries, picked from a short list; and the switch of the video preview
(services/games/peek.py) with how many pieces are made."""

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.game_ask import game_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.games import peek, video_price
from shop_bot.services.render import Rendered, Rows

ACTIONS = ("chests_price", "chests_set", "peek")
ABOUT = (
    "🧰 Сундуки (в новой игре): выигрыш 1 видео всегда приходит как 3 закрытых сундука. Один "
    "открывается бесплатно, каждое из двух других видео — за попытки, или игрок продаёт сундуки "
    "за 1 🔑. По этой же цене, минус процент, идут сундуки со скидкой."
)
PEEK_ABOUT = (
    "🎞 Предпоказ видео: игра показывает сильно размытый кусочек выигранного видео — на карте и "
    "над сундуками; после бесплатного сундука два других предлагаются за попытки. "
    "Слишком большое видео (больше 20 МБ, со своим сервером Telegram — больше 2 ГБ) — без кусочка. "
    "Убрать кусочек у видео — кнопкой под видео, которое бот "
    "присылает по ссылке №… в статистике."
)


async def peek_line(ctx: Ctx) -> str:
    made = await ctx.uow.peeks.counts()
    return (
        f"🎞 Кусочков готово: {made.get('ready', 0)} · слишком большие: {made.get('big', 0)} · "
        f"убрано: {made.get('off', 0)}"
    )


async def chests_block(ctx: Ctx) -> tuple[str, Rows]:
    price = await video_price.price(ctx.uow)
    peeks = await peek.on(ctx.uow)
    label = f"🧰 Видео в сундуке: 🎟 {price}"
    rows: Rows = [[cb(f"🎞 Предпоказ видео: {'вкл' if peeks else 'выкл'}", game_cb("peek"))]]
    about = ABOUT
    if admins.is_main(ctx.config, ctx.user_id):
        rows.insert(0, [cb(label, game_cb("chests_price"))])
    else:  # another admin reads the price
        about = f"{ABOUT}\n{label}."
    return f"{about}\n{PEEK_ABOUT}\n{await peek_line(ctx)}", rows


async def chests_action(ctx: Ctx, data: AdmCb) -> Rendered | None:
    """The price's list, or None once the switch or the price is changed: back to the list."""
    settings = ctx.uow.settings
    if data.action == "peek":
        await settings.set(peek.SWITCH, "0" if await settings.get_bool(peek.SWITCH) else "1")
    elif (
        data.action == "chests_set"
        and data.value.isdigit()
        and int(data.value) in video_price.PRICES
    ):
        await settings.set(video_price.KEY, data.value)
    elif data.action == "chests_price":
        now = await video_price.price(ctx.uow)
        rows: Rows = [
            [cb(f"{'✅ ' if p == now else ''}🎟 {p}", game_cb("chests_set", value=str(p)))]
            for p in video_price.PRICES
        ]
        rows.append([cb("⬅️ К зоне удачи", game_cb("list"))])
        return panel(
            f"🧰 Сколько попыток стоит одно видео из сундука, кроме бесплатного. Сейчас: 🎟 {now}",
            rows,
        )
    return None
