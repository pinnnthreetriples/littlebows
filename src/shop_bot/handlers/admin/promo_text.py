"""How the admin reads a promo code: the same lines on its card and in the wizard's summary."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from shop_bot.services.games import tries
from shop_bot.services.games.economics import MAX_RTP
from shop_bot.services.promo import SCOPES, localize


def zone(tz: ZoneInfo) -> str:
    return "МСК" if tz.key == "Europe/Moscow" else tz.key


def scopes_text(scopes: list[str]) -> str:
    return ", ".join(SCOPES.get(key, key) for key in scopes) or "ничего не выбрано"


def total_text(max_uses: int | None) -> str:
    return "без лимита" if max_uses is None else str(max_uses)


def per_user_text(per_user: int | None) -> str:
    return "без ограничений" if per_user is None else f"{per_user} раз(а)"


def expiry_text(expires_at: datetime | None, now: datetime, tz: ZoneInfo) -> str:
    """The end of the code in the shop's time zone, with the days left; both are UTC."""
    if expires_at is None:
        return "без срока"
    ends, today = localize(expires_at, tz), localize(now, tz)
    date = f"{ends:%d.%m.%Y %H:%M} {zone(tz)}"
    if expires_at <= now:
        return f"истёк {date}"
    days = (ends.date() - today.date()).days
    return f"до {date} (осталось {days} дн.)" if days else f"до {date} (сегодня)"


def field_text(field: str, value: Any, tz: ZoneInfo) -> tuple[str, str]:
    """(what it is, its value) of one term of a code, for the admins' journal."""
    if field == "percent":
        return "скидка", f"{value}%"
    if field == "scopes":
        return "действует на", scopes_text(value)
    if field == "max_uses":
        return "всего использований", total_text(value)
    if field == "per_user":
        return "на одного человека", per_user_text(value)
    return "срок", f"до {localize(value, tz):%d.%m.%Y %H:%M}" if value else "без срока"


def tries_line(percent: int | None, scopes: list[str]) -> str | None:
    """What a code of more than tries.BEST_OFF really gives on the packs of tries (tries.py); None
    when the tries take it as it is, or are not among its goods."""
    if percent is None or percent <= tries.BEST_OFF or tries.KEY not in scopes:
        return None
    biggest, off = max(tries.PACKS), tries.BEST_OFF
    if percent >= 100:
        return (
            f"⚠️ Попытки в играх: даром только пакеты до {tries.FREE_MOST} попыток. На пакеты "
            "больше этот код не действует, они останутся по своей цене."
        )
    return (
        f"⚠️ Попытки в играх: скидка будет {off}%, а не {percent}%. Дешевле попытку "
        f"продавать нельзя: призы могли бы вернуть больше {MAX_RTP * 100:.0f}% её цены. Пакет на "
        f"{biggest} и так продаётся со скидкой {off}%, на него код не действует."
    )


@dataclass(frozen=True)
class Terms:
    """What a code gives and how far it goes; `expires_at` is UTC."""

    percent: int | None
    scopes: list[str]
    max_uses: int | None
    per_user: int | None
    expires_at: datetime | None


def terms_lines(terms: Terms, now: datetime, tz: ZoneInfo, used: int | None = None) -> list[str]:
    """`used`: how many purchases the code has had; the card shows it, the summary does not."""
    total = (
        f"Всего использований: {total_text(terms.max_uses)}"
        if used is None
        else f"Использовано: {used} из {'∞' if terms.max_uses is None else terms.max_uses}"
    )
    lines = [
        f"Скидка: {terms.percent}%" if terms.percent else "Скидка: —",
        f"Действует на: {scopes_text(terms.scopes)}",
        total,
        f"На одного человека: {per_user_text(terms.per_user)}",
        f"Срок: {expiry_text(terms.expires_at, now, tz)}",
    ]
    note = tries_line(terms.percent, terms.scopes)
    return [*lines, note] if note else lines
