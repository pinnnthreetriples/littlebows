"""«📒 Попытки и ключи» of a user's card: every change of the user's tries and keys, newest first
(the ledger `try_key_moves`)."""

from zoneinfo import ZoneInfo

from shop_bot.db.models.room import BONUS, BOUGHT, KEY, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.services.pagination import page_count
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 15
NOUNS = {
    KEY: ("🔑 ключ", "🔑 ключа", "🔑 ключей"),
    BOUGHT: ("🍀 купленная попытка", "🍀 купленные попытки", "🍀 купленных попыток"),
    BONUS: ("🍀 бонусная попытка", "🍀 бонусные попытки", "🍀 бонусных попыток"),
}
REASONS = {
    "opening": "остаток на начало журнала",
    "buy": "покупка",
    "play": "игра",
    "prize": "выигрыш в игре",
    "streak": "подарок за дни подряд",
    "chest": "продал сундуки",
    "deck": "продал видео",
    "room": "колесо секретной комнаты",
    "admin": "выдал админ",
    "refund": "возврат оплаты",
    "guest": "осталось в гостевом аккаунте сайта",
    "stars": "купил за звёзды игры",
    "video": "заплатил за видео из сундуков",
}
OF_INVOICE = ("buy", "refund")  # their `ref` is the invoice


def _line(move: TryKeyMove, tz: ZoneInfo) -> str:
    count = abs(move.amount)
    sign = "+" if move.amount > 0 else "−"
    reason = REASONS[move.kind]
    if move.kind in OF_INVOICE and move.ref is not None:
        reason += f", счёт №{move.ref}"
    at = localize(move.created_at, tz)
    return f"{at:%d.%m.%Y %H:%M} · {sign}{count} {plural(count, *NOUNS[move.what])} · {reason}"


async def moves_panel(ctx: Ctx, user: User, page_no: int) -> Rendered:
    total = await ctx.uow.wallet.try_key_moves.count(user.id)
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    moves = await ctx.uow.wallet.try_key_moves.page(user.id, PER_PAGE, (page - 1) * PER_PAGE)
    rows: Rows = []
    if pages > 1:
        prev_cb = adm("users", "moves", user.id, max(1, page - 1))
        next_cb = adm("users", "moves", user.id, min(pages, page + 1))
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append([cb("⬅️ К карточке", adm("users", "card", user.id))])
    head = f"📒 Попытки и ключи {user.first_name or user.id} · записей: {total}"
    if not total:
        return panel(f"{head}\n\nПока пусто.", rows)
    lines = [_line(move, ctx.config.tz) for move in moves]
    # services/games/play.py: a try won in a play paid with a bought one is added to the bought ones
    note = (
        "Бонусные попытки — подаренные и выигранные. "
        "Попытка, выигранная за купленную, считается купленной."
    )
    return panel("\n".join([head, note, "", *lines]), rows)
