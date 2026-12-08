"""The typed values of «🍀 Зона удачи» in Discord, as modals: the name of a game, the price of a
try, the reminder hour, the hidden limits, a prize's content, weights and name
(`handlers/admin/game_inputs.py` with the text from the form instead of a message)."""

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, SPLIT, Form, form, form_many
from shop_bot.discord_ui.admin.games import game_page, games_page
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.game_ask import (
    PRIZE_TITLE_MAX,
    TITLE_MAX,
    VIDEOS_MAX,
    parse_cap,
    parse_paid_weight,
    parse_price,
    parse_prize,
    parse_prize_title,
    parse_stars,
    parse_title,
    parse_weight,
)
from shop_bot.handlers.admin.game_limits import CAPS
from shop_bot.handlers.admin.game_prizes import get_prize, prize_panel
from shop_bot.handlers.admin.games import get_game
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.services.games import editor
from shop_bot.services.games.limits import set_cap

PRIZE_HINT = f"число видео от 0 до {VIDEOS_MAX}; «попытка» — приз 🎟"
WEIGHT_HINT = f"целое число от {editor.WEIGHT_MIN} до {editor.WEIGHT_MAX}"

SPLIT["game_cap"] = "field"
FORMS.update(
    {
        "game_title": Form(
            "Название игры", "Название", f"до {TITLE_MAX} символов", arg_key="game_id"
        ),
        "try_price_stars": Form("Цена попытки", "Звёзды Telegram", "целое число"),
        "try_price_usd": Form("Цена попытки", "Доллары", "например 0,5 или 1"),
        "reminder_hour": Form("Время напоминания", "Час по Москве", "число от 0 до 23"),
        "prize_new_videos": Form(
            "Новый приз",
            "Что получит игрок",
            PRIZE_HINT,
            arg_key="game_id",
            also=(("weight", "Вес приза", WEIGHT_HINT),),
        ),
        "prize_videos": Form("Приз", "Что даёт приз", PRIZE_HINT, arg_key="item_id"),
        "prize_weight": Form("Вес приза", "Вес", WEIGHT_HINT, arg_key="item_id"),
        "prize_paid_weight": Form(
            "Вес для купленных",
            "Вес",
            f"от {editor.PAID_WEIGHT_MIN} до {editor.WEIGHT_MAX}",
            arg_key="item_id",
        ),
        "prize_title": Form(
            "Название приза",
            "Название",
            f"до {PRIZE_TITLE_MAX} символов; «-» — стандартное",
            arg_key="item_id",
        ),
        **{
            f"game_cap.{field}": Form(label[:45], "Лимит", "целое число; 0 — без лимита")
            for field, label, _about in CAPS.values()
        },
    }
)


@form("game_title")
async def on_game_title(tg: TgCtx, arg: int, text: str) -> Reply:
    game = await get_game(tg, arg)
    game.title = parse_title(text)
    await tg.uow.flush()
    return finalize(await game_page(tg, game))


@form("try_price_stars")
async def on_try_price_stars(tg: TgCtx, _arg: int, text: str) -> Reply:
    await editor.set_try_price(tg.uow, stars=parse_stars(text))
    return finalize(await games_page(tg))


@form("try_price_usd")
async def on_try_price_usd(tg: TgCtx, _arg: int, text: str) -> Reply:
    await editor.set_try_price(tg.uow, cents=parse_price(text))
    return finalize(await games_page(tg))


@form("reminder_hour")
async def on_reminder_hour(tg: TgCtx, _arg: int, text: str) -> Reply:
    await editor.set_reminder_hour(tg.uow, int(text) if text.isdigit() else -1)
    return finalize(await games_page(tg))


def _cap_form(field: str) -> None:
    async def work(tg: TgCtx, _arg: int, text: str) -> Reply:
        await set_cap(tg.uow, field, parse_cap(text))
        return finalize(await games_page(tg))

    form(f"game_cap.{field}")(work)


for _field, _label, _about in CAPS.values():
    _cap_form(_field)


@form_many("prize_new_videos")
async def on_prize_new(tg: TgCtx, arg: int, values: dict[str, str]) -> Reply:
    game = await get_game(tg, arg)
    videos, tries, discount = parse_prize(values["value"])
    weight = parse_weight(values.get("weight", ""))
    await editor.add_prize(tg.uow, game, videos, weight, tries=tries, discount=discount)
    return finalize(await game_page(tg, game))


async def _prize_screen(tg: TgCtx, prize_id: int) -> Reply:
    return finalize(await prize_panel(tg, await get_prize(tg, prize_id)))


@form("prize_videos")
async def on_prize_videos(tg: TgCtx, arg: int, text: str) -> Reply:
    game, prize = await editor.prize_of(tg.uow, arg)
    videos, tries, discount = parse_prize(text)
    await editor.edit_prize(tg.uow, game, prize, videos=videos, tries=tries, discount=discount)
    return await _prize_screen(tg, arg)


@form("prize_weight")
async def on_prize_weight(tg: TgCtx, arg: int, text: str) -> Reply:
    game, prize = await editor.prize_of(tg.uow, arg)
    await editor.edit_prize(tg.uow, game, prize, weight=parse_weight(text))
    return await _prize_screen(tg, arg)


@form("prize_paid_weight")
async def on_prize_paid_weight(tg: TgCtx, arg: int, text: str) -> Reply:
    game, prize = await editor.prize_of(tg.uow, arg)
    await editor.edit_prize(tg.uow, game, prize, paid_weight=parse_paid_weight(text))
    return await _prize_screen(tg, arg)


@form("prize_title")
async def on_prize_title(tg: TgCtx, arg: int, text: str) -> Reply:
    prize = await get_prize(tg, arg)
    await editor.set_title(tg.uow, tg.maker, tg.config, prize, parse_prize_title(text))
    return await _prize_screen(tg, arg)
