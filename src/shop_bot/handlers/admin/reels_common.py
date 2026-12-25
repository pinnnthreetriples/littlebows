"""What the «🎰 Барабаны» screens share: the Russian names, how a prize reads, the callbacks."""

from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.services.errors import Notice
from shop_bot.services.games.reels.draw import EMPTY
from shop_bot.services.games.reels.names import SYMBOL_NAMES

KIND_NAMES = {
    "stars": "Звёзды",
    "videos": "Видео",
    "tries": "Попытки",
    "discount": "Скидка: 3 сундука, только сейчас",
    "coupon": "Купон на 24 часа",
    EMPTY: "Пусто",
}
AMOUNT_ASKS = {
    "stars": "Сколько звёзд получит игрок?",
    "videos": "Сколько видео получит игрок?",
    "tries": "Сколько попыток получит игрок?",
    "discount": "Какая скидка в процентах?",
    "coupon": "Какая скидка по купону в процентах?",
}
WEIGHT_ABOUT = (
    "Это вес для бесплатных и выигранных попыток: шанс приза = его вес / сумму весов всех "
    "призов. 0 — с такой попыткой не выпадает."
)
PAID_ABOUT = (
    "Это вес для купленных попыток: считается так же, но отдельно. 0 — с купленной попыткой "
    "не выпадает."
)
ON, OFF = "1", "0"  # what a switch's button turns it to


def reel_cb(action: str, item_id: int = 0, value: str = "") -> str:
    return adm("reels", action, item_id, 1, value)


def parse_whole(raw: str) -> int:
    text = raw.strip()
    if not text.isdigit():
        raise Notice("Пришлите целое число, без букв и знаков.")
    return int(text)


def amount_text(kind: str, amount: int) -> str:
    """«5 ⭐», «2 видео», «3 попытки», «скидка 25%», «купон 25%», «Пусто»."""
    if kind == "stars":
        return f"{amount} ⭐"
    if kind == "videos":
        return f"{amount} видео"
    if kind == "tries":
        return f"{amount} {plural(amount, 'попытка', 'попытки', 'попыток')}"
    if kind == "discount":
        return f"скидка {amount}%"
    if kind == "coupon":
        return f"купон {amount}%"
    return KIND_NAMES.get(kind, kind)


def line_text(symbol: str | None, length: int, rows: int) -> str:
    """«🐴 Лошадь ×3», «❤️ Сердце ×4 в 2 ряда»."""
    name = SYMBOL_NAMES.get(symbol or "", symbol or "?")
    return f"{name} ×{length}" + (" в 2 ряда" if rows == 2 else "")


def prize_text(prize: ReelPrize) -> str:
    if prize.kind == EMPTY:
        return KIND_NAMES[EMPTY]
    line = line_text(prize.symbol, prize.length, prize.rows)
    return f"{line} → {amount_text(prize.kind, prize.amount)}"


def percent(share: float) -> str:
    """0.09 -> «9%», 0.005 -> «0.5%»; a small chance is never shown as none."""
    if 0 < share < 0.0005:
        return "<0.1%"
    return f"{share * 100:.1f}".removesuffix(".0") + "%"
