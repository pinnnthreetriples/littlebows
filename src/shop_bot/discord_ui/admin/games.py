"""«🍀 Зона удачи» in Discord: the games, the price of a try, the reminder, the streak, the hidden
limits and a game's prizes.

The screens are the Telegram section's (`handlers/admin/games.py`, `game_prizes.py`,
`game_limits.py`); what differs is the buttons per line (games and prizes become numbers, the
lines go into the text) and the typed values (a modal: game_forms.py). The players' side of the
games is the Mini App, which Discord opens by its own login."""

from shop_bot.db.models.games import Game
from shop_bot.discord_ui.admin.numbered import has_items, numbered
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS
from shop_bot.handlers.admin.game_prizes import get_prize
from shop_bot.handlers.admin.games import card_panel, get_game, list_panel
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.games.limits import caps
from shop_bot.services.games.reminder import reminder_hour
from shop_bot.services.games.tries import price
from shop_bot.services.render import Rendered

PRIZE_HEAD = "Нажмите номер приза, чтобы изменить его."


async def games_page(tg: TgCtx) -> Rendered:
    return numbered(await list_panel(tg), "games", "item")


async def game_page(tg: TgCtx, game: Game) -> Rendered:
    """The game's card: its prizes are numbered lines."""
    screen = await card_panel(tg, game)
    screen.text = screen.text.replace("Нажмите на приз, чтобы изменить его.", PRIZE_HEAD)
    return numbered(screen, "gprize", "item")


def _fit(screen: Reply) -> Reply:
    if not isinstance(screen, Rendered):
        return screen
    if has_items(screen, "games", "item"):
        return numbered(screen, "games", "item")
    if has_items(screen, "gprize", "item"):
        screen.text = screen.text.replace("Нажмите на приз, чтобы изменить его.", PRIZE_HEAD)
        return numbered(screen, "gprize", "item")
    return screen


async def _dollars(tg: TgCtx) -> str:
    cents = (await price(tg.uow))[0]
    return f"{cents // 100}.{cents % 100:02d}"


async def current(tg: TgCtx, pending: dict) -> str:
    """The value a modal of the section starts with: what is set now."""
    match pending["kind"]:
        case "game_title":
            return (await get_game(tg, int(pending["game_id"]))).title
        case "try_price_stars":
            return str((await price(tg.uow))[1])
        case "try_price_usd":
            return await _dollars(tg)
        case "reminder_hour":
            return str(await reminder_hour(tg.uow))
        case "game_cap":
            return str(getattr(await caps(tg.uow), pending["field"]))
    if str(pending["kind"]).startswith("prize_") and "item_id" in pending:
        return await _prize_value(tg, pending)
    return ""


async def _prize_value(tg: TgCtx, pending: dict) -> str:
    prize = await get_prize(tg, int(pending["item_id"]))
    gives = str(prize.videos_count)
    if prize.discount_pct:
        gives = f"скидка {prize.discount_pct}"
    elif prize.tries_count and not prize.videos_count:
        gives = "попытка"
    values = {
        "prize_videos": gives,
        "prize_weight": str(prize.weight),
        "prize_paid_weight": str(prize.paid_weight),
        "prize_title": prize.title or "",
    }
    return values.get(str(pending["kind"]), "")


async def _asked(tg: TgCtx) -> None:
    """The form the section asked for shows the value that is set now."""
    pending = await tg.get("admin_input")
    if pending:
        await tg.put(admin_input={**pending, "default": await current(tg, dict(pending))})


@asection("games", "gprize")
async def games(tg: TgCtx, data: AdmCb) -> Reply:
    if data.section == "games" and data.action == "list":
        return await games_page(tg)
    reply = await SECTIONS[data.section](tg, data)
    await _asked(tg)
    return _fit(reply)
