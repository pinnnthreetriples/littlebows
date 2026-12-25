"""«🍀 Зона удачи» in Telegram while the game is open to the player: the player's profile.

The screen «luck_profile» is the owner's (its title and buttons, «🎨 Тексты и кнопки»); the bot
adds the numbers under it: the game stars, the keys, the discount on videos while there is one,
and the stars withdrawal's state. The numbers are bold, the discount's end is
a date-time entity that Telegram shows in the player's own time. The handler sends it as a rich
message (handlers/user/games.py)."""

from dataclasses import dataclass
from datetime import UTC, datetime, tzinfo
from string import Formatter

from aiogram.types import MessageEntity

from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.game_discount import own
from shop_bot.services.games.antifraud import still_asked, tries_left
from shop_bot.services.games.withdraw import withdraw_json
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now

STARS = mark("⭐ Звёзды — {count}")
KEYS = mark("🔑 Ключи — {count}")
DISCOUNT = mark("🏷 Скидка на видео −{percent}% до {time}")
NOT_OPEN = mark("Войди в секретную комнату, чтобы открыть вывод звёзд")
WAIT = mark("⏳ До вывода {days} {word}")
READY = mark("✅ Можно вывести {count} ★")
SHORT = mark("До вывода не хватает {count} ★")
RULES = mark("📜 Почему столько ждать — {rules}")
RULES_LINK = mark("правила Telegram")
# Telegram's own rules on the 21 days before earned stars can be withdrawn (section 4.1)
RULES_URL = "https://telegram.org/tos/content-creator-rewards#4-1-balance"

DAY = 86400
Piece = tuple[str, list[MessageEntity]]


@dataclass(frozen=True)
class Withdrawal:
    """The player's stars withdrawal: whether the window has opened (the first entry into the
    secret room with a key), the days it still runs, the stars that can be taken now, the
    stars missing to the minimum, and what else is asked: a deposit, the stars still to play
    and the same in tries."""

    opened: bool
    days_left: int = 0
    stars: int = 0
    short: int = 0
    need_deposit: bool = False
    wager_left: int = 0
    tries_left: int = 0


async def withdrawal(uow: Uow, user_id: int) -> Withdrawal | None:
    """The player's withdrawal (services/games/withdraw.py): its window and the stars missing."""
    user = await uow.users.get(user_id)
    found = await withdraw_json(uow, user, utc_now())
    if found["state"] == "none":
        return Withdrawal(opened=False)
    days_left = -(-found["left"] // DAY)  # whole days, rounded up
    stars = user.game_stars_out if user else 0
    short = max(0, found["min"] - stars) if found["state"] == "ready" else 0
    return Withdrawal(
        opened=True,
        days_left=days_left,
        stars=found["available"],
        short=short,
        need_deposit=found["need_deposit"],
        wager_left=found["wager_left"],
        tries_left=await tries_left(uow, found["need_deposit"], found["wager_left"]),
    )


def days_word(n: int) -> str:
    """The Russian plural of «день»; other languages write their own word in {word}'s place."""
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "дней"
    return "день" if n % 10 == 1 else "дня"


def line(template: str, special: dict[str, MessageEntity] | None = None, **values: object) -> Piece:
    """`template` in the player's language with `values` filled in bold; a value named in
    `special` gets that entity instead (offset and length are set here)."""
    text, entities = "", []
    for literal, name, _spec, _conv in Formatter().parse(t(template)):
        text += literal
        if name is None:
            continue
        value = str(values[name])
        found = (special or {}).get(name, MessageEntity(type="bold", offset=0, length=0))
        if value and name != "word":
            entities.append(
                found.model_copy(update={"offset": utf16_len(text), "length": utf16_len(value)})
            )
        text += value
    return text, entities


def joined(pieces: list[Piece], sep: str) -> Piece:
    text, entities = "", []
    for piece_text, piece_entities in pieces:
        if text:
            text += sep
        shift = utf16_len(text)
        entities += [e.model_copy(update={"offset": e.offset + shift}) for e in piece_entities]
        text += piece_text
    return text, entities


def discount_line(percent: int, ends_at: datetime, tz: tzinfo) -> Piece:
    """`ends_at` is naive UTC; the text under the entity is the shop's time for an old client."""
    moment = ends_at.replace(tzinfo=UTC)
    shown = moment.astimezone(tz).strftime("%H:%M")
    unix = int(moment.timestamp())
    entity = MessageEntity(
        type="date_time", offset=0, length=0, unix_time=unix, date_time_format="t"
    )
    return line(DISCOUNT, {"time": entity}, percent=percent, time=shown)


def withdrawal_line(found: Withdrawal) -> Piece:
    if not found.opened:
        return line(NOT_OPEN)
    if found.days_left > 0:
        wait = line(WAIT, days=found.days_left, word=days_word(found.days_left))
        link = MessageEntity(type="text_link", offset=0, length=0, url=RULES_URL)
        return joined([wait, line(RULES, {"rules": link}, rules=t(RULES_LINK))], "\n")
    if found.short > 0:
        return line(SHORT, count=found.short)
    if found.need_deposit or found.wager_left > 0:
        template, values = still_asked(found.need_deposit, found.wager_left, found.tries_left)
        return line(template, None, **values)
    return line(READY, count=found.stars)


async def profile_tail(
    uow: Uow, user_id: int, now: datetime, tz: tzinfo, found: Withdrawal | None
) -> Piece:
    """The numbers under the screen's title; `now` is naive UTC."""
    user = await uow.users.get(user_id)
    lines = [
        line(STARS, count=user.game_stars if user else 0),
        line(KEYS, count=user.game_keys if user else 0),
    ]
    discount = await own(uow, user_id, now)
    if discount is not None:
        lines.append(discount_line(discount.percent, discount.ends_at, tz))
    blocks = [joined(lines, "\n")]
    if found is not None:
        blocks.append(withdrawal_line(found))
    return joined(blocks, "\n\n")
